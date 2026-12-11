// SEED · Solana side: launch, fee sharing, vaults, distribution, withdrawals.
// Every transaction is built here unsigned; the user's wallet (or the studio
// wallet, for withdrawals) signs it in the browser. No private key lives here.
const { Connection, PublicKey, SystemProgram, Transaction, ComputeBudgetProgram } = require('@solana/web3.js');
const BN = require('bn.js');

let S;
const sdk = () => S || (S = require('@pump-fun/pump-sdk'));
const NATIVE_MINT = new PublicKey('So11111111111111111111111111111111111111112');
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const PUMP_FEES = 'pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ';
const PREFUND = 1000000;           // 0.001 SOL so the vault is rent-exempt before the first payout
const RENT_MIN = 890880;           // rent-exempt minimum for a 0-byte system account
const CU_PRICE = 120000;           // micro-lamports per compute unit

const conns = {};
const conn = rpc => conns[rpc] || (conns[rpc] = new Connection(rpc, 'confirmed'));
const pk = s => new PublicKey(s);
const seedOf = mint => String(mint).slice(0, 32);
const b64 = tx => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

async function vaultOf(studio, mint) {
  return PublicKey.createWithSeed(pk(studio), seedOf(mint), SystemProgram.programId);
}
function sharingConfigOf(mint) { return sdk().feeSharingConfigPda(pk(mint)); }

// Two transactions behind one wallet prompt:
//  1. create_v2 (+ the dev buy when there is one)
//  2. prefund the vault, open the coin's fee-sharing config and point 100% of it at the vault
async function buildLaunch({ rpc, wallet, mint, name, symbol, uri, devBuyLamports, studio }) {
  const s = sdk();
  const connection = conn(rpc);
  const online = new s.OnlinePumpSdk(connection);
  const user = pk(wallet), mintPk = pk(mint);
  const vault = await vaultOf(studio, mint);
  const global = await online.fetchGlobal();
  let ixs;
  if (devBuyLamports > 0) {
    const feeConfig = await online.fetchFeeConfig().catch(() => null);
    const solAmount = new BN(String(devBuyLamports));
    const amount = s.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
    ixs = await s.PUMP_SDK.createV2AndBuyInstructions({ global, mint: mintPk, name, symbol, uri, creator: user, user, amount, solAmount, mayhemMode: false });
  } else {
    ixs = [await s.PUMP_SDK.createV2Instruction({ mint: mintPk, name, symbol, uri, creator: user, user, mayhemMode: false })];
  }
  const sweep = await s.PUMP_SDK.sweepCreatorFeeInstruction({ payer: user, mint: mintPk, creator: user, quoteMint: NATIVE_MINT, quoteTokenProgram: TOKEN_PROGRAM_ID }).catch(() => null);
  const open = await s.PUMP_SDK.createFeeSharingConfig({ creator: user, mint: mintPk, pool: null });
  const point = await s.PUMP_SDK.updateFeeSharesV2({
    authority: user, mint: mintPk, currentShareholders: [user],
    newShareholders: [{ address: vault, shareBps: 10000 }],
    quoteMint: NATIVE_MINT, quoteTokenProgram: TOKEN_PROGRAM_ID, bondingCurveComplete: false,
  });
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx1 = new Transaction({ feePayer: user, blockhash, lastValidBlockHeight })
    .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 360000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }), ...ixs);
  const tx2 = new Transaction({ feePayer: user, blockhash, lastValidBlockHeight })
    .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }),
      SystemProgram.transfer({ fromPubkey: user, toPubkey: vault, lamports: PREFUND }), ...(sweep ? [sweep] : []), open, point);
  return { txs: [b64(tx1), b64(tx2)], vault: vault.toBase58(), sharingConfig: sharingConfigOf(mint).toBase58(), lastValidBlockHeight };
}

// Only the fee-sharing half, for a coin whose second transaction never landed.
async function buildWire({ rpc, wallet, mint, studio }) {
  const s = sdk();
  const connection = conn(rpc);
  const user = pk(wallet), mintPk = pk(mint);
  const vault = await vaultOf(studio, mint);
  const sweep = await s.PUMP_SDK.sweepCreatorFeeInstruction({ payer: user, mint: mintPk, creator: user, quoteMint: NATIVE_MINT, quoteTokenProgram: TOKEN_PROGRAM_ID }).catch(() => null);
  const open = await s.PUMP_SDK.createFeeSharingConfig({ creator: user, mint: mintPk, pool: null });
  const point = await s.PUMP_SDK.updateFeeSharesV2({ authority: user, mint: mintPk, currentShareholders: [user], newShareholders: [{ address: vault, shareBps: 10000 }], quoteMint: NATIVE_MINT, quoteTokenProgram: TOKEN_PROGRAM_ID, bondingCurveComplete: false });
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: user, blockhash, lastValidBlockHeight })
    .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }),
      SystemProgram.transfer({ fromPubkey: user, toPubkey: vault, lamports: PREFUND }), ...(sweep ? [sweep] : []), open, point);
  return { tx: b64(tx), vault: vault.toBase58() };
}

// Permissionless: anyone can push a coin's pending creator fees into its vault.
async function buildFeed({ rpc, payer, mint }) {
  const s = sdk();
  const connection = conn(rpc);
  const online = new s.OnlinePumpSdk(connection);
  const r = await online.buildDistributeCreatorFeesInstructions(pk(mint), { payer: pk(payer) });
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: pk(payer), blockhash, lastValidBlockHeight })
    .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE }), ...r.instructions);
  return { tx: b64(tx), graduated: !!r.isGraduated };
}

// Only the studio wallet can sign this: it moves SOL out of one coin's vault.
async function buildWithdraw({ rpc, studio, mint, lamports }) {
  const connection = conn(rpc);
  const vault = await vaultOf(studio, mint);
  const ix = SystemProgram.transfer({ fromPubkey: vault, basePubkey: pk(studio), toPubkey: pk(studio), lamports: Number(lamports), seed: seedOf(mint), programId: SystemProgram.programId });
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: pk(studio), blockhash, lastValidBlockHeight }).add(ix);
  return { tx: b64(tx), vault: vault.toBase58() };
}

// Live state of many coins in one RPC round trip: curve, sharing config, vault, pending fees.
async function inspectMany({ rpc, studio, mints }) {
  const s = sdk();
  const connection = conn(rpc);
  const rows = [];
  for (const m of mints) {
    const mintPk = pk(m), sc = s.feeSharingConfigPda(mintPk);
    rows.push({ m, bc: s.bondingCurvePda(mintPk), sc, cv: s.creatorVaultPda(sc), vault: await vaultOf(studio, m) });
  }
  const keys = rows.flatMap(r => [r.bc, r.sc, r.vault, r.cv]);
  const infos = [];
  for (let i = 0; i < keys.length; i += 100) infos.push(...await connection.getMultipleAccountsInfo(keys.slice(i, i + 100)));
  const out = {};
  rows.forEach((r, i) => {
    const [bc, sc, v, cv] = infos.slice(i * 4, i * 4 + 4);
    let curve = null, share = null;
    try { curve = bc ? s.PUMP_SDK.decodeBondingCurve(bc) : null; } catch (e) {}
    try { share = sc ? s.PUMP_SDK.decodeSharingConfig(sc) : null; } catch (e) {}
    const holders = share ? share.shareholders.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })) : [];
    out[r.m] = {
      exists: !!curve,
      complete: !!(curve && curve.complete),
      creator: curve && curve.creator ? curve.creator.toBase58() : null,
      wired: holders.length === 1 && holders[0].address === r.vault.toBase58() && holders[0].bps === 10000,
      holders,
      admin: share && share.admin ? share.admin.toBase58() : null,
      adminRevoked: !!(share && share.adminRevoked),
      vault: r.vault.toBase58(),
      vaultLamports: v ? v.lamports : 0,
      pendingLamports: cv ? Math.max(0, cv.lamports - RENT_MIN) : 0,
    };
  });
  return out;
}

// What a confirmed transaction did: signer, success, which programs and accounts it touched.
async function txFacts({ rpc, sig }) {
  const t = await conn(rpc).getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (!t) return null;
  const msg = t.transaction.message;
  const keys = (msg.staticAccountKeys || msg.accountKeys || []).map(k => k.toBase58());
  const loaded = t.meta && t.meta.loadedAddresses ? [...(t.meta.loadedAddresses.writable || []), ...(t.meta.loadedAddresses.readonly || [])].map(k => (k.toBase58 ? k.toBase58() : String(k))) : [];
  return { ok: !!t.meta && !t.meta.err, signer: keys[0], keys: keys.concat(loaded), slot: t.slot, time: t.blockTime };
}

async function sendRaw({ rpc, tx }) {
  return conn(rpc).sendRawTransaction(Buffer.from(tx, 'base64'), { skipPreflight: false, maxRetries: 4, preflightCommitment: 'confirmed' });
}

async function sigStatus({ rpc, sig }) {
  const r = await conn(rpc).getSignatureStatuses([sig], { searchTransactionHistory: true });
  const s = r && r.value && r.value[0];
  return s ? { found: true, err: s.err ? JSON.stringify(s.err) : null, status: s.confirmationStatus || null } : { found: false };
}
async function balance({ rpc, address }) { return conn(rpc).getBalance(pk(address), 'confirmed'); }

module.exports = { buildLaunch, buildWire, buildFeed, buildWithdraw, inspectMany, txFacts, sendRaw, sigStatus, balance, vaultOf, PUMP_PROGRAM, PUMP_FEES, PREFUND };
