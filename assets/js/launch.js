/* SEED · launch: pick a model, name the coin, sign two transactions */
(function () {
  'use strict';
  var $ = S.$, $$ = S.$$, esc = S.esc, T = S.t, V = S.views;
  var PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', FEES = 'pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ';
  var PALS = [['#00a845', '#ffffff', '#fff3c4', '#00491c'], ['#040705', '#36f07f', '#fff3c4', '#0c6b33'], ['#fff3c4', '#00a845', '#04120a', '#c9bf8f'], ['#ff8a7a', '#ffffff', '#3a0e08', '#b8574b']];

  var HTML = '' +
    '<div class="l lede">One coin per model. You sign two transactions in your own wallet: the first creates the coin, the second points 100% of its creator fees at the coin\'s vault. From then on, every trade helps keep the model alive.</div>' +
    '<div class="off" id="offNote" hidden></div>' +
    '<div class="cols"><div>' +
      '<div class="pane"><span class="pt">1/4 · pick a model</span><span class="pr" id="pickCount">loading</span>' +
        '<div class="grep"><span>grep ›</span><input class="in" id="pq" placeholder="search the archive" autocomplete="off" spellcheck="false"></div><div class="gap"></div>' +
        '<div class="tg" id="pf"><span class="lb">show</span><button class="b on" data-v="endangered">endangered</button><button class="b" data-v="vulnerable">vulnerable</button><button class="b" data-v="all">all</button></div>' +
        '<div class="pick" id="pick"></div></div>' +
      '<div class="pane"><span class="pt">2/4 · name it</span><span class="pr">yours to pick</span>' +
        '<div class="row2"><div><label class="lbl" for="name">name</label><input class="in" id="name" maxlength="32" placeholder="pick a model first" autocomplete="off"></div><div><label class="lbl" for="sym">ticker</label><input class="in" id="sym" maxlength="10" placeholder="TICKER" autocomplete="off"></div></div>' +
        '<label class="lbl" for="desc">description</label><textarea class="in" id="desc" maxlength="480"></textarea>' +
        '<div class="row2"><div><label class="lbl" for="x">x / twitter <span class="dim2">optional</span></label><input class="in" id="x" placeholder="https://x.com/…" autocomplete="off"></div><div><label class="lbl" for="web">website <span class="dim2">optional</span></label><input class="in" id="web" placeholder="defaults to its seed page" autocomplete="off"></div></div></div>' +
      '<div class="pane"><span class="pt">3/4 · logo</span><span class="pr">made for you, or upload one</span>' +
        '<div class="logoed"><canvas id="logoC" width="512" height="512" aria-label="logo preview"></canvas><div>' +
          '<div class="tg" id="lpal"><span class="lb">colors</span><button class="b on" data-v="0">seed</button><button class="b" data-v="1">night</button><button class="b" data-v="2">cream</button><button class="b" data-v="3">coral</button></div>' +
          '<div class="gap"></div><label class="b" for="up" tabindex="0">upload an image</label><input type="file" id="up" accept="image/png,image/jpeg,image/webp" hidden>' +
          '<div class="note">png, jpg or webp. it is cropped square and shrunk to 512 px.</div></div></div></div>' +
      '<div class="pane"><span class="pt">4/4 · first buy</span><span class="pr">optional</span>' +
        '<label class="lbl" for="buy">SOL to buy in the same transaction as the launch (0 to 5)</label><input class="in" id="buy" type="number" min="0" max="5" step="0.01" value="0" style="max-width:180px">' +
        '<div class="note">your first buy lands before anyone else can trade. network fees, the launchpad\'s own costs and 0.001 SOL to open the vault come from your wallet.</div></div>' +
    '</div><aside class="sticky"><div class="pane"><span class="pt">summary</span><span class="pr" id="sumState">draft</span>' +
      '<div class="kv" id="sumKv"></div><div class="note" id="sumCost"></div><div class="gap"></div>' +
      '<div class="acts"><button class="b" id="conn">connect wallet</button><button class="b g big" id="go" disabled>launch and adopt</button></div>' +
      '<div class="err" id="err" hidden></div>' +
      '<div class="prog" id="prog" hidden>' +
        '<div class="p" data-s="prep"><i>[    ]</i><span>prepare the launch<small></small></span></div>' +
        '<div class="p" data-s="sign"><i>[    ]</i><span>sign in your wallet<small></small></span></div>' +
        '<div class="p" data-s="tx1"><i>[    ]</i><span>create the coin<small></small></span></div>' +
        '<div class="p" data-s="tx2"><i>[    ]</i><span>route the fees to the vault<small></small></span></div>' +
        '<div class="p" data-s="reg"><i>[    ]</i><span>register the adoption<small></small></span></div>' +
      '</div>' +
      '<div class="note">seed never holds your keys. before your wallet opens, this page checks that your wallet pays for both transactions, that the first calls the launchpad program and creates your new mint, and that the second calls the fee program and names this coin\'s vault. <a href="/docs#verify">how to verify</a></div>' +
    '</div></aside></div>';

  V.launch = function (ctx) {
    var root = ctx.out, g = ctx.gen;
    var q = function (s) { return $(s, root); };
    var ALL = [], PF = 'endangered', PICK = null, SW = null, CAT = null, PAL = 0, UPLOADED = null, BUSY = false, touched = {}, spins = {};
    T.html(root, HTML);
    S.load('/assets/js/nacl.min.js').catch(function () {});

    // -------------------------------------------------- picker
    function picks() {
      var s = q('#pq').value.trim().toLowerCase();
      var r = ALL.filter(function (m) { return (PF === 'all' || m.health === PF) && (!s || m.id.toLowerCase().indexOf(s) >= 0); })
        .sort(function (a, b) { return (a.coin ? 1 : 0) - (b.coin ? 1 : 0) || b.size - a.size; });
      q('#pickCount').textContent = ALL.filter(function (m) { return !m.coin; }).length + ' still need a coin';
      q('#pick').innerHTML = r.slice(0, 120).map(function (m) {
        var x = S.H[m.health] || S.H.endangered;
        return '<button type="button" data-id="' + esc(m.id) + '"' + (m.coin ? ' disabled' : '') + (PICK && PICK.id === m.id ? ' class="on"' : '') + '><span class="' + x.c + '">' + x.g + '</span><span><span class="hi">' + esc(m.id) + '</span><br><span class="s">' + S.bytes(m.size) + ' · ' + m.full + ' full seeders · ' + esc(m.license) + '</span></span><span class="s">' + (m.coin ? '$' + esc(m.coin.symbol) : 'adopt') + '</span></button>';
      }).join('') || '<div class="l dim" style="padding:8px 4px">nothing matches</div>';
    }
    function choose(id) {
      var m = ALL.find(function (x) { return x.id === id; }); if (!m || m.coin) return;
      PICK = m; picks();
      var short = S.splitId(m.id)[1];
      if (!touched.name) q('#name').value = short.slice(0, 32);
      if (!touched.sym) q('#sym').value = short.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
      if (!touched.desc) q('#desc').value = 'Keeps ' + m.id + ' alive. Every trade on this coin pays servers that seed the model\'s weights for anyone to download.';
      T.cwd('~/launch/' + short.toLowerCase());
      draw(); summary(); check();
    }

    // -------------------------------------------------- logo
    function draw() {
      var c = q('#logoC'); if (!c) return; var x = c.getContext('2d');
      if (UPLOADED) { x.drawImage(UPLOADED, 0, 0, 512, 512); return; }
      var p = PALS[PAL];
      x.fillStyle = p[0]; x.fillRect(0, 0, 512, 512);
      var gr = S.ICON, px = 13, w = gr[0].length * px, ox = Math.round((512 - w) / 2), oy = 70;
      x.fillStyle = p[1];
      gr.forEach(function (row, y) { for (var i = 0; i < row.length; i++) if (row[i] === '#') x.fillRect(ox + i * px, oy + y * px, px, px); });
      var t = (q('#sym').value || 'SEED').toUpperCase().slice(0, 10);
      var size = t.length > 7 ? 56 : t.length > 5 ? 68 : 80;
      x.font = size + 'px SilkB, monospace'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      x.fillStyle = p[3]; x.fillText('$' + t, 256 + 5, 468 + 5);
      x.fillStyle = p[2]; x.fillText('$' + t, 256, 468);
    }
    function upload(f) {
      if (!f) return;
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = c.height = 512; var x = c.getContext('2d');
        var s = Math.max(512 / img.width, 512 / img.height), w = img.width * s, h = img.height * s;
        x.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h); UPLOADED = c; draw(); URL.revokeObjectURL(img.src);
        $$('#lpal button', root).forEach(function (b) { b.classList.remove('on'); });
      };
      img.src = URL.createObjectURL(f);
    }

    // -------------------------------------------------- summary + checks
    function nodeCost(m) {
      if (!CAT || !CAT.locations || !CAT.volumeGbMonth) return null;
      var best = null; Object.keys(CAT.locations).forEach(function (k) { var l = CAT.locations[k]; if (!best || l.monthly < best.monthly) best = l; });
      var gb = Math.ceil(m.size / 1e9 * 1.08 + 8);
      return best ? { monthly: best.monthly + gb * CAT.volumeGbMonth, gb: gb } : null;
    }
    function summary(extra) {
      var m = PICK, kv = function (k, v) { return '<span>' + k + '</span><span>' + v + '</span>'; };
      var gb = m ? Math.ceil(m.size / 1e9 * 1.08 + 8) : null, cost = m ? nodeCost(m) : null, sym = q('#sym').value.trim();
      q('#sumKv').innerHTML = (m ? kv('model', '<span class="hi">' + esc(m.id) + '</span>') + kv('now', S.hchip(m.health) + ' ' + m.full + ' full seeders') + kv('size', S.bytes(m.size) + ' → ' + gb + ' GB disk per node') + kv('to immortal', Math.max(0, 10 - m.full) + ' more full seeders') : kv('model', '<span class="dim">pick one</span>')) +
        kv('coin', sym ? '<span class="cr">$' + esc(sym.toUpperCase()) + '</span> · ' + esc(q('#name').value) : '<span class="dim">—</span>') +
        kv('fees', '100% of the creator fee → the vault') + kv('vault', extra && extra.vault ? '<span class="copy" data-copy="' + esc(extra.vault) + '">' + esc(S.short(extra.vault, 6, 6)) + '</span>' : '<span class="dim">derived when you launch</span>') +
        kv('wallet', window.MW && MW.address ? esc(S.short(MW.address, 6, 6)) + (S.walletSolFor === MW.address && S.walletSol != null ? ' <span class="dim">·</span> ' + S.sol(S.walletSol) : '') : '<span class="dim">not connected</span>');
      q('#sumCost').innerHTML = cost ? 'one node for this model costs about <span class="hi">' + S.eur(cost.monthly) + ' a month</span> on hetzner, priced live. it starts when the vault can prepay 30 days.' : (m ? 'node prices show here once the engine has read hetzner\'s live price list.' : '');
    }
    function problems() {
      var p = [];
      if (SW && !SW.studio) p.push('launches open once the studio wallet is set');
      if (SW && !SW.store) p.push('launches open once storage is connected');
      if (!PICK) p.push('pick a model');
      if (!q('#name').value.trim()) p.push('name your coin');
      if (!/^[A-Za-z0-9$._-]{1,10}$/.test(q('#sym').value.trim())) p.push('a ticker of 1 to 10 letters or digits');
      var b = Number(q('#buy').value); if (!(b >= 0 && b <= 5)) p.push('a first buy between 0 and 5 SOL');
      if (window.MW && MW.address && S.walletSolFor === MW.address && S.walletSol != null && b > 0 && S.walletSol < b) p.push('more SOL than the first buy: your wallet holds ' + S.sol(S.walletSol));
      if (!(window.MW && MW.address)) p.push('connect a wallet');
      return p;
    }
    function check() {
      if (!q('#go')) return;
      var p = problems();
      q('#go').disabled = BUSY || p.length > 0;
      q('#go').title = p.join(' · ');
      q('#conn').textContent = window.MW && MW.address ? '◉ ' + S.short(MW.address, 4, 4) : 'connect wallet';
      q('#conn').classList.toggle('g', !(window.MW && MW.address));
      q('#sumState').textContent = BUSY ? 'launching' : p.length ? 'needs: ' + p[0] : 'ready';
    }
    function err(t) { var e = q('#err'); e.hidden = !t; e.textContent = t || ''; }
    function step(n, state, note) {
      var el = q('#prog [data-s="' + n + '"]'); if (!el) return;
      el.className = 'p ' + (state || '');
      var i = el.querySelector('i');
      if (spins[n]) { clearInterval(spins[n]); spins[n] = null; }
      if (state === 'run') { var k = 0; i.textContent = '[ ' + S.SPIN[0] + '  ]'; spins[n] = setInterval(function () { i.textContent = '[ ' + S.SPIN[++k % 10] + '  ]'; }, 80); }
      else i.textContent = state === 'ok' ? '[ ok ]' : state === 'bad' ? '[fail]' : '[    ]';
      if (note != null) el.querySelector('small').innerHTML = note ? ' · ' + note : '';
    }
    T.onClear(function () { Object.keys(spins).forEach(function (k) { if (spins[k]) clearInterval(spins[k]); }); });

    // -------------------------------------------------- transactions
    function keysOf(u8) {
      var nSig = u8[0]; if (nSig & 0x80) throw new Error('unexpected transaction layout');
      var msg = u8.subarray(1 + 64 * nSig), p = (msg[0] & 0x80) ? 1 : 0, nReq = msg[p]; p += 3;
      var n = 0, shift = 0, b; do { b = msg[p++]; n |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
      var keys = []; for (var i = 0; i < n; i++) keys.push(MW.b58(msg.subarray(p + 32 * i, p + 32 * i + 32)));
      return { keys: keys, nReq: nReq, msg: msg, off: 1 };
    }
    function checkTx1(u8, kp) {
      var k = keysOf(u8), mint = MW.b58(kp.publicKey);
      if (k.keys[0] !== MW.address) throw new Error('the launch is not paid by your wallet; stopped');
      if (k.keys.indexOf(PUMP) < 0) throw new Error('the launch does not call the launchpad program; stopped');
      var i = k.keys.indexOf(mint); if (i < 0 || i >= k.nReq) throw new Error('the launch does not create your new mint; stopped');
      u8.set(nacl.sign.detached(k.msg, kp.secretKey), k.off + 64 * i);
      return u8;
    }
    function checkTx2(u8, vault) {
      var k = keysOf(u8);
      if (k.keys[0] !== MW.address) throw new Error('the fee routing is not paid by your wallet; stopped');
      if (k.keys.indexOf(FEES) < 0) throw new Error('the fee routing does not call the fee program; stopped');
      if (k.keys.indexOf(vault) < 0) throw new Error('the fee routing does not point at this coin\'s vault; stopped');
      return u8;
    }
    function sendOne(u8, signedB64) {
      if (signedB64) return S.api('send', null, { tx: signedB64 }).then(function (j) { return j.sig; });
      return MW.signAndSend(u8).then(function (r) { return r.sig || S.api('send', null, { tx: r.signed }).then(function (j) { return j.sig; }); });
    }
    var tx = function (s) { return '<a target="_blank" rel="noopener" href="https://solscan.io/tx/' + s + '">' + S.short(s, 6, 6) + ' ↗</a>'; };

    function launch() {
      var p = problems(); if (p.length) { err(p[0]); return; }
      BUSY = true; check(); err(''); q('#prog').hidden = false;
      ['prep', 'sign', 'tx1', 'tx2', 'reg'].forEach(function (n) { step(n, '', ''); });
      var kp, mint, cur = 'prep', sigs = [], res, t1, t2, signed;
      return S.load('/assets/js/nacl.min.js').then(function () {
        kp = nacl.sign.keyPair(); mint = MW.b58(kp.publicKey);
        step('prep', 'run', 'mint ' + S.short(mint, 6, 6));
        return S.api('prepare', null, {
          wallet: MW.address, mint: mint, model: PICK.id, name: q('#name').value.trim(), symbol: q('#sym').value.trim().toUpperCase(),
          description: q('#desc').value.trim(), twitter: q('#x').value.trim(), website: q('#web').value.trim(),
          logo: q('#logoC').toDataURL('image/png'), devBuy: Number(q('#buy').value) || 0
        });
      }).then(function (r) {
        res = r; summary({ vault: res.vault });
        t1 = checkTx1(MW.unb64(res.txs[0]), kp); t2 = checkTx2(MW.unb64(res.txs[1]), res.vault);
        step('prep', 'ok', 'checked: your wallet pays, the mint is new, fees go to ' + S.short(res.vault, 4, 4));
        try { localStorage.setItem('seed:pending', JSON.stringify({ mint: mint, at: Date.now() })); } catch (e) {}
        cur = 'sign'; step('sign', 'run', 'approve in ' + esc(MW.name || 'your wallet'));
        return MW.signAll([t1, t2]).catch(function (e) { if (e && /reject|denied|cancel/i.test(e.message || '')) throw e; return null; });
      }).then(function (s) {
        signed = s; step('sign', 'ok', signed ? 'both signed' : 'one at a time');
        cur = 'tx1'; step('tx1', 'run', 'sending');
        return sendOne(t1, signed && signed[0]);
      }).then(function (sig) {
        sigs[0] = sig; step('tx1', 'run', tx(sig));
        return S.tx.confirm(sig);
      }).then(function () {
        step('tx1', 'ok', tx(sigs[0]));
        cur = 'tx2'; step('tx2', 'run', signed ? 'sending' : 'approve the second one');
        return sendOne(t2, signed && signed[1]).then(function (sig) { sigs[1] = sig; return S.tx.confirm(sig); })
          .then(function () { step('tx2', 'ok', tx(sigs[1])); })
          .catch(function (e) { step('tx2', 'bad', esc(e.message || 'failed') + '. your coin is live; route its fees from its page'); });
      }).then(function () {
        cur = 'reg'; step('reg', 'run', 'waiting for the chain');
        var tries = 0;
        return (function again() {
          return S.api('submit', null, { mint: mint, sigs: sigs.filter(Boolean) }).catch(function (e) { if (e.status === 400 || e.status === 409 || e.status === 404) throw e; return {}; }).then(function (j) {
            if (j.coin) return j.coin;
            if (++tries >= 30) throw new Error('not registered yet; your coin page will finish this');
            return S.sleep(2000).then(again);
          });
        })();
      }).then(function (coin) {
        step('reg', 'ok', '<a href="/coin/' + mint + '">open $' + esc(coin.symbol) + ' →</a>');
        try { localStorage.removeItem('seed:pending'); } catch (e) {}
        S.forget('coins'); S.forget('models'); S.forget('stats'); T.refresh(true);
        BUSY = false; q('#sumState').textContent = 'launched';
        T.later(function () { T.go('/coin/' + mint); }, 1600);
      }).catch(function (e) {
        step(cur, 'bad', esc(e && e.message || 'something went wrong'));
        err(e && e.message ? e.message : 'something went wrong');
        BUSY = false; check();
      });
    }

    // -------------------------------------------------- wire up
    ['name', 'sym', 'desc'].forEach(function (k) { q('#' + k).addEventListener('input', function () { touched[k] = true; if (k === 'sym') draw(); summary(); check(); }); });
    ['x', 'web', 'buy'].forEach(function (k) { q('#' + k).addEventListener('input', check); });
    q('#pq').addEventListener('input', picks);
    q('#pick').addEventListener('click', function (e) { var b = e.target.closest('button[data-id]'); if (b && !b.disabled) choose(b.getAttribute('data-id')); });
    q('#pf').addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; $$('#pf button', root).forEach(function (x) { x.classList.toggle('on', x === b); }); PF = b.getAttribute('data-v'); picks(); });
    q('#lpal').addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; $$('#lpal button', root).forEach(function (x) { x.classList.toggle('on', x === b); }); PAL = Number(b.getAttribute('data-v')); UPLOADED = null; draw(); });
    q('#up').addEventListener('change', function (e) { upload(e.target.files[0]); });
    q('label[for="up"]').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); q('#up').click(); } });
    q('#conn').addEventListener('click', function () { if (!window.MW) return; if (!MW.address) MW.picker(); else T.exec('whoami', { typed: true }); });
    q('#go').addEventListener('click', launch);
    T.listen(document, 'wallet', function () { summary(); check(); });
    T.listen(document, 'balance', function () { summary(); check(); });
    (document.fonts && document.fonts.load ? document.fonts.load('80px SilkB') : Promise.resolve()).then(draw, draw);
    summary(); check();
    S.stats().then(function (j) {
      if (!T.alive(g)) return;
      SW = j.switches || {};
      if (!SW.studio || !SW.store) { var o = q('#offNote'); o.hidden = false; o.textContent = 'launches are not open yet: ' + (!SW.studio ? 'the studio wallet is not set' : 'storage is not connected') + '. everything else here works, and the launch button switches on by itself.'; }
      check();
    }).catch(function () {});
    S.api('engine').then(function (e) { if (!T.alive(g)) return; CAT = e.catalog; summary(); }).catch(function () {});
    return S.models().then(function (ms) {
      if (!T.alive(g)) return;
      ALL = ms;
      var want = ctx.args[0];
      if (want) {
        var w = want.toLowerCase(), m = ms.find(function (x) { return x.id.toLowerCase() === w; }) || ms.find(function (x) { return x.id.toLowerCase().indexOf(w) >= 0; });
        if (m) { PF = m.health === 'immortal' ? 'all' : m.health; $$('#pf button', root).forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === PF); }); picks(); if (m.coin) err(m.id + ' already has its coin: $' + m.coin.symbol); else choose(m.id); }
        else { picks(); err('no model matching ' + want + ' in the archive'); }
      } else picks();
      summary(); check();
    }).catch(function () { q('#pick').innerHTML = '<div class="l co" style="padding:8px 4px">openface.co did not answer. try again in a minute.</div>'; });
  };
})();
