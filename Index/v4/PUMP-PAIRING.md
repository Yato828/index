# Launching and inspecting a MEMAQ pair

The browser entry is `pump-entry.js`. GitHub Pages serves the compiled ES module at `site/pump-bundle.js`. Run these commands from `Index/v4` to rebuild and check the artifact.

```sh
npm ci --ignore-scripts --no-fund --no-audit
./node_modules/.bin/esbuild pump-entry.js --bundle --inject:polyfill.js --format=esm --platform=browser '--define:process.env.NODE_ENV="production"' --define:process.browser=true --minify --outfile=../../site/pump-bundle.js
node --test pump-read.test.mjs pump-prepare.test.mjs ../../pool-tests.mjs
```

For an optional read-only Chrome test, make Playwright available to Node and run `node pump-browser-check.cjs`. It serves the local bundle at the Pages origin in a clean browser context. Its network allowlist permits only public Solana account and genesis reads. The example token in the test is unrelated to MEMAQ.

## Configuration and behavior

Use the independently verified public MEMAQ mint in `site/project.json` under `ca`. Keep it empty until that address is confirmed. The SDK can establish whether a token qualifies as a Pump quote. It cannot establish that the project owns the token or endorses its use.

- `checkQuote(mint)` runs the [Pump quote lookup](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATE_WITH_PUMP_COIN_QUOTE.md). It resolves the quote token program, any required upstream bonding curves, and migrated pools and vaults. It throws if resolution fails.
- `prepare({address, name, symbol, uri, quoteMint})` resolves the accounts again, builds a single `create_v2` instruction and simulates it before asking for a wallet signature. A missing, SOL, unsupported or unavailable quote stops the launch. The client and server use the official configured mint as the only quote. The legacy transaction is limited to 1,232 bytes. A deep quote chain with multiple migrated pools may require a versioned transaction with lookup tables, which this wallet flow does not support.
- `inspectPair(mint, quoteMint)` derives the Pump bonding curve from the proposed base mint, checks program ownership, decodes it through the SDK and compares its stored quote mint. A missing curve produces `matched: false`. A transport failure throws. The `complete` flag marks completion of the curve. Verifying subsequent pool liquidity requires a separate check. This lookup does not enumerate members. Discovering new base mints requires submitted addresses or a service indexing Pump creation events.

- `inspectPairs(tokens, quoteMint, rpc)` checks the native Pump quote of up to 100 base mints on mainnet per call. After a curve completes, the [PumpSwap](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md) pool must have the canonical address and authority, correct program, expected base and quote, and funded vaults owned by the pool. Its spendable quote balance excludes protocol and creator fees. Pricing includes the signed virtual quote reserve. An unavailable pool check never creates a fake pool.

The browser uses [PublicNode's shared Solana HTTPS and WebSocket endpoints](https://solana.publicnode.com/). It checks the mainnet genesis hash and retains the successful check for the module lifetime. PublicNode can rate-limit requests. Never put a private RPC key or signing key in the Pages artifact.

The launch keeps creator fees with the creator and disables Holder Rewards. The launch instruction does not deduct an index fee or seed liquidity. The independent [fee index](../../backend/README.md#fee-index) allocates part of the main token's verified SOL creator fees after funding. `collectMainFees` uses the Pump curve. `collectPoolFees` uses the canonical PumpSwap pool and unwraps a temporary WSOL account. Both require a wallet signature. See [Pump's current fee schedule](https://solana.pump.fun/docs/fees) before quoting rates.
