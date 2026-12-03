import { createHash } from 'node:crypto'

/** Bitcoin SV networks that WhatsOnChain serves. */
export type Network = 'main' | 'test' | 'stn'

export const NETWORKS: readonly Network[] = ['main', 'test', 'stn']

export interface BroadcastOptions {
  /** Which network to broadcast to. Defaults to `main`. */
  network?: Network
  /** Optional WhatsOnChain API key, sent as the `woc-api-key` header. */
  apiKey?: string
  /** Override the API base URL (for a proxy or a mirror). */
  baseUrl?: string
  /** Inject a fetch implementation. Defaults to the global `fetch` (Node 18+). */
  fetch?: typeof globalThis.fetch
}

export const DEFAULT_BASE_URL = 'https://api.whatsonchain.com/v1/bsv'

/** Thrown when the hex is malformed or the network rejects the transaction. */
export class BroadcastError extends Error {
  readonly status?: number
  readonly body?: string

  constructor(message: string, options: { status?: number; body?: string; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'BroadcastError'
    this.status = options.status
    this.body = options.body
  }
}

const HEX = /^(?:[0-9a-fA-F]{2})+$/
const TXID = /^[0-9a-f]{64}$/

/** True when `hex` is a non-empty, even-length string of hex digits. */
export function isTransactionHex(hex: unknown): hex is string {
  return typeof hex === 'string' && HEX.test(hex)
}

/** The txid of a raw transaction: double SHA-256 of its bytes, byte-reversed, as hex. */
export function txidFromHex(hex: string): string {
  if (!isTransactionHex(hex)) {
    throw new BroadcastError('Transaction must be a non-empty string of hex bytes')
  }
  const once = createHash('sha256').update(Buffer.from(hex, 'hex')).digest()
  const twice = createHash('sha256').update(once).digest()
  return Buffer.from(twice).reverse().toString('hex')
}

function parseTxid(body: string): string | undefined {
  let value: unknown = body.trim()
  try {
    value = JSON.parse(body)
  } catch {
    // WhatsOnChain answers with a JSON string; fall back to the raw text.
  }
  if (typeof value !== 'string') return undefined
  const txid = value.trim().replace(/^"|"$/g, '').toLowerCase()
  return TXID.test(txid) ? txid : undefined
}

/** Turns an error body into one short line: HTML pages (proxies, rate limits) lose their tags. */
function describeBody(body: string): string {
  try {
    const parsed: unknown = JSON.parse(body)
    if (typeof parsed === 'string') body = parsed
  } catch {
    // Not JSON: use the text as it is.
  }
  const text = /^\s*</.test(body) ? body.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ') : body
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 300 ? `${line.slice(0, 297)}...` : line
}

/**
 * Broadcast a raw transaction (hex) and resolve with its txid.
 *
 * Uses the WhatsOnChain API, the same backend the 0.x releases used through run-sdk.
 */
export async function broadcastTransaction(hex: string, options: BroadcastOptions = {}): Promise<string> {
  const rawHex = typeof hex === 'string' ? hex.trim() : hex
  const expected = txidFromHex(rawHex)

  const network = options.network ?? 'main'
  if (!NETWORKS.includes(network)) {
    throw new BroadcastError(`Unsupported network "${String(network)}": use one of ${NETWORKS.join(', ')}`)
  }

  const doFetch = options.fetch ?? globalThis.fetch
  if (typeof doFetch !== 'function') {
    throw new BroadcastError('No fetch implementation found: use Node 18 or newer, or pass options.fetch')
  }

  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' }
  if (options.apiKey) headers['woc-api-key'] = options.apiKey

  let response: Response
  try {
    response = await doFetch(`${baseUrl}/${network}/tx/raw`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ txhex: rawHex }),
    })
  } catch (cause) {
    throw new BroadcastError(`Could not reach ${baseUrl}: ${(cause as Error)?.message ?? String(cause)}`, { cause })
  }

  const body = await response.text()
  if (!response.ok) {
    const detail = describeBody(body) || response.statusText || 'no response body'
    throw new BroadcastError(`Broadcast rejected (HTTP ${response.status}): ${detail}`, {
      status: response.status,
      body,
    })
  }

  return parseTxid(body) ?? expected
}
