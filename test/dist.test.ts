// Checks the built package the way users get it from npm: require(), the bin, and the type declarations.
// `npm test` builds first (pretest), so dist/ is always fresh here.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GENESIS_COINBASE_HEX, GENESIS_COINBASE_TXID } from './fixtures'

const root = resolve(__dirname, '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const requireFromRoot = createRequire(resolve(root, 'package.json'))

describe('built package', () => {
  it('has main, types and bin files', () => {
    for (const file of [pkg.main, pkg.types, pkg.bin['broadcast-transaction']]) {
      expect(existsSync(resolve(root, file)), file).toBe(true)
    }
  })

  it('require() returns the broadcast function, as in 0.x', () => {
    const broadcastTransaction = requireFromRoot(`./${pkg.main}`)
    expect(typeof broadcastTransaction).toBe('function')
    expect(broadcastTransaction.default).toBe(broadcastTransaction)
    expect(broadcastTransaction.txidFromHex(GENESIS_COINBASE_HEX)).toBe(GENESIS_COINBASE_TXID)
  })

  it('the bin starts with a node shebang and prints help', () => {
    const bin = resolve(root, pkg.bin['broadcast-transaction'])
    expect(readFileSync(bin, 'utf8').startsWith('#!/usr/bin/env node')).toBe(true)
    const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' })
    expect(help).toContain('usage: broadcast-transaction')
  })

  it('the bin exits 1 on bad hex without touching the network', () => {
    const bin = resolve(root, pkg.bin['broadcast-transaction'])
    const result = spawnSync(process.execPath, [bin, 'not-hex'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/hex bytes/)
  })
})
