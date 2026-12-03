import * as core from './broadcast'

/**
 * The package's main export is the broadcast function itself, so both of these keep working:
 *
 *   const broadcastTransaction = require('broadcast-transaction')
 *   import broadcastTransaction from 'broadcast-transaction'
 *
 * Helpers ride along on it: `broadcastTransaction.txidFromHex(hex)` and friends.
 */
function broadcastTransaction(hex: string, options?: core.BroadcastOptions): Promise<string> {
  return core.broadcastTransaction(hex, options)
}

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace broadcastTransaction {
  export type BroadcastOptions = core.BroadcastOptions
  export type Network = core.Network
  export const broadcast = core.broadcastTransaction
  export const txidFromHex = core.txidFromHex
  export const isTransactionHex = core.isTransactionHex
  export const BroadcastError = core.BroadcastError
  export type BroadcastError = core.BroadcastError
  export const NETWORKS = core.NETWORKS
  export const DEFAULT_BASE_URL = core.DEFAULT_BASE_URL
}

// For bundlers that look for `.default` on a CommonJS module.
Object.defineProperty(broadcastTransaction, 'default', { value: broadcastTransaction, enumerable: false })

export = broadcastTransaction
