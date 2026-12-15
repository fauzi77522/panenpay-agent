# AGENTS.md — PanenPay Agent

One-command demo (Node ≥ 20, testnet only, no API keys):

```bash
npm install && npm run demo
```

- Generates 4 Stellar testnet accounts into `.env` (gitignored), funds via
  friendbot, runs quote → escrow deposit → atomic release (farmer + coop
  fee) and a cancelled-order refund. Prints tx hashes + explorer links.
- Web UI: `npm run serve` → http://localhost:4173
- Tests: `npm test`
- Never commit `.env` or `data/`. Never use mainnet keys.
