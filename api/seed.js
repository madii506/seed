// SEED · tokens that keep AI alive.
// One coin per open model. A coin's creator fees flow (pump.fun fee sharing)
// into its own vault; the engine rents Hetzner nodes that seed the model with
// OpenFace's CLI for as long as the vault can pay. Everything is public.
const crypto = require('crypto');
const pump = process.env.SEED_DEV_PUMP ? require(process.env.SEED_DEV_PUMP) : require('./_pump.js');
const hetzner = process.env.SEED_DEV_HZ ? require(process.env.SEED_DEV_HZ) : require('./_hetzner.js');
const GW_IDS = require('./_gw.json');

// ---------------------------------------------------------------- config
const PFX = 'seed/';
const OPENFACE = process.env.OPENFACE_API || 'https://openface.co';
const GATEWAY = process.env.SEED_GATEWAY || 'https://ai-gateway.vercel.sh/v1';
const COINGECKO = process.env.SEED_COINGECKO || 'https://api.coingecko.com/api/v3';
const RPC = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
const STUDIO = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(process.env.SEED_STUDIO || '') ? process.env.SEED_STUDIO : null;
const SECRET = process.env.SEED_SECRET && process.env.SEED_SECRET.length >= 16 ? process.env.SEED_SECRET : null;
const MAX_NODES = Number(process.env.SEED_MAX_NODES) || 20;
const NODE_CAP = 10;                 // 10 full seeders = Immortal on OpenFace
const PREPAY_DAYS = 30;              // a node starts only when its coin can pay 30 days
const LOCATIONS = ['fsn1', 'nbg1', 'hel1', 'ash', 'hil', 'sin'];
const DRAFT_MS = 15 * 60 * 1000;
const RENT_MIN = 890880;
const EXCLUDE = /uncensored|abliterat|nsfw|hentai|porn|lewd/i;
const UA = { 'user-agent': 'seed/1.0 (+https://github.com/madii506/seed)' };

// ---------------------------------------------------------------- helpers
function out(res, code, obj, cache) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', cache || 'no-store');
  res.end(JSON.stringify(obj));
}
async function fj(url, opt = {}, ms = 9000) {
  const r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(ms) });
  const t = await r.text();
  if (!r.ok) { const e = new Error(`${r.status} ${t.slice(0, 200)}`); e.status = r.status; throw e; }
  try { return JSON.parse(t); } catch (e) { return t; }
}
const JUP = process.env.SEED_JUP || 'https://lite-api.jup.ag';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58decode(s) {
  if (typeof s !== 'string' || !s || s.length > 90) return null;
  let n = 0n; for (const ch of s) { const i = B58.indexOf(ch); if (i < 0) return null; n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  const lead = s.length - s.replace(/^1+/, '').length;
  return Buffer.concat([Buffer.alloc(lead), n ? Buffer.from(hex, 'hex') : Buffer.alloc(0)]);
}
function isPubkey(s) { const b = b58decode(s); return !!b && b.length === 32; }
const isSig = s => { const b = b58decode(s); return !!b && b.length === 64; };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
function okUrl(u) { if (!u) return ''; try { const x = new URL(String(u).trim()); return x.protocol === 'https:' ? x.toString().slice(0, 200) : ''; } catch (e) { return ''; } }
function hostOf(req) { return String(process.env.SEED_SITE || req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim(); }
async function body(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 1200000) throw new Error('request too large'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) { return {}; }
}
const memo = {};
async function cached(key, ms, fn) {
  const m = memo[key]; if (m && m.v !== undefined && Date.now() - m.t < ms) return m.v;
  if (m && m.p) return m.p;
  const p = fn().then(v => { memo[key] = { t: Date.now(), v }; return v; }).finally(() => { if (memo[key]) delete memo[key].p; });
  memo[key] = { ...(m || { t: 0 }), p };
  try { return await p; } catch (e) { if (m && m.v !== undefined) return m.v; throw e; }
}
const hits = {};
// a fresh cached answer costs nothing, so it never counts against a rate limit
const fresh = (key, ms) => { const m = memo[key]; return !!(m && m.v !== undefined && Date.now() - m.t < ms); };
function limited(req, key, max, ms) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
  const k = key + ':' + ip, now = Date.now(), h = (hits[k] || []).filter(t => now - t < ms);
  h.push(now); hits[k] = h; return h.length > max;
}
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 40);
const modelKey = id => String(id).replace(/\//g, '__').replace(/[^A-Za-z0-9._#-]/g, '_');

// ---------------------------------------------------------------- storage (Vercel Blob, or a folder in dev)
const DEV_STORE = process.env.SEED_DEV_STORE || '';
const fs = require('fs'), path = require('path');
const blob = () => require('@vercel/blob');
const storeOn = () => !!(DEV_STORE || process.env.BLOB_READ_WRITE_TOKEN);
const blobBase = () => { const id = (process.env.BLOB_STORE_ID || '').replace(/^store_/, '') || String(process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3] || ''; return id ? `https://${id.toLowerCase()}.public.blob.vercel-storage.com/` : null; };
async function put(p, obj, maxAge = 30) {
  if (DEV_STORE) { const f = path.join(DEV_STORE, PFX + p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj)); return; }
  if (!storeOn()) throw new Error('storage is not switched on yet');
  return blob().put(PFX + p, JSON.stringify(obj), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: maxAge });
}
async function putFile(p, buf, type) {
  if (DEV_STORE) { const f = path.join(DEV_STORE, PFX + p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); return '/dev-store/' + PFX + p; }
  if (!storeOn()) throw new Error('storage is not switched on yet');
  const r = await blob().put(PFX + p, buf, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: type, cacheControlMaxAge: 31536000 });
  return r.url;
}
async function read(p, fallback, fresh) {
  if (DEV_STORE) { try { return JSON.parse(fs.readFileSync(path.join(DEV_STORE, PFX + p), 'utf8')); } catch (e) { return fallback; } }
  const b = blobBase(); if (!b || !storeOn()) return fallback;
  const v = fresh ? Date.now() + Math.random().toString(36).slice(2, 6) : Math.floor(Date.now() / 10000);
  try { const r = await fetch(b + PFX + p + '?v=' + v, { signal: AbortSignal.timeout(7000), cache: 'no-store' }); if (!r.ok) return fallback; return await r.json(); } catch (e) { return fallback; }
}
async function del(p) {
  if (DEV_STORE) { try { fs.unlinkSync(path.join(DEV_STORE, PFX + p)); } catch (e) {} return; }
  if (!storeOn()) return; const b = blobBase(); if (b) await blob().del(b + PFX + p).catch(() => {});
}
const getIndex = fresh => fresh ? read('index.json', { coins: [], updated: 0 }, true) : cached('index', 8000, () => read('index.json', { coins: [], updated: 0 }));
async function addEvent(kind, text, extra) {
  const ev = await read('events.json', { items: [] }, true);
  ev.items.unshift({ t: Date.now(), kind, text: clean(text, 220), ...(extra || {}) });
  ev.items = ev.items.slice(0, 150);
  await put('events.json', ev, 10);
}

// ---------------------------------------------------------------- OpenFace (the archive SEED builds on)
function normRepo(it) {
  const m = it.manifest || {}, s = it.slice_health || {};
  return {
    id: m.repo_id, type: m.repo_type || 'model', subset: m.subset || null,
    license: m.license || 'unknown', tier: m.tier == null ? null : m.tier, size: Number(m.total_size_bytes) || 0,
    seeders: Number(it.seeder_count) || 0, health: it.health || 'endangered',
    full: Number(s.full_seeders) || 0, partial: Number(s.partial_seeders) || 0, coverage: Number(s.coverage_pct) || 0,
    files: Number(it.file_count) || 0, verifiedOrg: !!it.verified_org, security: (m.security && m.security.status) || '',
    revision: m.revision || '', infohash: m.infohash_v2 || m.infohash_v1 || '', updated: it.updated_at || null,
    tags: (m.tags || []).filter(t => !/^(language|region|arxiv|base_model|dataset|doi|license):/.test(t)).slice(0, 6),
  };
}
const ofStats = () => cached('ofstats', 60000, () => fj(OPENFACE + '/api/v1/stats'));
const ofRepos = () => cached('ofrepos', 120000, async () => {
  const items = []; let page = 1, pages = 1;
  do {
    const r = await fj(`${OPENFACE}/api/v1/repos?sort=endangered&page=${page}&limit=200&slim=1`, {}, 12000);
    items.push(...(r.items || [])); pages = Number(r.total_pages) || 1; page++;
  } while (page <= Math.min(pages, 4));
  return items.map(normRepo).filter(m => m.type === 'model' && m.id && !EXCLUDE.test(m.id) && !m.subset);
});
const ofRepo = id => cached('ofrepo:' + id, 60000, () => fj(`${OPENFACE}/api/v1/repos/model/${id.split('/').map(encodeURIComponent).join('/')}`));

// ---------------------------------------------------------------- chat (a hosted copy of the same open model, via Vercel AI Gateway)
const GWS = GW_IDS.map(id => ({ id, k: id.split('/')[1] }));
// the AI Gateway's free tier refuses these ("Free tier users do not have access to this model"; checked Dec 11 2026).
// their models show no chat until the team has gateway credit: then set SEED_GATEWAY_CREDIT=1 and they come back.
const GW_CREDIT_ONLY = new Set(['moonshotai/kimi-k3.1-pro', 'zai/glm-5.2', 'zai/glm-5.3', 'zai/glm-5.3-flash', 'deepseek/deepseek-v4-pro',
  'deepseek/deepseek-v4.1-flash', 'deepseek/deepseek-v4.1-flash-1017', 'google/gemma-4-31b-it', 'alibaba/qwen3.8-27b']);
const gwOpen = id => !!id && (!!process.env.SEED_GATEWAY_CREDIT || !GW_CREDIT_ONLY.has(id));
const gwErr = t => /free tier/i.test(String(t)) ? 'this model needs paid gateway credit, so it can\'t talk here yet' : 'the model did not answer: ' + clean(t, 120);
function norm(s) {
  let n = String(s || '').toLowerCase().replace(/^nvidia-/, '');
  for (let i = 0; i < 3; i++) n = n.replace(/[-_.](bf16|fp8|fp16|int4|int8|awq|gptq|gguf|mlx|hf|instruct|it|chat|base)$/, '');
  return n;
}
function mapModel(repoId) {
  const raw = String(repoId || '').split('/').pop().toLowerCase(), n = norm(raw);
  if (!n) return null;
  let m = GWS.find(g => g.k === raw) || GWS.find(g => g.k === n) || GWS.find(g => norm(g.k) === n);
  if (!m) m = GWS.filter(g => !/guard|safeguard/.test(g.k) && (g.k.startsWith(n + '-') || n.startsWith(g.k + '-'))).sort((a, b) => a.k.length - b.k.length)[0];
  return m && gwOpen(m.id) ? m.id : null;
}
async function chat(req, res, b) {
  if (limited(req, 'chat', 10, 60000) || limited(req, 'chath', 80, 3600000)) return out(res, 429, { error: 'slow down: 10 messages a minute' });
  const id = clean(b.model, 120);
  const gw = mapModel(id);
  if (!gw) return out(res, 404, { error: 'no hosted copy of this model to talk to yet' });
  const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
  if (!token) return out(res, 503, { error: 'chat switches on when the site runs on Vercel' });
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-8)
    .filter(m => m && (m.role === 'user' || m.role === 'assistant')).map(m => ({ role: m.role, content: clean(m.content, 800) })).filter(m => m.content);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return out(res, 400, { error: 'say something' });
  const coin = clean(b.coin, 12);
  const system = `You are ${id}, an open-weight AI model. On SEED, a memecoin${coin ? ' ($' + coin + ')' : ''} can keep you online: its trading fees pay servers that seed your weights over BitTorrent. Answer in plain text, no markdown, at most 110 words. You may be playful about being kept alive by a memecoin, but never give financial advice and never invent numbers about yourself.`;
  if (b.stream) return chatStream(res, token, gw, system, msgs);
  try {
    const r = await fj(GATEWAY + '/chat/completions', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ model: gw, messages: [{ role: 'system', content: system }, ...msgs], max_tokens: 1000, temperature: 0.7 }),
    }, 45000);
    const reply = clean(r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content, 2400)
      .replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    return out(res, 200, { reply: reply || '…', model: gw });
  } catch (e) {
    return out(res, 502, { error: gwErr(e.message), model: gw });
  }
}

// stream the answer as plain text while the gateway writes it; <think> blocks never reach the reader
async function chatStream(res, token, gw, system, msgs) {
  let r;
  try {
    r = await fetch(GATEWAY + '/chat/completions', {
      method: 'POST', headers: { ...UA, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ model: gw, messages: [{ role: 'system', content: system }, ...msgs], max_tokens: 1000, temperature: 0.7, stream: true }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (e) { return out(res, 502, { error: gwErr(e.message), model: gw }); }
  if (!r.ok || !r.body) { const t = await r.text().catch(() => ''); return out(res, 502, { error: gwErr(r.status + ' ' + t), model: gw }); }
  res.statusCode = 200;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-seed-model', gw);
  const dec = new TextDecoder();
  let buf = '', full = '', sent = 0;
  const flush = () => {
    const vis = full.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/^\s+/, '');
    if (vis.length > sent) { res.write(vis.slice(sent)); sent = vis.length; }
  };
  try {
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try { const j = JSON.parse(data); const d = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (d) { full += d; if (full.length > 2400) break; flush(); } } catch (e) {}
      }
    }
  } catch (e) { if (!sent) res.write('…'); }
  if (!sent) res.write('…');
  res.end();
}

// ---------------------------------------------------------------- a wallet's SOL and a coin's market, for the reader's own checks
async function balanceOf(address) {
  const j = await fj(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address, { commitment: 'confirmed' }] }) }, 8000);
  if (!j || !j.result) throw new Error('no balance');
  return { address, sol: j.result.value / 1e9, slot: j.result.context && j.result.context.slot, at: Date.now() };
}
async function market(mint) {
  const j = await fj(`${JUP}/tokens/v2/search?query=${mint}`, {}, 8000);
  const t = Array.isArray(j) ? j.find(x => x.id === mint) : null;
  if (!t) return { mint, listed: false, src: 'jupiter', at: Date.now() };
  const s = t.stats24h || {};
  return { mint, listed: true, src: 'jupiter', at: Date.now(), usdPrice: t.usdPrice ?? null, mcap: t.mcap ?? null, fdv: t.fdv ?? null, liquidity: t.liquidity ?? null, holders: t.holderCount ?? null,
    change24h: s.priceChange ?? null, volume24h: (Number(s.buyVolume) || 0) + (Number(s.sellVolume) || 0) || null, graduated: !!t.graduatedPool, launchpad: t.launchpad || null };
}

// ---------------------------------------------------------------- prices
const SOL = 'So11111111111111111111111111111111111111112';
const price = () => cached('price', 300000, async () => {
  try {
    const j = await fj(`${COINGECKO}/simple/price?ids=solana&vs_currencies=usd,eur`);
    if (j && j.solana && j.solana.eur) return { usd: Number(j.solana.usd), eur: Number(j.solana.eur), at: Date.now(), src: 'coingecko' };
  } catch (e) {}
  const j = await fj(`https://lite-api.jup.ag/price/v3?ids=${SOL}`);
  const usd = Number(j[SOL] && j[SOL].usdPrice);
  const fx = await fj('https://api.frankfurter.app/latest?from=USD&to=EUR');
  return { usd, eur: usd * Number(fx.rates.EUR), at: Date.now(), src: 'jupiter+ecb' };
});

// ---------------------------------------------------------------- public shapes
function publicCoin(c, full) {
  const p = {
    mint: c.mint, name: c.name, symbol: c.symbol, logo: '/api/img/' + c.mint,
    model: c.model, created: c.created, status: c.status, wired: !!c.wired,
    vault: c.vault, creator: c.creator,
    health: c.modelHealth || null,
    nodes: (c.nodes || []).filter(n => !n.stopped).length,
    ledger: c.ledger ? { earnedEur: round(c.ledger.earnedEur), spentEur: round(c.ledger.spentEur), balanceEur: round((c.ledger.earnedEur || 0) - (c.ledger.spentEur || 0)), withdrawnSol: (c.ledger.withdrawnLamports || 0) / 1e9 } : null,
    chat: mapModel(c.model && c.model.id),
  };
  if (full) {
    Object.assign(p, {
      description: c.description || '', twitter: c.twitter || '', website: c.website || '',
      sharingConfig: c.sharingConfig, holders: c.holders || [], sigs: c.sigs || [],
      nodeList: (c.nodes || []).map(n => ({ name: n.name, location: n.location, type: n.type, started: n.started, stopped: n.stopped || null, monthlyEur: round(n.monthlyEur), volGb: n.volGb, lastBeat: n.lastBeat || null, usedBytes: n.used || 0, up: n.up == null ? null : !!n.up, reason: n.reason || null })),
      history: (c.health || []).slice(-240),
      plan: c.plan || null,
    });
  }
  return p;
}
const round = x => Math.round((Number(x) || 0) * 100) / 100;
function summary(c) {
  return { mint: c.mint, name: c.name, symbol: c.symbol, model: c.model, created: c.created, status: c.status, wired: !!c.wired,
    health: c.modelHealth ? { health: c.modelHealth.health, seeders: c.modelHealth.seeders, full: c.modelHealth.full } : null,
    nodes: (c.nodes || []).filter(n => !n.stopped).length,
    balanceEur: c.ledger ? round((c.ledger.earnedEur || 0) - (c.ledger.spentEur || 0)) : 0, earnedEur: c.ledger ? round(c.ledger.earnedEur) : 0 };
}
async function saveCoin(c) {
  await put('coins/' + c.mint + '.json', c, 10);
  const idx = await getIndex(true);
  const i = idx.coins.findIndex(x => x.mint === c.mint);
  if (i >= 0) idx.coins[i] = summary(c); else idx.coins.unshift(summary(c));
  idx.updated = Date.now();
  await put('index.json', idx, 10);
  memo.index = { t: Date.now(), v: idx };
}

// ---------------------------------------------------------------- launch
async function adoption(id) {
  const lock = await read('models/' + modelKey(id) + '.json', null, true);
  if (!lock) return null;
  if (lock.draft && Date.now() - lock.at > DRAFT_MS) return null;
  return lock;
}
async function prepare(req, res, host) {
  if (limited(req, 'prep', 6, 600000)) return out(res, 429, { error: 'too many launches from here, try again in a few minutes' });
  if (!STUDIO) return out(res, 503, { error: 'launches open once SEED_STUDIO is set' });
  if (!storeOn()) return out(res, 503, { error: 'launches open once storage is switched on' });
  const b = await body(req);
  const wallet = clean(b.wallet, 64), mint = clean(b.mint, 64);
  if (!isPubkey(wallet) || !isPubkey(mint)) return out(res, 400, { error: 'bad wallet or mint' });
  const name = clean(b.name, 32), symbol = clean(b.symbol, 10).replace(/[^A-Za-z0-9$._-]/g, '');
  if (!name || !symbol) return out(res, 400, { error: 'name and ticker are required' });
  const description = clean(b.description, 480), twitter = okUrl(b.twitter), website = okUrl(b.website);
  const devBuy = Math.max(0, Math.min(5, Number(b.devBuy) || 0));
  const repos = await ofRepos().catch(() => null);
  if (!repos) return out(res, 502, { error: 'OpenFace did not answer, try again' });
  const model = repos.find(r => r.id === clean(b.model, 140));
  if (!model) return out(res, 400, { error: 'pick a model from the archive' });
  const taken = await adoption(model.id);
  if (taken && taken.mint !== mint) return out(res, 409, { error: taken.draft ? 'someone is launching this model right now' : 'this model already has its coin', mint: taken.draft ? null : taken.mint });
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.logo || ''));
  if (!m) return out(res, 400, { error: 'logo missing' });
  const img = Buffer.from(m[2], 'base64');
  if (img.length > 700000) return out(res, 400, { error: 'logo too large' });
  const logoUrl = await putFile('logos/' + mint + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]), img, 'image/' + m[1]);
  const uri = `https://${host}/api/meta/${mint}`;
  let built;
  try {
    built = await pump.buildLaunch({ rpc: RPC, wallet, mint, name, symbol, uri, devBuyLamports: Math.round(devBuy * 1e9), studio: STUDIO });
  } catch (e) {
    return out(res, 502, { error: 'could not build the launch: ' + clean(e.message, 160) });
  }
  const draft = { wallet, mint, model: { id: model.id, size: model.size, license: model.license }, name, symbol, description, twitter, website, logo: logoUrl, devBuy, at: Date.now(), vault: built.vault, sharingConfig: built.sharingConfig };
  await put('drafts/' + mint + '.json', draft, 10);
  await put('models/' + modelKey(model.id) + '.json', { mint, at: Date.now(), draft: true, wallet }, 5);
  return out(res, 200, { txs: built.txs, vault: built.vault, sharingConfig: built.sharingConfig, uri });
}
async function submit(req, res) {
  const b = await body(req);
  const mint = clean(b.mint, 64), sigs = (Array.isArray(b.sigs) ? b.sigs : []).map(s => clean(s, 100)).filter(isSig).slice(0, 2);
  if (!isPubkey(mint) || !sigs.length) return out(res, 400, { error: 'bad mint or signature' });
  const existing = await read('coins/' + mint + '.json', null, true);
  if (existing) return out(res, 200, { ok: true, coin: publicCoin(existing) });
  const draft = await read('drafts/' + mint + '.json', null, true);
  if (!draft) return out(res, 404, { error: 'no launch was prepared for this mint' });
  let facts = null;
  for (let i = 0; i < 12 && !facts; i++) { facts = await pump.txFacts({ rpc: RPC, sig: sigs[0] }).catch(() => null); if (!facts) await new Promise(r => setTimeout(r, 1500)); }
  if (!facts) return out(res, 202, { pending: true, error: 'not confirmed yet' });
  if (!facts.ok) return out(res, 400, { error: 'the launch transaction failed on chain' });
  if (facts.signer !== draft.wallet || !facts.keys.includes(mint) || !facts.keys.includes(pump.PUMP_PROGRAM)) return out(res, 400, { error: 'that transaction is not this launch' });
  const state = (await pump.inspectMany({ rpc: RPC, studio: STUDIO, mints: [mint] }).catch(() => ({})))[mint] || {};
  const lock = await read('models/' + modelKey(draft.model.id) + '.json', null, true);
  if (lock && !lock.draft && lock.mint !== mint) return out(res, 409, { error: 'this model was adopted by another coin first' });
  const c = {
    mint, name: draft.name, symbol: draft.symbol, description: draft.description, twitter: draft.twitter, website: draft.website, logo: draft.logo,
    model: draft.model, creator: draft.wallet, vault: draft.vault, sharingConfig: draft.sharingConfig,
    created: (facts.time ? facts.time * 1000 : Date.now()), sigs, status: state.wired ? 'live' : 'unwired', wired: !!state.wired, holders: state.holders || [],
    ledger: { seenLamports: 0, earnedEur: 0, spentEur: 0, withdrawnLamports: 0, withdrawnEur: 0 }, nodes: [], health: [],
  };
  await put('models/' + modelKey(draft.model.id) + '.json', { mint, at: Date.now(), draft: false }, 60);
  await saveCoin(c);
  await addEvent('adopt', `$${c.symbol} adopted ${c.model.id}`, { mint, model: c.model.id });
  return out(res, 200, { ok: true, coin: publicCoin(c) });
}

// ---------------------------------------------------------------- engine
const nodeName = (mint, n) => ('seed-' + mint.slice(0, 8) + '-' + n).toLowerCase().replace(/[^a-z0-9-]/g, 'x');
function volGbFor(size) { return Math.ceil(size / 1e9 * 1.08 + 8); }
function costFor(cat, loc, size) {
  const l = cat && cat.locations && cat.locations[loc];
  if (!l || !cat.volumeGbMonth) return null;
  const volGb = volGbFor(size);
  return { type: l.type, volGb, monthly: l.monthly + volGb * cat.volumeGbMonth };
}
function engineReason() {
  if (!storeOn()) return 'storage is not switched on';
  if (!STUDIO) return 'SEED_STUDIO is not set';
  if (!hetzner.on()) return 'no Hetzner key yet (HCLOUD_TOKEN)';
  if (!SECRET) return 'SEED_SECRET is not set';
  return null;
}
async function takeLock(ms) {
  const cur = await read('lock.json', null, true);
  if (cur && cur.until > Date.now()) return null;
  const id = crypto.randomBytes(6).toString('hex');
  await put('lock.json', { id, until: Date.now() + ms }, 5);
  const back = await read('lock.json', null, true);
  return back && back.id === id ? id : null;
}
async function tick(host, deadline) {
  const t0 = Date.now();
  if (!storeOn()) return { skipped: 'storage off' };
  const me = await takeLock(240000);
  if (!me) return { skipped: 'another tick is running' };
  const notes = [];
  try {
    const idx = await getIndex(true);
    const eng = await read('engine.json', {}, true);
    const pr = await price().catch(() => eng.price || null);
    const repos = await ofRepos().catch(() => []);
    const byId = Object.fromEntries(repos.map(r => [r.id, r]));
    let cat = eng.catalog && Date.now() - eng.catalog.at < 6 * 3600000 ? eng.catalog : null;
    const reason = engineReason();
    if (hetzner.on() && !cat) { try { cat = await hetzner.catalog(); } catch (e) { notes.push('hetzner pricing: ' + e.message); } }
    const mints = idx.coins.map(c => c.mint);
    const live = mints.length && STUDIO ? await pump.inspectMany({ rpc: RPC, studio: STUDIO, mints }).catch(e => { notes.push('rpc: ' + e.message); return {}; }) : {};
    let running = 0;
    const coins = [];
    for (const m of mints) { const c = await read('coins/' + m + '.json', null, true); if (c) coins.push(c); }
    coins.forEach(c => { running += (c.nodes || []).filter(n => !n.stopped).length; });
    for (const c of coins) {
      if (Date.now() > deadline) { notes.push('out of time, the rest waits for the next tick'); break; }
      const st = live[c.mint];
      const now = Date.now();
      c.ledger = c.ledger || { seenLamports: 0, earnedEur: 0, spentEur: 0, withdrawnLamports: 0, withdrawnEur: 0 };
      if (st) {
        if (c.wired && !st.wired) await addEvent('unwired', `$${c.symbol}'s fees no longer point at its vault: seeding stops`, { mint: c.mint });
        c.wired = st.wired; c.holders = st.holders; c.status = st.wired ? 'live' : 'unwired';
        const total = st.vaultLamports + st.pendingLamports + (c.ledger.withdrawnLamports || 0) - (c.ledger.prefundLamports || 0);
        if (!c.ledger.prefundLamports) c.ledger.prefundLamports = Math.min(st.vaultLamports, pump.PREFUND || 1000000);
        const delta = total - (c.ledger.seenLamports || 0);
        if (delta > 0 && pr && pr.eur) {
          c.ledger.earnedEur += delta / 1e9 * pr.eur;
          c.ledger.seenLamports = total;
          if (delta >= 5e6) await addEvent('fee', `$${c.symbol} earned ${(delta / 1e9).toFixed(3)} SOL for ${c.model.id}`, { mint: c.mint });
        }
        c.chain = { vaultLamports: st.vaultLamports, pendingLamports: st.pendingLamports, at: now };
      }
      for (const n of c.nodes || []) {
        if (n.stopped) continue;
        const hours = (now - (n.accruedAt || n.started)) / 3600000;
        c.ledger.spentEur += hours * (n.monthlyEur / 730);
        n.accruedAt = now;
      }
      const r = byId[c.model.id];
      if (r) {
        const prev = c.modelHealth;
        c.modelHealth = { health: r.health, seeders: r.seeders, full: r.full, partial: r.partial, coverage: r.coverage, at: now };
        const last = (c.health || [])[c.health.length - 1];
        if (!last || now - last[0] > 55 * 60000) { (c.health = c.health || []).push([now, r.seeders, r.full, r.partial]); c.health = c.health.slice(-500); }
        if (prev && prev.health !== r.health) await addEvent('health', `${c.model.id} is now ${r.health} (${r.full} full seeders)`, { mint: c.mint, model: c.model.id });
      }
      const balance = (c.ledger.earnedEur || 0) - (c.ledger.spentEur || 0);
      const alive = (c.nodes || []).filter(n => !n.stopped);
      // spread a coin's nodes over every location with a price, then double up: up to 10 nodes over 6 places
      const per = {}; alive.forEach(n => { per[n.location] = (per[n.location] || 0) + 1; });
      const loc = LOCATIONS.filter(l => cat && cat.locations && cat.locations[l])
        .sort((x, y) => (per[x] || 0) - (per[y] || 0) || LOCATIONS.indexOf(x) - LOCATIONS.indexOf(y))[0] || null;
      const cost = loc ? costFor(cat, loc, c.model.size) : null;
      const want = c.wired && cost ? Math.max(0, Math.min(NODE_CAP, Math.floor(balance / (cost.monthly * PREPAY_DAYS / 30)))) : 0;
      c.plan = { want, monthlyEur: cost ? round(cost.monthly) : null, location: loc, volGb: cost ? cost.volGb : volGbFor(c.model.size), engine: reason ? 'off' : 'on', reason };
      if (!reason) {
        if (balance <= 0 && alive.length) {
          const n = alive[alive.length - 1];
          try { await hetzner.deleteServer(n.serverId); n.stopped = now; n.reason = 'vault ran dry'; running--; await addEvent('stop', `${n.name} stopped: $${c.symbol}'s vault ran dry`, { mint: c.mint }); }
          catch (e) { notes.push('stop ' + n.name + ': ' + e.message); }
        } else if (want > alive.length && running < MAX_NODES && cost && host) {
          const name = nodeName(c.mint, (c.nodes || []).length + 1);
          try {
            const made = await hetzner.createNode({ name, location: loc, type: cost.type, sizeGb: cost.volGb, labels: { app: 'seed', coin: c.mint.slice(0, 44) }, repo: c.model.id, site: host, key: hmac('beat/' + name) });
            (c.nodes = c.nodes || []).push({ name, serverId: made.serverId, volumeId: made.volumeId, location: loc, type: cost.type, volGb: cost.volGb, monthlyEur: cost.monthly, started: now, accruedAt: now, ip: made.ip });
            running++;
            await addEvent('start', `${name} started in ${loc}: seeding ${c.model.id} for $${c.symbol}`, { mint: c.mint, model: c.model.id });
          } catch (e) { notes.push('start ' + name + ': ' + e.message); }
        }
        for (const n of c.nodes || []) {
          if (n.stopped && !n.volumeGone && now - n.stopped > 60000) { if (await hetzner.deleteVolume(n.volumeId)) n.volumeGone = now; }
        }
      }
      await put('coins/' + c.mint + '.json', c, 10);
      const i = idx.coins.findIndex(x => x.mint === c.mint); if (i >= 0) idx.coins[i] = summary(c);
    }
    idx.updated = Date.now();
    await put('index.json', idx, 10);
    const nodesNow = coins.reduce((s, c) => s + (c.nodes || []).filter(n => !n.stopped).length, 0);
    const eng2 = { lastTick: Date.now(), took: Date.now() - t0, price: pr, catalog: cat, reason, notes: notes.slice(0, 12), totals: {
      coins: coins.length, wired: coins.filter(c => c.wired).length, nodes: nodesNow,
      earnedEur: round(coins.reduce((s, c) => s + (c.ledger ? c.ledger.earnedEur : 0), 0)),
      spentEur: round(coins.reduce((s, c) => s + (c.ledger ? c.ledger.spentEur : 0), 0)),
    } };
    await put('engine.json', eng2, 10);
    memo.index = { t: Date.now(), v: idx };
    return { ok: true, took: eng2.took, totals: eng2.totals, reason, notes };
  } finally {
    const cur = await read('lock.json', null, true);
    if (cur && cur.id === me) await put('lock.json', { id: null, until: 0 }, 5);
  }
}
async function beat(req, res) {
  if (!SECRET) return out(res, 503, { error: 'off' });
  const b = await body(req);
  const name = clean(b.node, 40);
  if (!/^seed-[a-z0-9x]{8}-\d+$/.test(name) || clean(b.key, 64) !== hmac('beat/' + name)) return out(res, 403, { error: 'bad node key' });
  const prefix = name.split('-')[1];
  const idx = await getIndex(true);
  const entry = idx.coins.find(c => c.mint.slice(0, 8).toLowerCase().replace(/[^a-z0-9-]/g, 'x') === prefix);
  if (!entry) return out(res, 404, { error: 'unknown node' });
  const c = await read('coins/' + entry.mint + '.json', null, true);
  const n = c && (c.nodes || []).find(x => x.name === name);
  if (!n) return out(res, 404, { error: 'unknown node' });
  const first = !n.lastBeat;
  n.lastBeat = Date.now(); n.used = Math.max(0, Number(b.used) || 0); n.up = Number(b.up) ? 1 : 0;
  await put('coins/' + c.mint + '.json', c, 10);
  if (first) await addEvent('beat', `${name} checked in: pulling ${c.model.id}`, { mint: c.mint });
  return out(res, 200, { ok: true });
}

// ---------------------------------------------------------------- operator: pay the node bill out of the vaults it ran for
async function withdrawBuild(req, res) {
  const b = await body(req);
  const wallet = clean(b.wallet, 64), mint = clean(b.mint, 64);
  if (!STUDIO || wallet !== STUDIO) return out(res, 403, { error: 'only the studio wallet can withdraw' });
  const c = await read('coins/' + mint + '.json', null, true);
  if (!c) return out(res, 404, { error: 'unknown coin' });
  const pr = await price();
  const owedEur = (c.ledger.spentEur || 0) - (c.ledger.withdrawnEur || 0);
  const st = (await pump.inspectMany({ rpc: RPC, studio: STUDIO, mints: [mint] }))[mint];
  const can = Math.max(0, (st ? st.vaultLamports : 0) - RENT_MIN);
  const lamports = Math.min(can, Math.floor(owedEur / pr.eur * 1e9));
  if (lamports <= 5000) return out(res, 400, { error: 'nothing owed yet', owedEur: round(owedEur) });
  const r = await pump.buildWithdraw({ rpc: RPC, studio: STUDIO, mint, lamports });
  return out(res, 200, { tx: r.tx, lamports, owedEur: round(owedEur) });
}
async function withdrawDone(req, res) {
  const b = await body(req);
  const mint = clean(b.mint, 64), sig = clean(b.sig, 100), lamports = Math.max(0, Math.floor(Number(b.lamports) || 0));
  if (!isSig(sig)) return out(res, 400, { error: 'bad signature' });
  const c = await read('coins/' + mint + '.json', null, true);
  if (!c) return out(res, 404, { error: 'unknown coin' });
  if ((c.withdrawals || []).some(w => w.sig === sig)) return out(res, 200, { ok: true });
  const f = await pump.txFacts({ rpc: RPC, sig });
  if (!f || !f.ok || f.signer !== STUDIO || !f.keys.includes(c.vault)) return out(res, 400, { error: 'not a withdrawal from this vault' });
  const pr = await price();
  (c.withdrawals = c.withdrawals || []).push({ sig, lamports, at: Date.now() });
  c.ledger.withdrawnLamports = (c.ledger.withdrawnLamports || 0) + lamports;
  c.ledger.withdrawnEur = (c.ledger.withdrawnEur || 0) + lamports / 1e9 * pr.eur;
  c.ledger.seenLamports = (c.ledger.seenLamports || 0);
  await saveCoin(c);
  await addEvent('withdraw', `studio took ${(lamports / 1e9).toFixed(4)} SOL from $${c.symbol}'s vault to pay its nodes`, { mint });
  return out(res, 200, { ok: true });
}

// ---------------------------------------------------------------- health: is every upstream answering right now?
async function upstreams() {
  const t = async (name, what, fn) => {
    const t0 = Date.now();
    try { const note = await fn(); return { name, what, ok: true, ms: Date.now() - t0, note: String(note || '') }; }
    catch (e) { return { name, what, ok: false, ms: Date.now() - t0, note: clean(e.message, 140) }; }
  };
  const checks = await Promise.all([
    t('openface.co', 'the archive: models, seeders, health', async () => { const j = await fj(OPENFACE + '/api/v1/stats', {}, 8000); if (!j || !j.total_repos) throw new Error('no data'); return j.total_repos + ' repos'; }),
    t('solana rpc', 'vaults, fee splits, transactions', async () => { const j = await fj(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot' }) }, 8000); if (!j || j.result == null) throw new Error('no slot'); return 'slot ' + j.result; }),
    t('sol price', 'euros for fees and costs', async () => { const pr = await price(); if (!pr || !pr.eur) throw new Error('no price'); return '€' + pr.eur.toFixed(2) + ' from ' + pr.src; }),
    t('hetzner cloud', 'the servers', async () => { if (!hetzner.on()) throw new Error('no server key set yet'); const sv = await hetzner.listServers(); return sv.length + ' seed server' + (sv.length === 1 ? '' : 's'); }),
    t('storage', 'coins, nodes, the log', async () => { if (!storeOn()) throw new Error('not connected yet'); await read('index.json', {}, true); return 'read ok'; }),
  ]);
  return { at: Date.now(), checks };
}

// ---------------------------------------------------------------- reads
async function stats(req) {
  const [of, idx, eng] = await Promise.all([ofStats().catch(() => null), getIndex(), cached('engine', 8000, () => read('engine.json', {}))]);
  return {
    openface: of ? { repos: of.total_repos, models: of.total_models, endangered: of.endangered_count, vulnerable: of.vulnerable_count, immortal: of.immortal_count,
      seedNodes: of.active_seed_nodes, seeders: of.active_swarm_seeders, leechers: of.active_swarm_leechers, bytes: of.total_bytes, verifiedBytes: of.verified_bytes, queued: of.queued_jobs } : null,
    seed: { coins: idx.coins.length, wired: idx.coins.filter(c => c.wired).length, nodes: idx.coins.reduce((s, c) => s + (c.nodes || 0), 0),
      earnedEur: round(idx.coins.reduce((s, c) => s + (c.earnedEur || 0), 0)) },
    engine: { on: !engineReason(), reason: engineReason(), lastTick: eng.lastTick || null, price: eng.price || null },
    switches: { store: storeOn(), studio: !!STUDIO, hetzner: hetzner.on(), secret: !!SECRET, chat: !!(process.env.VERCEL || process.env.AI_GATEWAY_API_KEY || process.env.SEED_GATEWAY) },
    studio: STUDIO,
  };
}
async function models() {
  const [repos, idx] = await Promise.all([ofRepos(), getIndex()]);
  const byModel = {}; idx.coins.forEach(c => { if (c.model) byModel[c.model.id] = c; });
  return repos.map(r => {
    const c = byModel[r.id];
    return { ...r, coin: c ? { mint: c.mint, symbol: c.symbol, nodes: c.nodes || 0 } : null, chat: !!mapModel(r.id) };
  });
}
async function model(id) {
  const [full, idx] = await Promise.all([ofRepo(id), getIndex()]);
  const r = normRepo(full && full.manifest ? full : { manifest: full });
  const mf = (full && full.manifest) || {};
  const c = idx.coins.find(x => x.model && x.model.id === r.id);
  return { ...r, magnet: mf.magnet_uri || '', webseeds: (mf.webseeds || []).slice(0, 3), trackers: (mf.trackers || []).slice(0, 5),
    witnesses: (mf.attestations || []).length, securityNotes: (mf.security && mf.security.notes) || '', upstream: mf.upstream_url || '',
    slices: full && full.slice_health ? { total: full.slice_health.total_slices, covered: full.slice_health.covered_slices, size: full.slice_health.slice_size_bytes } : null,
    coin: c ? { mint: c.mint, symbol: c.symbol, name: c.name } : null, chat: mapModel(r.id), pull: `openface pull ${r.id} --seed --catalog https://openface.co` };
}
async function coin(mint) {
  const c = await read('coins/' + mint + '.json', null);
  if (!c) return null;
  const p = publicCoin(c, true);
  if (STUDIO) {
    const live = await cached('live:' + mint, 20000, () => pump.inspectMany({ rpc: RPC, studio: STUDIO, mints: [mint] })).catch(() => null);
    if (live && live[mint]) p.chain = { vaultSol: live[mint].vaultLamports / 1e9, pendingSol: live[mint].pendingLamports / 1e9, wired: live[mint].wired, complete: live[mint].complete, holders: live[mint].holders, admin: live[mint].admin, adminRevoked: !!live[mint].adminRevoked, at: Date.now() };
  }
  return p;
}
function meta(c, host) {
  const site = 'https://' + host;
  return {
    name: c.name, symbol: c.symbol,
    description: (c.description ? c.description + '\n\n' : '') + `This coin keeps ${c.model.id} alive: its creator fees pay servers that seed the model's weights. ${site}/coin/${c.mint}`,
    image: `${site}/api/img/${c.mint}`, showName: true, createdOn: site,
    twitter: c.twitter || undefined, website: c.website || `${site}/coin/${c.mint}`,
  };
}

// ---------------------------------------------------------------- router
module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const a = u.searchParams.get('a') || '';
  const host = hostOf(req);
  try {
    if (a === 'stats') return out(res, 200, await stats(req), 'public, s-maxage=20, stale-while-revalidate=60');
    if (a === 'models') return out(res, 200, { items: await models(), at: Date.now() }, 'public, s-maxage=60, stale-while-revalidate=300');
    if (a === 'model') { const id = clean(u.searchParams.get('id'), 140); if (!/^[\w.-]+\/[\w.-]+$/.test(id)) return out(res, 400, { error: 'bad id' }); return out(res, 200, await model(id), 'public, s-maxage=60'); }
    if (a === 'coins') { const idx = await getIndex(); return out(res, 200, { coins: idx.coins, updated: idx.updated }, 'public, s-maxage=10'); }
    if (a === 'coin') { const m = clean(u.searchParams.get('mint'), 64); if (!isPubkey(m)) return out(res, 400, { error: 'bad mint' }); const c = await coin(m); return c ? out(res, 200, c, 'public, s-maxage=10') : out(res, 404, { error: 'no such coin' }); }
    if (a === 'engine') {
      const eng = await read('engine.json', {});
      const idx = await getIndex();
      return out(res, 200, { on: !engineReason(), reason: engineReason(), lastTick: eng.lastTick || null, took: eng.took || null, price: eng.price || null,
        catalog: eng.catalog ? { currency: eng.catalog.currency, volumeGbMonth: eng.catalog.volumeGbMonth, locations: eng.catalog.locations, at: eng.catalog.at || null } : null,
        totals: eng.totals || null, notes: eng.notes || [], maxNodes: MAX_NODES, nodeCap: NODE_CAP, prepayDays: PREPAY_DAYS, coins: idx.coins }, 'public, s-maxage=10');
    }
    if (a === 'events') { const ev = await read('events.json', { items: [] }); return out(res, 200, { items: ev.items.slice(0, 80) }, 'public, s-maxage=8'); }
    if (a === 'meta') {
      const m = clean(u.searchParams.get('mint'), 64); if (!isPubkey(m)) return out(res, 400, { error: 'bad mint' });
      const c = (await read('coins/' + m + '.json', null)) || (await read('drafts/' + m + '.json', null));
      return c ? out(res, 200, meta(c, host), 'public, s-maxage=300') : out(res, 404, { error: 'unknown' });
    }
    if (a === 'img') {
      const m = clean(u.searchParams.get('mint'), 64); if (!isPubkey(m)) return out(res, 400, { error: 'bad mint' });
      const c = (await read('coins/' + m + '.json', null)) || (await read('drafts/' + m + '.json', null));
      if (!c || !c.logo) return out(res, 404, { error: 'unknown' });
      res.statusCode = 302; res.setHeader('location', c.logo); res.setHeader('cache-control', 'public, max-age=3600'); return res.end();
    }
    if (a === 'sig') { const sig = clean(u.searchParams.get('sig'), 100); if (!isSig(sig)) return out(res, 400, { error: 'bad signature' }); return out(res, 200, await pump.sigStatus({ rpc: RPC, sig })); }
    if (a === 'balance') { const ad = clean(u.searchParams.get('address'), 64); if (!isPubkey(ad)) return out(res, 400, { error: 'bad address' }); if (!fresh('bal:' + ad, 10000) && limited(req, 'bal', 30, 60000)) return out(res, 429, { error: 'slow down' }); return out(res, 200, await cached('bal:' + ad, 10000, () => balanceOf(ad)), 'no-store'); }
    if (a === 'market') { const m = clean(u.searchParams.get('mint'), 64); if (!isPubkey(m)) return out(res, 400, { error: 'bad mint' }); if (!fresh('mkt:' + m, 30000) && limited(req, 'mkt', 30, 60000)) return out(res, 429, { error: 'slow down' }); return out(res, 200, await cached('mkt:' + m, 30000, () => market(m)), 'public, s-maxage=30'); }
    if (a === 'health') { if (!fresh('health', 15000) && limited(req, 'health', 8, 60000)) return out(res, 429, { error: 'slow down' }); return out(res, 200, await cached('health', 15000, upstreams), 'public, s-maxage=15'); }
    if (a === 'cloudinit') return out(res, 200, { text: hetzner.cloudInit({ repo: 'org/model', site: host || 'seed.site', node: 'seed-xxxxxxxx-1', key: '<per-node key>', volumeId: 123 }) }, 'public, s-maxage=3600');
    if (req.method !== 'POST' && a !== 'tick') return out(res, 405, { error: 'use POST' });
    if (a === 'prepare') return prepare(req, res, host);
    if (a === 'submit') return submit(req, res);
    if (a === 'send') {
      if (limited(req, 'send', 20, 60000)) return out(res, 429, { error: 'slow down' });
      const b = await body(req); const tx = String(b.tx || '');
      if (!/^[A-Za-z0-9+/=]{100,3000}$/.test(tx)) return out(res, 400, { error: 'bad transaction' });
      try { return out(res, 200, { sig: await pump.sendRaw({ rpc: RPC, tx }) }); } catch (e) { return out(res, 400, { error: clean(e.message, 300) }); }
    }
    if (a === 'wire' || a === 'feed') {
      if (limited(req, a, 12, 60000)) return out(res, 429, { error: 'slow down' });
      const b = await body(req); const mint = clean(b.mint, 64), wallet = clean(b.wallet, 64);
      if (!isPubkey(mint) || !isPubkey(wallet)) return out(res, 400, { error: 'bad mint or wallet' });
      const c = await read('coins/' + mint + '.json', null, true); if (!c) return out(res, 404, { error: 'no such coin' });
      if (a === 'wire') { if (wallet !== c.creator) return out(res, 403, { error: 'only the creator can wire the fees' }); return out(res, 200, await pump.buildWire({ rpc: RPC, wallet, mint, studio: STUDIO })); }
      return out(res, 200, await pump.buildFeed({ rpc: RPC, payer: wallet, mint }));
    }
    if (a === 'chat') return chat(req, res, await body(req));
    if (a === 'beat') return beat(req, res);
    if (a === 'withdraw') return withdrawBuild(req, res);
    if (a === 'withdrawn') return withdrawDone(req, res);
    if (a === 'tick') {
      const auth = String(req.headers.authorization || '');
      if (process.env.CRON_SECRET && auth !== 'Bearer ' + process.env.CRON_SECRET) return out(res, 401, { error: 'cron only' });
      if (limited({ headers: {} }, 'tick', 2, 50000)) return out(res, 429, { error: 'tick already ran' });
      return out(res, 200, await tick(host, Date.now() + (Number(process.env.SEED_TICK_MS) || 230000)));
    }
    return out(res, 404, { error: 'unknown action' });
  } catch (e) {
    return out(res, 500, { error: clean(e.message, 200) });
  }
};
module.exports._test = { mapModel, normRepo, norm, volGbFor, costFor, publicCoin, isPubkey };
