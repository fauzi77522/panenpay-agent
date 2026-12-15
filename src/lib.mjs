// PanenPay Agent core library — Stellar testnet escrow for produce orders.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';

export const HORIZON_URL = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org';
export const server = new StellarSdk.Horizon.Server(HORIZON_URL);
export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

// Reference prices (IDR per kg) recorded for the demo greenhouse crop.
// In production these come from the cooperative's daily price board / oracle;
// the quote memo records exactly which reference was used.
export const PRICE_BOARD_IDR = {
  'selada-kriting': 28000, // curly lettuce, greenhouse grade
  'selada-romaine': 32000,
  'pakcoy': 15000,
  'kangkung': 10000,
};
// Reference IDR per 1 XLM used for testnet demo quotes (recorded, not live).
export const IDR_PER_XLM_REFERENCE = 5200;
export const COOP_FEE_BPS = 200; // 2% cooperative fee on release

export function quoteOrder({ crop = 'selada-kriting', kg = 10 } = {}) {
  const priceIdr = PRICE_BOARD_IDR[crop];
  if (!priceIdr) throw new Error(`unknown crop: ${crop} (known: ${Object.keys(PRICE_BOARD_IDR).join(', ')})`);
  if (!(kg > 0)) throw new Error('kg must be positive');
  const totalIdr = Math.round(priceIdr * kg);
  const totalXlm = totalIdr / IDR_PER_XLM_REFERENCE;
  const feeXlm = (totalXlm * COOP_FEE_BPS) / 10000;
  return {
    crop, kg, priceIdrPerKg: priceIdr, totalIdr,
    idrPerXlmReference: IDR_PER_XLM_REFERENCE,
    totalXlm: round7(totalXlm),
    coopFeeXlm: round7(feeXlm),
    farmerReceivesXlm: round7(totalXlm - feeXlm),
  };
}

export function round7(n) { return Math.round(n * 1e7) / 1e7; }
export function fmtAmount(n) { return Number(n).toFixed(7).replace(/\.?0+$/, '') || '0'; }

// Deterministic order id + memo hash: the on-chain memo commits to the order
// terms without putting personal data on chain.
export function makeOrder(quote, { buyerName = 'Warung Bu Sari', farmerName = 'Fauzi Greenhouse' } = {}) {
  const createdAt = new Date().toISOString();
  const core = { ...quote, buyerName, farmerName, createdAt };
  const hash = createHash('sha256').update(JSON.stringify(core)).digest('hex');
  return { id: `PP-${hash.slice(0, 8).toUpperCase()}`, memoHash: hash, status: 'quoted', ...core, txs: {} };
}

// --- local state (orders + keys live outside git) ---
const DATA_DIR = new URL('../data/', import.meta.url).pathname;
const ORDERS_FILE = `${DATA_DIR}orders.json`;
export function loadOrders() {
  if (!existsSync(ORDERS_FILE)) return [];
  return JSON.parse(readFileSync(ORDERS_FILE, 'utf8'));
}
export function saveOrder(order) {
  mkdirSync(DATA_DIR, { recursive: true });
  const orders = loadOrders().filter((o) => o.id !== order.id);
  orders.push(order);
  writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
  return order;
}

export function loadKeys() {
  const envPath = new URL('../.env', import.meta.url).pathname;
  if (!existsSync(envPath)) return null;
  const env = {};
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.+)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  if (!env.BUYER_SECRET) return null;
  return {
    buyer: StellarSdk.Keypair.fromSecret(env.BUYER_SECRET),
    farmer: StellarSdk.Keypair.fromSecret(env.FARMER_SECRET),
    escrow: StellarSdk.Keypair.fromSecret(env.ESCROW_SECRET),
    coop: StellarSdk.Keypair.fromSecret(env.COOP_SECRET),
  };
}

export async function fundWithFriendbot(publicKey) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`friendbot failed for ${publicKey}: HTTP ${res.status}`);
  return res.json();
}

export async function getBalance(publicKey) {
  const account = await server.loadAccount(publicKey);
  const native = account.balances.find((b) => b.asset_type === 'native');
  return native ? Number(native.balance) : 0;
}

async function submitTx(sourceKeypair, operations, memoHashHex) {
  const account = await server.loadAccount(sourceKeypair.publicKey());
  const builder = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  for (const op of operations) builder.addOperation(op);
  if (memoHashHex) builder.addMemo(StellarSdk.Memo.hash(memoHashHex));
  const tx = builder.setTimeout(120).build();
  tx.sign(sourceKeypair);
  const result = await server.submitTransaction(tx);
  return { hash: result.hash, ledger: result.ledger, successful: result.successful };
}

const pay = (destination, amount) =>
  StellarSdk.Operation.payment({ destination, asset: StellarSdk.Asset.native(), amount: fmtAmount(amount) });

// Buyer deposits the full order amount into the escrow agent account.
// Memo = sha256 of the order terms, so anyone can verify what was agreed.
export async function depositToEscrow(keys, order) {
  const tx = await submitTx(keys.buyer, [pay(keys.escrow.publicKey(), order.totalXlm)], order.memoHash);
  order.status = 'escrowed';
  order.txs.deposit = tx.hash;
  return saveOrder(order);
}

// Farmer confirmed harvest/delivery: escrow releases to farmer minus the
// cooperative fee, both legs in ONE atomic transaction.
export async function releaseEscrow(keys, order) {
  const tx = await submitTx(keys.escrow, [
    pay(keys.farmer.publicKey(), order.farmerReceivesXlm),
    pay(keys.coop.publicKey(), order.coopFeeXlm),
  ], order.memoHash);
  order.status = 'released';
  order.txs.release = tx.hash;
  return saveOrder(order);
}

// Order cancelled before delivery: escrow refunds the buyer in full.
export async function refundEscrow(keys, order) {
  const tx = await submitTx(keys.escrow, [pay(keys.buyer.publicKey(), order.totalXlm)], order.memoHash);
  order.status = 'refunded';
  order.txs.refund = tx.hash;
  return saveOrder(order);
}

export const explorerTx = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const explorerAccount = (pk) => `https://stellar.expert/explorer/testnet/account/${pk}`;
