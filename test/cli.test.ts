import { describe, expect, it } from 'vitest'
import { USAGE, run } from '../src/cli'
import type { CliIO } from '../src/cli'
import type { BroadcastOptions } from '../src/broadcast'
import { BroadcastError } from '../src/broadcast'
import { BOOST_TX_HEX } from './fixtures'

const TXID = 'a'.repeat(64)

function harness(overrides: Partial<CliIO> = {}) {
  const out: string[] = []
  const err: string[] = []
  const calls: { hex: string; options: BroadcastOptions }[] = []
  const io: CliIO = {
    stdout: (line) => out.push(line),
    stderr: (line) => err.push(line),
    broadcast: async (hex, options) => {
      calls.push({ hex, options })
      return TXID
    },
    ...overrides,
  }
  return { io, out, err, calls }
}

describe('cli', () => {
  it('broadcasts the hex argument and prints the txid', async () => {
    const h = harness()
    await expect(run([BOOST_TX_HEX], h.io)).resolves.toBe(0)
    expect(h.out).toEqual([TXID])
    expect(h.calls).toEqual([{ hex: BOOST_TX_HEX, options: { network: 'main', apiKey: undefined } }])
  })

  it('prints usage and exits 1 with no transaction', async () => {
    const h = harness()
    await expect(run([], h.io)).resolves.toBe(1)
    expect(h.err).toEqual([USAGE])
    expect(h.calls).toHaveLength(0)
  })

  it('prints help on --help and -h', async () => {
    for (const flag of ['--help', '-h']) {
      const h = harness()
      await expect(run([flag], h.io)).resolves.toBe(0)
      expect(h.out).toEqual([USAGE])
    }
  })

  it('reads the hex from stdin when no argument or "-" is given', async () => {
    for (const argv of [[], ['-']]) {
      const h = harness({ readStdin: async () => `${BOOST_TX_HEX}\n` })
      await expect(run(argv, h.io)).resolves.toBe(0)
      expect(h.calls[0].hex).toBe(BOOST_TX_HEX)
    }
  })

  it('exits 1 when stdin is empty', async () => {
    const h = harness({ readStdin: async () => '' })
    await expect(run(['-'], h.io)).resolves.toBe(1)
  })

  it('takes --network and --api-key, in both spellings', async () => {
    const a = harness()
    await run(['--network', 'test', '--api-key', 'secret', BOOST_TX_HEX], a.io)
    expect(a.calls[0].options).toEqual({ network: 'test', apiKey: 'secret' })

    const b = harness()
    await run(['-n', 'stn', '-k', 'k2', BOOST_TX_HEX], b.io)
    expect(b.calls[0].options).toEqual({ network: 'stn', apiKey: 'k2' })

    const c = harness()
    await run(['--network=test', '--api-key=k3', BOOST_TX_HEX], c.io)
    expect(c.calls[0].options).toEqual({ network: 'test', apiKey: 'k3' })
  })

  it('falls back to BSV_NETWORK and WOC_API_KEY', async () => {
    const h = harness({ env: { BSV_NETWORK: 'test', WOC_API_KEY: 'from-env' } })
    await run([BOOST_TX_HEX], h.io)
    expect(h.calls[0].options).toEqual({ network: 'test', apiKey: 'from-env' })
  })

  it('rejects an unsupported network with exit 2', async () => {
    const h = harness()
    await expect(run(['--network', 'regtest', BOOST_TX_HEX], h.io)).resolves.toBe(2)
    expect(h.err[0]).toMatch(/unsupported network "regtest"/)
    expect(h.calls).toHaveLength(0)
  })

  it('rejects unknown options, missing values and extra arguments with exit 2', async () => {
    for (const argv of [['--nope', BOOST_TX_HEX], ['--network'], ['--api-key'], [BOOST_TX_HEX, BOOST_TX_HEX]]) {
      const h = harness()
      await expect(run(argv, h.io)).resolves.toBe(2)
      expect(h.err[0]).toMatch(/^broadcast-transaction: /)
    }
  })

  it('prints the error and exits 1 when the broadcast fails', async () => {
    const h = harness({
      broadcast: async () => {
        throw new BroadcastError('Broadcast rejected (HTTP 400): bad-txns')
      },
    })
    await expect(run([BOOST_TX_HEX], h.io)).resolves.toBe(1)
    expect(h.err).toEqual(['broadcast-transaction: Broadcast rejected (HTTP 400): bad-txns'])
    expect(h.out).toEqual([])
  })

  it('handles non-Error failures', async () => {
    const h = harness({
      broadcast: async () => {
        throw 'boom'
      },
    })
    await expect(run([BOOST_TX_HEX], h.io)).resolves.toBe(1)
    expect(h.err).toEqual(['broadcast-transaction: boom'])
  })

  it('uses the real broadcaster by default (bad hex fails before any request)', async () => {
    const h = harness({ broadcast: undefined })
    await expect(run(['zz'], h.io)).resolves.toBe(1)
    expect(h.err[0]).toMatch(/hex bytes/)
  })
})
