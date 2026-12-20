# MEMAQ pair registry

See [deployment instructions](../DEPLOY.md) for the Pages + API and single-domain setups. Node 26 serves both the frontend and API. Use `node backend/server.mjs` for local development. The default URL is http://127.0.0.1:8791/. The split-server browser tests also expect a static server on port 8789 using `python3 -m http.server 8789 --bind 127.0.0.1 --directory site`.

The server starts with the CA in site/project.json unless a value is already saved in SQLite. Pages without a configured API can display the walkthrough, launch preview and personal indices. Public launch registration and signing require the shared API. An empty mint disables both launch and pair verification. The launchpad only offers the new coin as base and the configured $MEMAQ mint as quote.

## Contract address

Open [Admin](http://127.0.0.1:8791/admin/) directly in your browser. Paste the full Solana token mint, enter the password and save. Verify the address independently before publishing. Public deployments check the token account through RPC. This cannot establish project ownership. Removing the address disables launches and pair checks.

The local process generates `backend/.admin-password` on first start, readable only by the current user. Keep the backend directory outside the public web root. To rotate the password or deploy, configure `MEMAQ_ADMIN_PASSWORD` as a server secret of at least 16 characters and restart. Serve only `site/` as static assets.

For a public site use one registry process with persistent SQLite, HTTPS and an allowed frontend origin. Set `api` in `site/project.json` to the HTTPS registry origin. Forward `/api/address-stream` without proxy buffering. The admin form sends the password only on save or removal. No browser session or client-side credential is stored. Static-only deployments display the configured CA but cannot edit it.

## Launch history

The history uses the same SQLite file. A background metadata lookup on history reads stores public Jupiter names, symbols and thumbnails up to 64 KiB. Larger images retain their URLs. Public deployments can host content-addressed image and metadata files. A small preview also stays in the originating browser.

- `POST /api/intent?mint=QUOTE` binds the new public mint to the current official quote and confirmed slot before signing. The body contains only `token`.
- `POST /api/launch?mint=QUOTE&signature=SIGNATURE` takes the same body after confirmation. The server loads the public transaction from mainnet and checks the successful signature, signing mint, Pump create_v2, slot window, native quote and creator wallet against the Pump curve. The uploaded logo, name and ticker join the launch feed only after verification. A changed or missing quote stops new submissions. Reconciliation resumes original pending signatures when their quote is active. This links a launch to a prior intent, without authenticating the web client. Set `SOLANA_RPC` to a trusted mainnet endpoint if needed.
- `GET /api/history` returns a page of unique Pump pairs with the configured quote. Standalone pool observations and historical SOL launches stay out of the feed. Pass `next` as `after` for additional pages. Historical pairs do not imply current liquidity.

## API

- `GET /api/capabilities` reports public upload availability. `POST /api/metadata` accepts form data and returns the HTTPS URI of the hosted JSON. `GET /api/media/{id}` returns immutable files.
- `POST /api/admin/address` takes a password, previous mint and replacement mint. `GET /api/address-stream` broadcasts the public address only.
- Submitted signatures are checked again in the background during the 24-hour intent lifetime. The service never signs or resubmits transactions.

- `GET /api/status` returns the configured mint and activation state.
- `GET /api/pair?mint=QUOTE&token=BASE` checks the native Pump curve and, after graduation, reads its canonical PumpSwap pool and vaults. This read does not register a launch.
- `POST /api/register?mint=QUOTE` accepts a JSON object containing only the token mint, for example `{"token":"BASE"}`. It upserts a launch only when the on-chain Pump account has the configured quote. This adds the pair to the public history but does not qualify it for the fee index. The primary key is the pair of mints. No signature, funds, wallet identity or list of user assets is accepted.
- `GET /api/index?mint=QUOTE` returns registered Pump launches in pages of 100. Pass `after` from the previous response's `next` for additional pages. Each page rechecks the registered curves and canonical PumpSwap pools on demand, with up to 60 seconds of caching per page. The registry persists the launch, not a perpetual claim of liquidity.

The board shows a PumpSwap pool only after a completed Pump curve, a verified canonical [PumpSwap](https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md) account and positive spendable reserves in both associated token accounts. Quote liquidity excludes accrued creator and protocol fees. The spot ratio includes the signed virtual quote adjustment. Both vaults and the pool are read in one RPC snapshot. A partial scan may show the last verified curve without current pool information. A listing alone does not establish entitlement to rewards. The registry uses submitted mint addresses and does not crawl historical creation events.

Personal indices are independent of the registry. The first complete Jupiter market-cap snapshot for one to five mints is the 1× baseline. The product of cap ratios is shown separately from manual multipliers. Fees accrue at trading venues. The registry records verified reward rounds. Only the connected wallets sign and send transactions.

## Fee index

See [operator instructions](../DEPLOY.md) for setup, funding and recovery. Only a submitted, verified platform launch with the official Pump quote and its creator as fee payer qualifies. The API links an intent to a mint and its transaction, without proving a unique human or exclusive use of the site. Previous historical entries without a verified creation signature do not qualify automatically. The launch feed only lists a verified platform launch with the official quote. Registering a standalone pair cannot create a launch card.

- `GET /api/rewards?mint=QUOTE` reports configuration, global launch counts, sponsorship and the latest funded allocation. Pass `token=BASE` for an individual launch number and its base eligibility.
- `GET /api/reward-rounds?mint=QUOTE&id=N` reports a funded round and receipt signatures. Omit the ID for the latest. The ledger records public addresses, transaction signatures and the market cap snapshots used in each new round. Provider observations are off-chain data. An allocation is a record in SQLite. Funds remain under treasury control.
- `POST /api/admin/rewards` requires the current `mint`, `password` and `action`. The admin page uses `status`, `preview`, `prepare-deposit`, `check-deposit`, `fund`, `cost`, `reserve` and `settle`. Signing happens in the browser. The password alone cannot move funds.
- Each mint-specific SOL sweep from Pump v3 or PumpSwap v2 funds at most one round. Only the exact subsequent 30% deposit qualifies. All calculations use lamports. Largest remainders distribute rounding differences, with any odd lamport in a project's split going to the buyback.
- A launch’s weight is its USD market cap at the round snapshot divided by its first valid USD market cap recorded after verification. The server checks the original finalized creation transaction before inclusion. A move from $50,000 to $100,000 gives 2×, to $250,000 gives 5× and to $25,000 gives 0.5×. Each allocation equals the funded lamports multiplied by the launch weight and divided by the total weight. A coin’s own creator fees stay with its creator.
- The background worker takes the first available sample and refreshes up to 30 launches per batch. The first sample may be later than the first trade, especially for a restored database. Only fresh estimates appear as `market` in the launch history. At the first calculation after collection, a complete set of market caps is pinned to the collection signature in SQLite. Reopening a preview, signing a deposit, restarting the API or settling later cannot reprice the same launch. Previously funded rounds keep their original immutable allocations.
- Server-side sources in order are [Pump.fun](https://docs.pump.fun/reference/) with optional `PUMP_API_KEY`, [DEX Screener](https://docs.dexscreener.com/api/reference) for the exact canonical Solana pair, and [Jupiter](https://developers.jup.ag/docs/tokens/token-information) by mint with optional `JUPITER_API_KEY`. Each source may use different supply estimates. Quotes with a supplied timestamp must be at most five minutes old. When the provider omits a timestamp we store the observation time, which cannot establish when the last trade occurred. Missing or invalid market caps block calculation until data is available. FDV, price alone, a browser simulation and operator-supplied values cannot set weights.
- Review the sources, times and both market caps before funding. Spot market caps can be distorted by thin liquidity. Compare the first and current measurements when the data source changes. A larger weight only changes the relative allocation from a fixed deposit.
- Running one API with persistent SQLite is required. Reconciliation only verifies pending signatures. It never rebroadcasts funds. Do not switch the mint or signer addresses while a payout is pending. Back up the database and avoid paying from another application.

## Checks

```sh
node --test pool-sdk/pool.test.mjs backend/*.test.mjs *-tests.mjs Index/v4/pump-read.test.mjs Index/v4/pump-prepare.test.mjs
node rewards-ui.cjs
node ca-ui.cjs
node pairing-ui.cjs
node launch-flow-ui.cjs
node remote-ui.cjs
```

The browser tests use the local Chrome and Playwright installation. They stub the wallet, launch transport and external registry. No real wallet signatures are requested.


Browser checks use the workstation Playwright installation. For rebuilding SDKs run npm ci --ignore-scripts in Index/v4 and pool-sdk, then follow Index/v4/PUMP-PAIRING.md and run sh pool-sdk/build.sh from the root. Run npm ci and npm run build in site to rebuild React assets. The optional live-reads.mjs and verify-launch.mjs scripts read public chain data and do not publish launches.
