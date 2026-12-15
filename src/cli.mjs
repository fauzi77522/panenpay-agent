#!/usr/bin/env node
// PanenPay Agent CLI — Stellar testnet escrow for farm produce orders.
// Usage: node src/cli.mjs <setup|quote|demo|status> [--crop selada-kriting] [--kg 10]
import { writeFileSync, existsSync } from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  quoteOrder, makeOrder, loadKeys, loadOrders, fundWithFriendbot,
  getBalance, depositToEscrow, releaseEscrow, refundEscrow,
  explorerTx, explorerAccount, fmtAmount,
} from './lib.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'demo';
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};

async function setup() {
  const envPath = new URL('../.env', import.meta.url).pathname;
  if (existsSync(envPath) && loadKeys()) {
    console.log('Keys already exist in .env — reusing them.');
    return loadKeys();
  }
  const roles = ['buyer', 'farmer', 'escrow', 'coop'];
  const keys = {};
  const lines = ['# PanenPay testnet keys — generated locally, never commit, never mainnet'];
  for (const role of roles) {
    keys[role] = StellarSdk.Keypair.random();
    lines.push(`${role.toUpperCase()}_SECRET=${keys[role].secret()}`);
    console.log(`${role.padEnd(7)} ${keys[role].publicKey()}`);
  }
  writeFileSync(envPath, lines.join('\n') + '\n', { mode: 0o600 });
  console.log('\nFunding all four accounts via friendbot (testnet)...');
  for (const role of roles) {
    await fundWithFriendbot(keys[role].publicKey());
    console.log(`  funded ${role}: ${await getBalance(keys[role].publicKey())} XLM (testnet)`);
  }
  return keys;
}

function printQuote(q) {
  console.log(`Quote: ${q.kg} kg ${q.crop} @ Rp${q.priceIdrPerKg.toLocaleString('id-ID')}/kg`);
  console.log(`  total        Rp${q.totalIdr.toLocaleString('id-ID')}  =  ${fmtAmount(q.totalXlm)} XLM (ref Rp${q.idrPerXlmReference.toLocaleString('id-ID')}/XLM)`);
  console.log(`  farmer gets  ${fmtAmount(q.farmerReceivesXlm)} XLM`);
  console.log(`  coop fee 2%  ${fmtAmount(q.coopFeeXlm)} XLM`);
}

async function demo() {
  console.log('=== PanenPay Agent — end-to-end demo on Stellar TESTNET ===\n');
  const keys = await setup();
  const quote = quoteOrder({ crop: opt('crop', 'selada-kriting'), kg: Number(opt('kg', 10)) });
  printQuote(quote);
  const order = makeOrder(quote);
  console.log(`\nOrder ${order.id}  memo-hash ${order.memoHash.slice(0, 16)}…`);

  console.log('\n[1] Buyer deposits into escrow agent account...');
  await depositToEscrow(keys, order);
  console.log(`    tx ${order.txs.deposit}`);
  console.log(`    ${explorerTx(order.txs.deposit)}`);

  console.log('\n[2] Farmer confirms harvest & delivery -> escrow releases');
  console.log('    (farmer + cooperative fee, one atomic transaction)...');
  await releaseEscrow(keys, order);
  console.log(`    tx ${order.txs.release}`);
  console.log(`    ${explorerTx(order.txs.release)}`);

  console.log('\n[3] Cancellation path: second order, refunded in full...');
  const order2 = makeOrder(quoteOrder({ crop: 'pakcoy', kg: 5 }));
  await depositToEscrow(keys, order2);
  await refundEscrow(keys, order2);
  console.log(`    order ${order2.id} deposit tx ${order2.txs.deposit}`);
  console.log(`    order ${order2.id} refund  tx ${order2.txs.refund}`);
  console.log(`    ${explorerTx(order2.txs.refund)}`);

  console.log('\nBalances after demo (testnet XLM):');
  for (const role of ['buyer', 'farmer', 'escrow', 'coop']) {
    console.log(`  ${role.padEnd(7)} ${await getBalance(keys[role].publicKey())}  ${explorerAccount(keys[role].publicKey())}`);
  }
  console.log('\nDemo complete. Run `npm run serve` for the web UI.');
}

async function status() {
  const keys = loadKeys();
  if (!keys) { console.log('No keys yet — run `npm run setup` first.'); return; }
  for (const role of ['buyer', 'farmer', 'escrow', 'coop']) {
    console.log(`${role.padEnd(7)} ${keys[role].publicKey()}  ${await getBalance(keys[role].publicKey())} XLM`);
  }
  const orders = loadOrders();
  console.log(`\n${orders.length} order(s) recorded:`);
  for (const o of orders) console.log(`  ${o.id}  ${o.status.padEnd(9)} ${o.kg}kg ${o.crop}  ${fmtAmount(o.totalXlm)} XLM`);
}

const commands = {
  setup,
  quote: async () => printQuote(quoteOrder({ crop: opt('crop', 'selada-kriting'), kg: Number(opt('kg', 10)) })),
  demo,
  status,
};
if (!commands[cmd]) { console.error(`unknown command: ${cmd}`); process.exit(1); }
commands[cmd]().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
