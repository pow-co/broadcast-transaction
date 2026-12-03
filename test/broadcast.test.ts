import { describe, expect, it } from 'vitest'
import {
  BroadcastError,
  DEFAULT_BASE_URL,
  broadcastTransaction,
  isTransactionHex,
  txidFromHex,
} from '../src/broadcast'
import { BOOST_TX_HEX, GENESIS_COINBASE_HEX, GENESIS_COINBASE_TXID, fakeFetch } from './fixtures'

describe('isTransactionHex', () => {
  it('accepts even-length hex in either case', () => {
    expect(isTransactionHex('00ff')).toBe(true)
    expect(isTransactionHex('ABcd')).toBe(true)
  })

  it('rejects empty, odd-length, non-hex and non-string input', () => {
    for (const bad of ['', 'abc', 'zz', '00 ff', undefined, null, 42, {}]) {
      expect(isTransactionHex(bad)).toBe(false)
    }
  })
})

describe('txidFromHex', () => {
  it('computes the txid of the genesis coinbase', () => {
    expect(txidFromHex(GENESIS_COINBASE_HEX)).toBe(GENESIS_COINBASE_TXID)
  })

  it('throws a BroadcastError for bad hex', () => {
    expect(() => txidFromHex('nope')).toThrow(BroadcastError)
  })
})

describe('broadcastTransaction', () => {
  const expectedTxid = txidFromHex(BOOST_TX_HEX)

  it('posts the hex to WhatsOnChain mainnet and returns the txid it answers with', async () => {
    const { fetch, calls } = fakeFetch(200, JSON.stringify(expectedTxid))

    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).resolves.toBe(expectedTxid)

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${DEFAULT_BASE_URL}/main/tx/raw`)
    expect(calls[0].init.method).toBe('POST')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ txhex: BOOST_TX_HEX })
    expect((calls[0].init.headers as Record<string, string>)['woc-api-key']).toBeUndefined()
  })

  it('uses the chosen network, API key and base URL', async () => {
    const { fetch, calls } = fakeFetch(200, JSON.stringify(expectedTxid))

    await broadcastTransaction(BOOST_TX_HEX, { fetch, network: 'test', apiKey: 'k', baseUrl: 'https://mirror.example/v1/bsv/' })

    expect(calls[0].url).toBe('https://mirror.example/v1/bsv/test/tx/raw')
    expect((calls[0].init.headers as Record<string, string>)['woc-api-key']).toBe('k')
  })

  it('trims surrounding whitespace from the hex', async () => {
    const { fetch, calls } = fakeFetch(200, JSON.stringify(expectedTxid))

    await broadcastTransaction(`  ${BOOST_TX_HEX}\n`, { fetch })

    expect(JSON.parse(String(calls[0].init.body)).txhex).toBe(BOOST_TX_HEX)
  })

  it('accepts a bare (unquoted) txid in the response', async () => {
    const { fetch } = fakeFetch(200, `${expectedTxid.toUpperCase()}\n`)
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).resolves.toBe(expectedTxid)
  })

  it('falls back to the locally computed txid when the response has none', async () => {
    for (const body of ['', '{"ok":true}', '"not-a-txid"']) {
      const { fetch } = fakeFetch(200, body)
      await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).resolves.toBe(expectedTxid)
    }
  })

  it('rejects bad hex before making any request', async () => {
    const { fetch, calls } = fakeFetch(200, '')
    await expect(broadcastTransaction('xyz', { fetch })).rejects.toThrow(/hex bytes/)
    expect(calls).toHaveLength(0)
  })

  it('rejects an unsupported network', async () => {
    const { fetch, calls } = fakeFetch(200, '')
    // @ts-expect-error: testing a value outside the Network type
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch, network: 'regtest' })).rejects.toThrow(/Unsupported network "regtest"/)
    expect(calls).toHaveLength(0)
  })

  it('reports an HTTP rejection with status and body', async () => {
    const { fetch } = fakeFetch(400, 'unexpected response code 500: 258: txn-mempool-conflict')
    const error = await broadcastTransaction(BOOST_TX_HEX, { fetch }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(BroadcastError)
    expect((error as BroadcastError).status).toBe(400)
    expect((error as BroadcastError).body).toContain('txn-mempool-conflict')
    expect((error as BroadcastError).message).toBe(
      'Broadcast rejected (HTTP 400): unexpected response code 500: 258: txn-mempool-conflict',
    )
  })

  it('unwraps the JSON string WhatsOnChain sends with a rejection', async () => {
    const { fetch } = fakeFetch(400, '"unexpected response code 500: TX decode failed"')
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).rejects.toThrow(
      'Broadcast rejected (HTTP 400): unexpected response code 500: TX decode failed',
    )
  })

  it('strips HTML error pages down to their text', async () => {
    const page = '<html><head><title>429 Too Many Requests</title><style>b{}</style></head><body><center><h1>429 Too Many Requests</h1></center></body></html>'
    const { fetch } = fakeFetch(429, page)
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).rejects.toThrow(
      'Broadcast rejected (HTTP 429): 429 Too Many Requests 429 Too Many Requests',
    )
  })

  it('shortens very long error bodies', async () => {
    const { fetch } = fakeFetch(400, 'x'.repeat(1000))
    const error = (await broadcastTransaction(BOOST_TX_HEX, { fetch }).catch((e: unknown) => e)) as BroadcastError
    expect(error.message.length).toBeLessThan(340)
    expect(error.message.endsWith('...')).toBe(true)
    expect(error.body).toHaveLength(1000)
  })

  it('uses the status text when the error body is empty', async () => {
    const { fetch } = fakeFetch(503, '', 'Service Unavailable')
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).rejects.toThrow('Broadcast rejected (HTTP 503): Service Unavailable')
  })

  it('says so when there is neither body nor status text', async () => {
    const { fetch } = fakeFetch(500, '')
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).rejects.toThrow('Broadcast rejected (HTTP 500): no response body')
  })

  it('wraps network failures', async () => {
    const fetch = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof globalThis.fetch
    const error = await broadcastTransaction(BOOST_TX_HEX, { fetch }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(BroadcastError)
    expect((error as Error).message).toBe(`Could not reach ${DEFAULT_BASE_URL}: fetch failed`)
    expect((error as Error).cause).toBeInstanceOf(TypeError)
  })

  it('wraps non-Error throws from fetch', async () => {
    const fetch = (async () => {
      throw 'offline'
    }) as typeof globalThis.fetch
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).rejects.toThrow(`Could not reach ${DEFAULT_BASE_URL}: offline`)
  })

  it('needs a fetch implementation', async () => {
    const original = globalThis.fetch
    // @ts-expect-error: simulate a runtime without fetch
    delete globalThis.fetch
    try {
      await expect(broadcastTransaction(BOOST_TX_HEX)).rejects.toThrow(/No fetch implementation/)
    } finally {
      globalThis.fetch = original
    }
  })

  it('uses the global fetch by default', async () => {
    const original = globalThis.fetch
    const { fetch, calls } = fakeFetch(200, JSON.stringify(expectedTxid))
    globalThis.fetch = fetch
    try {
      await expect(broadcastTransaction(BOOST_TX_HEX)).resolves.toBe(expectedTxid)
      expect(calls).toHaveLength(1)
    } finally {
      globalThis.fetch = original
    }
  })
})
