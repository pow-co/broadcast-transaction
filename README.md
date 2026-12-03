<p align="center">
  <img src="docs/banner.svg" alt="broadcast-transaction: send a raw Bitcoin SV transaction, get its txid back" width="100%">
</p>

<p align="center">
  <a href="https://github.com/pow-co/broadcast-transaction/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/pow-co/broadcast-transaction/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/broadcast-transaction"><img alt="npm" src="https://img.shields.io/npm/v/broadcast-transaction?color=f59e0b"></a>
  <img alt="Node 18+" src="https://img.shields.io/badge/node-%3E%3D18-334155">
  <img alt="TypeScript" src="https://img.shields.io/badge/types-included-3178c6">
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/dependencies-0-16a34a">
  <a href="LICENSE"><img alt="ISC license" src="https://img.shields.io/badge/license-ISC-64748b"></a>
</p>

**broadcast-transaction** sends a signed, raw Bitcoin SV transaction to the network and gives you back its txid. Use it from the command line, or as a one-function library in Node.

It talks to the [WhatsOnChain](https://whatsonchain.com) API, has no runtime dependencies, and ships its own TypeScript types.

## Quick start

```sh
npx broadcast-transaction 0100000001e43c...00000000
# 1f2e3d...  (the txid)
```

## Command line

```sh
npm install -g broadcast-transaction

broadcast-transaction <transaction-hex>             # broadcast to mainnet, print the txid
broadcast-transaction --network test <hex>          # testnet (or stn)
cat signed.hex | broadcast-transaction              # read the hex from stdin
```

| Option | Default | What it does |
| --- | --- | --- |
| `-n`, `--network <main\|test\|stn>` | `main`, or `$BSV_NETWORK` | Network to broadcast to |
| `-k`, `--api-key <key>` | `$WOC_API_KEY` | WhatsOnChain API key, for higher rate limits |
| `-h`, `--help` | | Show usage |

The txid goes to stdout and errors go to stderr, so it composes in scripts. Exit codes: `0` broadcast, `1` rejected or bad hex, `2` bad arguments.

## In code

```ts
import broadcastTransaction from 'broadcast-transaction'
// or: const broadcastTransaction = require('broadcast-transaction')

const txid = await broadcastTransaction(hex)

// Options are all optional.
await broadcastTransaction(hex, {
  network: 'test',              // 'main' | 'test' | 'stn'
  apiKey: process.env.WOC_API_KEY,
  baseUrl: 'https://api.whatsonchain.com/v1/bsv', // point at a proxy or mirror
  fetch: myFetch,               // inject fetch (tests, custom agents)
})
```

Helpers come along on the same import:

```ts
broadcastTransaction.txidFromHex(hex)      // the txid, computed locally (double SHA-256, byte-reversed)
broadcastTransaction.isTransactionHex(hex) // true for a non-empty, even-length hex string
```

### Errors

Every failure is a `BroadcastError`, with the node's reason in the message:

```ts
try {
  await broadcastTransaction(hex)
} catch (error) {
  if (error instanceof broadcastTransaction.BroadcastError) {
    console.error(error.message) // "Broadcast rejected (HTTP 400): unexpected response code 500: 258: txn-mempool-conflict"
    console.error(error.status)  // 400 (undefined for bad hex or a network failure)
  }
}
```

Malformed hex is rejected before any request is made.

## How it works

1. Checks that the input is hex and computes its txid locally.
2. `POST`s `{ "txhex": "<hex>" }` to `https://api.whatsonchain.com/v1/bsv/<network>/tx/raw`.
3. Returns the txid the API answers with, or the locally computed one if the answer has none.

## Upgrading from 0.4

0.5 is a TypeScript rewrite. The call you already make, `broadcastTransaction(hex)`, works the same. What changed:

- `run-sdk` is gone, so the install is a few kilobytes instead of a large bundle. The backend is still WhatsOnChain.
- The CLI exits non-zero when a broadcast fails (0.4 printed the error and exited `0`), and it can read from stdin.
- New options (`network`, `apiKey`, `baseUrl`, `fetch`), types, and the `txidFromHex` and `isTransactionHex` helpers.

## Development

```sh
npm ci
npm run typecheck      # tsc, source and tests
npm test               # builds, then runs the Vitest suite (no network)
npm run test:coverage  # same, with a coverage floor
```

Source is in `src/` (`broadcast.ts` the library, `cli.ts` the command, `index.ts` the package entry), and tests are in `test/`. CI runs the tests on Node 22 and 24 and installs the packed tarball on Node 18 to 24 on every push and pull request.

## License

[ISC](LICENSE)
