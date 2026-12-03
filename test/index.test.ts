import { describe, expect, it } from 'vitest'
import broadcastTransaction from '../src/index'
import { BOOST_TX_HEX, fakeFetch } from './fixtures'

describe('package entry point', () => {
  it('is callable as the broadcast function, like 0.x', async () => {
    const txid = broadcastTransaction.txidFromHex(BOOST_TX_HEX)
    const { fetch } = fakeFetch(200, JSON.stringify(txid))

    expect(typeof broadcastTransaction).toBe('function')
    await expect(broadcastTransaction(BOOST_TX_HEX, { fetch })).resolves.toBe(txid)
  })

  it('carries the helpers and a default export', () => {
    expect(broadcastTransaction.broadcast).toBeTypeOf('function')
    expect(broadcastTransaction.isTransactionHex('00')).toBe(true)
    expect(new broadcastTransaction.BroadcastError('x')).toBeInstanceOf(Error)
    expect(broadcastTransaction.NETWORKS).toEqual(['main', 'test', 'stn'])
    expect(broadcastTransaction.DEFAULT_BASE_URL).toMatch(/^https:\/\/api\.whatsonchain\.com/)
    expect((broadcastTransaction as unknown as { default: unknown }).default).toBe(broadcastTransaction)
  })

})
