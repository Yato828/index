# MEMAQ pair registry

See [deployment instructions](../DEPLOY.md) for the Pages + API and single-domain setups. Node 26 serves both the frontend and API. Use `node backend/server.mjs` for local development. The default URL is http://127.0.0.1:8791/. The split-server browser tests also expect a static server on port 8789 using `python3 -m http.server 8789 --bind 127.0.0.1 --directory site`.

The server starts with the CA in site/project.json unless a value is already saved in SQLite. Pages without a configured API can only show local history and public API results. An empty mint disables pair checks but allows separate SOL launches.

## Contract address

Open [Admin](http://127.0.0.1:8791/admin/) directly in your browser. Paste the full Solana token mint, enter the password and save. Verify the address independently before publishing. Public deployments check the token account through RPC. This cannot establish project ownership. Removing the address disables MEMAQ pair checks.

The local process generates `backend/.admin-password` on first start, readable only by the current user. Keep the backend directory outside the public web root. To rotate the password or deploy, configure `MEMAQ_ADMIN_PASSWORD` as a server secret of at least 16 characters and restart. Serve only `site/` as static assets.

For a public site use one registry process with persistent SQLite, HTTPS and an allowed frontend origin. Set `api` in `site/project.json` to the HTTPS registry origin. Forward `/api/address-stream` without proxy buffering. The admin form sends the password only on save or removal. No browser session or client-side credential is stored. Static-only deployments display the configured CA but cannot edit it.

## Launch history

The history uses the same SQLite file. A background metadata lookup on history reads stores public Jupiter names, symbols and thumbnails up to 64 KiB. Larger images retain their URLs. Public deployments can host content-addressed image and metadata files. A small preview also stays in the originating browser.

- `POST /api/intent` records the new public mint and the current confirmed slot before signing. The body contains only `token`.
- `POST /api/launch?signature=SIGNATURE` takes the same body after confirmation. The server loads the public transaction from mainnet and checks success, the signing mint, Pump create_v2 and the slot window. This links a launch to a prior intent, without authenticating the web client. Set `SOLANA_RPC` to a trusted mainnet endpoint if needed.
- `GET /api/history` returns a page of unique coins. Pass `next` as `after` for additional pages. Historical pairs do not imply current liquidity.

## API

- `GET /api/capabilities` reports public upload availability. `POST /api/metadata` accepts form data and returns the HTTPS URI of the hosted JSON. `GET /api/media/{id}` returns immutable files.
- `POST /api/admin/address` takes a password, previous mint and replacement mint. `GET /api/address-stream` broadcasts the public address only.
- Submitted signatures are checked again in the background during the 24-hour intent lifetime. The service never signs or resubmits transactions.

- `GET /api/status` returns the configured mint and activation state.
- `GET /api/pair?mint=QUOTE&token=BASE` inspects a Pump curve and looks up Raydium CPMM reserves. Confirmed matches enter the historical feed without changing the live board.
- `POST /api/register?mint=QUOTE` accepts a JSON object containing only the token mint, for example `{"token":"BASE"}`. It upserts a launch only when the on-chain Pump account has the configured quote. The primary key is the pair of mints. No signature, funds, wallet identity or list of user assets is accepted.
- `GET /api/index?mint=QUOTE` returns registered Pump launches in pages of 100. Pass `after` from the previous response's `next` for additional pages. The first page also includes Raydium data, refreshed on demand after 60 seconds. Group pools by base mint for display. Raydium entries are never persisted as permanent membership.

A missing response or a partial scan does not prove that no pair exists. A completed curve does not establish a current PumpSwap reserve. A Raydium match represents indexed reserves and can lag. Neither result proves a project's identity, who owns LP shares or a right to receive money. Rate-limited endpoints may be temporarily unavailable. Pump evidence is collected on submitted addresses, without a historical event crawler.

Personal indices are independent of the registry. The first complete Jupiter market-cap snapshot for one to five mints is the 1× baseline. The product of cap ratios is shown separately from manual multipliers. Fees accrue at trading venues. The registry does not sign transactions, route fees, issue rewards or hold user funds.

## Checks

```sh
node --test pool-sdk/pool.test.mjs backend/server.test.mjs pool-tests.mjs fee-tests.mjs reading-tests.mjs Index/v4/pump-read.test.mjs Index/v4/pump-prepare.test.mjs
node ca-ui.cjs
node pairing-ui.cjs
node remote-ui.cjs
```

The browser tests use the local Chrome and Playwright installation. They stub the wallet, launch transport and external registry. No real wallet signatures are requested.


Browser checks use the workstation Playwright installation. For rebuilding SDKs run npm ci --ignore-scripts in Index/v4 and pool-sdk, then follow Index/v4/PUMP-PAIRING.md and run sh pool-sdk/build.sh from the root. Run npm ci and npm run build in site to rebuild React assets. The optional live-reads.mjs and verify-launch.mjs scripts read public chain data and do not publish launches.
