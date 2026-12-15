# 🥬 PanenPay Agent

**Escrow micro-payments for farm produce orders on Stellar testnet.**

Smallholder farmers and the warungs (small food stalls) and cooperatives that
buy from them settle in cash, on trust, with no record. The buyer worries the
harvest won't arrive; the farmer worries the buyer won't pay. PanenPay Agent
puts a neutral escrow agent between them on Stellar:

1. **Quote** — the agent prices the order from a recorded price board
   (IDR/kg) and converts to XLM at a recorded reference rate. The quote
   shows exactly what the farmer receives and the 2% cooperative fee.
2. **Deposit** — the buyer pays the full amount into the escrow agent
   account. The transaction memo is the SHA-256 hash of the order terms, so
   anyone can verify what was agreed without putting personal data on-chain.
3. **Release** — when the farmer confirms harvest and delivery, the escrow
   releases payment to the farmer **and** the cooperative fee in **one
   atomic Stellar transaction** (two payment operations).
4. **Refund** — if the order is cancelled before delivery, the escrow
   refunds the buyer in full.

Built during Stellar Hacks: Full Orbit (Dec 2026), inspired by a real
6.5 × 10 m curly-lettuce greenhouse being built in Indonesia.

![Demo output](docs/screenshot-demo.png)

## Run it (one command)

Requirements: Node.js ≥ 20. Testnet only — no real money, no API keys.

```bash
npm install
npm run demo
```

The demo generates four testnet accounts (buyer, farmer, escrow agent,
cooperative), funds them via friendbot, then runs a full order lifecycle:
quote → deposit → release, plus a second order that is cancelled and
refunded. Every step prints its testnet transaction hash and explorer link.

Web UI (quote calculator, balances, order ledger with explorer links):

```bash
npm run serve   # http://localhost:4173
```

Other commands: `npm run quote -- --crop pakcoy --kg 5`, `npm run status`,
`npm test` (unit tests for quote math and memo hashing).

## Verified on Stellar testnet

Demo run, 16 Dec 2026 (WIB). Accounts:

| Role | Public key |
|---|---|
| Buyer | `GDIOJUONMATS65FSX3GF765WK23Z4VPCUTV7SHUT7NZMNWBTTMRHISRC` |
| Farmer | `GCK4FHQSCE7BJYEGZ3SF2QLINTLOPZUEH3S2DZMRPONVPVR3V6KPNDLD` |
| Escrow agent | `GCBQOWCLBZROZDLQ5LIY3ESGRKOW2B6YZWUCSJCVTYUE5CF4G44ULOEX` |
| Cooperative | `GCX4KZLNIQ7WSF2WJBOQUNTBT7MXUTLZEYYENZDDVMYFWSRMQGNMMTIS` |

Transactions (stellar.expert, testnet):

- Deposit 53.8461538 XLM (10 kg curly lettuce):
  [`495e3b14…0a5b`](https://stellar.expert/explorer/testnet/tx/495e3b1409039fc38567424e52f9d6f6acadd7548c9fae91bb284d658aae0a5b)
- Release — farmer 52.7692308 XLM + coop fee 1.0769231 XLM, one tx, 2 ops:
  [`f0257d81…d1b`](https://stellar.expert/explorer/testnet/tx/f0257d8153ff0bf44e464e7a7d5d951ce631dd72150ae91ffb30e8b5aab71d1b)
- Cancelled order deposit:
  [`04cc72a7…f32`](https://stellar.expert/explorer/testnet/tx/04cc72a7a24cf2a99a4d7a9c0a753553fccb1a25ab64ec32c2af4d0d92a74f32)
- Refund in full:
  [`b4370a4a…c16`](https://stellar.expert/explorer/testnet/tx/b4370a4a6df2ab7a61248ae17507c75ecb1af71ceccb39ae891ce1da49631c16)

Re-running `npm run demo` creates fresh orders and transactions on your own
testnet accounts.

## How it works

- `src/lib.mjs` — core: price board + quote math, order/memo hashing,
  escrow deposit/release/refund via `@stellar/stellar-sdk` and Horizon
  testnet, local JSON order ledger (`data/`, gitignored).
- `src/cli.mjs` — `setup | quote | demo | status`.
- `src/server.mjs` + `public/index.html` — zero-dependency web UI and JSON
  API (`/api/quote`, `/api/orders`, `/api/balances`, `/api/prices`).
- Keys are generated locally into `.env` (mode 0600, gitignored). See
  `.env.example`. **Testnet keys only — never put mainnet secrets here.**

## Honest limitations & roadmap

- The escrow agent is currently a **custodial account** operated by the
  agent software. Production path: Stellar **multisig** (buyer + farmer +
  cooperative thresholds) or a **Soroban escrow contract** with timelock
  auto-refund, so no single party can move funds alone.
- Prices and the IDR/XLM rate are **recorded references** in code, not a
  live oracle. Production path: cooperative price-board feed + a price
  oracle, with the quote recording its sources (already the design).
- Settlement asset is testnet XLM. Production path: **USDC on Stellar**
  with trustlines, so farmers are not exposed to XLM volatility between
  quote and release.
- Delivery confirmation is a CLI/agent step, not yet a signed farmer +
  buyer attestation flow in the UI.

## License

MIT
