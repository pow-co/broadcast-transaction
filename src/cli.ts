#!/usr/bin/env node
import { BroadcastError, NETWORKS, broadcastTransaction } from './broadcast'
import type { BroadcastOptions, Network } from './broadcast'

export const USAGE = `usage: broadcast-transaction [options] <transaction-hex>
       echo <transaction-hex> | broadcast-transaction [options]

Broadcasts a raw Bitcoin SV transaction and prints its txid.

options:
  -n, --network <main|test|stn>  network to broadcast to (default: main, or $BSV_NETWORK)
  -k, --api-key <key>            WhatsOnChain API key (default: $WOC_API_KEY)
  -h, --help                     show this help`

export interface CliIO {
  stdout: (line: string) => void
  stderr: (line: string) => void
  readStdin?: () => Promise<string>
  env?: Record<string, string | undefined>
  broadcast?: (hex: string, options: BroadcastOptions) => Promise<string>
}

interface Parsed {
  help: boolean
  hex?: string
  network?: string
  apiKey?: string
  error?: string
}

function parseArgs(argv: string[]): Parsed {
  const parsed: Parsed = { help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const takeValue = (): string | undefined => {
      const eq = arg.indexOf('=')
      if (eq !== -1) return arg.slice(eq + 1)
      i += 1
      return argv[i]
    }
    if (arg === '-h' || arg === '--help') parsed.help = true
    else if (arg === '-n' || arg === '--network' || arg.startsWith('--network=')) {
      parsed.network = takeValue()
      if (parsed.network === undefined) parsed.error = 'missing value for --network'
    } else if (arg === '-k' || arg === '--api-key' || arg.startsWith('--api-key=')) {
      parsed.apiKey = takeValue()
      if (parsed.apiKey === undefined) parsed.error = 'missing value for --api-key'
    } else if (arg.startsWith('-') && arg !== '-') parsed.error = `unknown option ${arg}`
    else if (parsed.hex === undefined) parsed.hex = arg
    else parsed.error = 'pass one transaction at a time'
  }
  return parsed
}

/** Runs the CLI and resolves with the process exit code. */
export async function run(argv: string[], io: CliIO): Promise<number> {
  const env = io.env ?? {}
  const args = parseArgs(argv)

  if (args.help) {
    io.stdout(USAGE)
    return 0
  }
  if (args.error) {
    io.stderr(`broadcast-transaction: ${args.error}`)
    io.stderr(USAGE)
    return 2
  }

  let hex = args.hex
  if ((hex === undefined || hex === '-') && io.readStdin) hex = (await io.readStdin()).trim()
  if (!hex || hex === '-') {
    io.stderr(USAGE)
    return 1
  }

  const network = args.network ?? env.BSV_NETWORK ?? 'main'
  if (!NETWORKS.includes(network as Network)) {
    io.stderr(`broadcast-transaction: unsupported network "${network}" (use ${NETWORKS.join(', ')})`)
    return 2
  }

  const broadcast = io.broadcast ?? broadcastTransaction
  try {
    const txid = await broadcast(hex, { network: network as Network, apiKey: args.apiKey ?? env.WOC_API_KEY })
    io.stdout(txid)
    return 0
  } catch (error) {
    const message = error instanceof BroadcastError || error instanceof Error ? error.message : String(error)
    io.stderr(`broadcast-transaction: ${message}`)
    return 1
  }
}

/* c8 ignore start */
function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => (data += chunk))
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

if (require.main === module) {
  run(process.argv.slice(2), {
    stdout: (line) => process.stdout.write(`${line}\n`),
    stderr: (line) => process.stderr.write(`${line}\n`),
    readStdin,
    env: process.env,
  }).then((code) => {
    process.exitCode = code
  })
}
/* c8 ignore stop */
