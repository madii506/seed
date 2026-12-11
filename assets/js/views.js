/* SEED · views: every page is the output of a command */
(function () {
  'use strict';
  var $ = S.$, $$ = S.$$, esc = S.esc, T = S.t, V = S.views;
  var enc = encodeURIComponent;
  var kv = function (k, v) { return '<span>' + k + '</span><span>' + v + '</span>'; };
  var pane = function (title, right, body, cls) { return '<div class="pane' + (cls ? ' ' + cls : '') + '"><span class="pt">' + title + '</span>' + (right ? '<span class="pr">' + right + '</span>' : '') + body + '</div>'; };
  function adopt(m) { return m.coin ? '<a class="b" href="/coin/' + m.coin.mint + '">$' + esc(m.coin.symbol) + '</a>' : '<a class="b g" href="/launch?model=' + enc(m.id) + '">adopt</a>'; }
  function sprout() { return S.halfBlocks(S.ICON); }
  var pl = function (n, w) { n = Number(n) || 0; return S.num(n) + ' ' + w + (n === 1 ? '' : 's'); };
  var shortGb = function (size) { var g = size / 1e9; return g >= 1000 ? (g / 1000).toFixed(1) + 'T' : Math.round(g) + 'G'; };

  // ------------------------------------------------------------ transactions (feed, wire, withdraw)
  var TX = S.tx = {
    send: function (b64) {
      return MW.signAndSend(MW.unb64(b64)).then(function (r) { return r.sig || S.api('send', null, { tx: r.signed }).then(function (j) { return j.sig; }); });
    },
    confirm: function (sig) {
      var i = 0;
      return (function poll() {
        return S.api('sig', { sig: sig }).catch(function () { return {}; }).then(function (s) {
          if (s.found && s.err) throw new Error('the transaction failed on chain');
          if (s.found && (s.status === 'confirmed' || s.status === 'finalized')) return sig;
          if (++i > 40) throw new Error('not confirmed in time; check solscan');
          return S.sleep(1500).then(poll);
        });
      })();
    }
  };
  function runTx(out, label, build) {
    if (!(window.MW && MW.address)) { MW.picker(); return; }
    var l = T.line(out, ''), stop = T.spin(l, label + ': building the transaction');
    return build().then(function (r) {
      stop(); stop = T.spin(l, label + ': approve it in ' + esc(MW.name || 'your wallet'));
      return TX.send(r.tx);
    }).then(function (sig) {
      stop(); stop = T.spin(l, label + ': confirming <a target="_blank" rel="noopener" href="https://solscan.io/tx/' + sig + '">' + S.short(sig, 6, 6) + ' ↗</a>');
      return TX.confirm(sig);
    }).then(function (sig) {
      stop(); l.innerHTML = '<span class="gg">[ ok ]</span> ' + label + ' · <a target="_blank" rel="noopener" href="https://solscan.io/tx/' + sig + '">' + S.short(sig, 6, 6) + ' ↗</a>';
      return sig;
    }).catch(function (e) { stop(); l.innerHTML = '<span class="co">[fail] ' + label + ': ' + esc(e.message || 'rejected') + '</span>'; throw e; });
  }

  // ------------------------------------------------------------ model detail (shared)
  function modelDetail(id) {
    return S.api('model', { id: id }).then(function (m) {
      return pane(esc(m.id), 'openface.co',
        '<div class="kv">' + kv('health', S.hchip(m.health) + ' · ' + m.full + ' full, ' + m.partial + ' partial · ' + m.seeders + ' peers   ' + S.seedBar(m.full)) +
        kv('size', S.bytes(m.size) + ' · ' + m.files + ' files · license ' + esc(m.license)) +
        kv('revision', esc(S.short(m.revision, 12, 6) || '—')) +
        kv('infohash', m.infohash ? '<span class="copy" data-copy="' + esc(m.infohash) + '">' + esc(S.short(m.infohash, 14, 8)) + '</span>' : '—') +
        kv('witnesses', m.witnesses + ' signed attestation' + (m.witnesses === 1 ? '' : 's')) +
        kv('security', esc(m.security || '—') + (m.securityNotes ? ' <span class="dim">· ' + esc(m.securityNotes) + '</span>' : '')) +
        kv('slices', m.slices ? m.slices.covered + ' of ' + m.slices.total + ' covered' : '—') +
        kv('upstream', m.upstream ? '<a target="_blank" rel="noopener" href="' + esc(m.upstream) + '">' + esc(m.upstream.replace(/^https?:\/\//, '')) + ' ↗</a>' : '—') +
        kv('seed it', '<span class="gg copy" data-copy="' + esc(m.pull) + '">' + esc(m.pull) + '</span>') +
        (m.magnet ? kv('magnet', '<span class="copy" data-copy="' + esc(m.magnet) + '">copy the magnet link</span>') : '') + '</div>' +
        '<div class="gap"></div><div class="acts">' + (m.coin ? '<a class="b g" href="/coin/' + m.coin.mint + '">open $' + esc(m.coin.symbol) + '</a>' : '<a class="b g" href="/launch?model=' + enc(m.id) + '">adopt with a coin</a>') +
        '<a class="b" href="/model/' + esc(m.id) + '">open its page</a>' + (m.chat ? '<a class="b" href="/chat?model=' + enc(m.id) + '">talk to it</a>' : '') + '<a class="b" target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a></div>' +
        '<div class="note">peers counted by openface\'s tracker, updated ' + (m.updated ? S.ago(Date.parse(m.updated)) : 'recently') + '.</div>');
    });
  }
  function mrow(m, cols, rank) {
    return '<tr class="row" data-id="' + esc(m.id) + '">' + (rank != null ? '<td class="num dim">' + rank + '</td>' : '') +
      '<td>' + S.hchip(m.health) + '</td><td class="mid">' + S.idHtml(m.id) + (m.chat ? ' <span class="gg" title="can talk">✦</span>' : '') + '</td>' +
      '<td class="num">' + S.bytes(m.size) + '</td><td class="seedcol">' + S.seedBar(m.full) + ' <span class="dim">' + m.full + '</span></td>' +
      (cols > 6 ? '<td class="num hide-s dim">' + m.seeders + '</td>' : '') + '<td class="hide-s dim">' + esc(m.license) + '</td><td class="act">' + adopt(m) + '</td></tr>';
  }
  function wireRows(tbody, cols) {
    tbody.addEventListener('click', function (e) {
      var tr = e.target.closest('tr.row'); if (!tr || e.target.closest('a,button')) return;
      var nx = tr.nextElementSibling;
      if (nx && nx.classList.contains('det')) { nx.remove(); tr.classList.remove('open'); return; }
      $$('tr.det', tbody).forEach(function (d) { d.remove(); }); $$('tr.open', tbody).forEach(function (r) { r.classList.remove('open'); });
      tr.classList.add('open');
      var d = document.createElement('tr'); d.className = 'det'; d.innerHTML = '<td colspan="' + cols + '"><div class="l"></div></td>'; tr.after(d);
      var stop = T.spin(d.querySelector('.l'), 'reading ' + esc(tr.getAttribute('data-id')) + ' from openface.co');
      modelDetail(tr.getAttribute('data-id')).then(function (h) { stop(); d.firstChild.innerHTML = h; }).catch(function (er) { stop(); d.firstChild.innerHTML = '<span class="co">' + esc(er.message) + '</span>'; });
    });
  }

  // ------------------------------------------------------------ home pieces (also commands)
  function motd(o, g) {
    var m = T.html(o, '<div class="motd"><pre class="logo" aria-label="SEED"></pre><pre class="plant" aria-hidden="true"></pre></div>');
    var logo = m.querySelector('.logo'), plant = m.querySelector('.plant'), txt = S.LOGO.join('\n');
    var shade = function () { logo.innerHTML = esc(txt).replace(/([╗║╝╚═╔])/g, '<span class="s">$1</span>'); };
    S.scramble(logo, txt, 1000).then(function () { shade(); if (!S.reduced) T.every(function () { S.scramble(logo, txt, 260).then(shade); }, 11000); });
    var frames = S.plantFrames(), i = 0;
    function paint(t) { plant.innerHTML = t.split('\n').map(function (l, k) { return k >= 6 ? '<span class="c">' + esc(l) + '</span>' : esc(l); }).join('\n'); }
    function sway(dir) { return S.ICON.map(function (row, y) { if (y > 6 || !dir) return row; return row.slice(1) + '.'; }); }
    if (S.reduced) paint(frames[frames.length - 1]);
    else (function grow() { if (!T.alive(g)) return; paint(frames[i]); if (++i < frames.length) setTimeout(grow, 55); else { var k = 0; T.every(function () { k++; paint(S.halfBlocks(sway(k % 2))); }, 1300); } })();
    var tl = T.html(o, '<div class="tagline"><span class="tx"></span><span class="cur"></span></div>');
    S.type(tl.querySelector('.tx'), 'Tokens that keep AI alive.', 30);
    var hook = T.line(o, '', 'hook');
    S.stats().then(function (j) {
      var of = j.openface; if (!of || !T.alive(g)) { hook.remove(); return; }
      hook.innerHTML = '<span class="e">▲ <b class="n">0</b> of ' + S.num(of.endangered + of.vulnerable + of.immortal) + ' repos</span> on <a target="_blank" rel="noopener" href="https://openface.co">openface.co</a> are endangered: fewer than 3 seeders online.';
      S.count(hook.querySelector('.n'), of.endangered, S.num, 1400);
    }).catch(function () { hook.remove(); });
    T.lines(o, [
      '<span class="lede">One coin per open AI model. Its trading fees rent servers that hold a full copy of the model\'s weights and share them over BitTorrent, so the model stays downloadable while the coin trades. Every number here links to where it comes from, and every rule is in the open source.</span>', ''
    ]);
    T.html(o, '<div class="acts"><a class="b g big" href="/launch">launch a coin</a><a class="b big" href="/archive">browse the archive</a><a class="b big" href="/chat">talk to a model</a><button class="b big" data-run="help">help</button></div>');
    T.lines(o, ['', '<span class="dim">type a command below or click anything in [ brackets ]. try</span> <a href="#" data-run="top">top</a><span class="dim">,</span> <a href="#" data-run="status">status</a><span class="dim"> or</span> <a href="#" data-run="neofetch">neofetch</a>']);
  }
  function status(o) {
    var l0 = T.line(o, ''), stop = T.spin(l0, 'asking openface.co');
    return S.stats().then(function (j) {
      stop(); l0.remove();
      var of = j.openface, sd = j.seed, e = j.engine, W = innerWidth < 700 ? 12 : 26;
      if (!of) T.line(o, '<span class="co">archive   openface.co is not answering right now</span>');
      else {
        var tot = (of.endangered + of.vulnerable + of.immortal) || 1;
        T.lines(o, [
          '<span class="dim">archive</span>   <b class="hi" data-c="' + of.repos + '">0</b> repos · <span data-c="' + of.models + '">0</span> models · ' + S.bytes(of.verifiedBytes) + ' of weights verified · ' + S.num(of.queued) + ' jobs queued',
          '<span class="dim">health</span>    <span class="e">▲ endangered</span>  <span class="bar e" data-b="' + of.endangered + '" data-t="' + tot + '" data-w="' + W + '"></span>  <span class="hi" data-c="' + of.endangered + '">0</span> <span class="dim hide-s">fewer than 3 seeders</span>',
          '          <span class="v">◆ vulnerable</span>  <span class="bar v" data-b="' + of.vulnerable + '" data-t="' + tot + '" data-w="' + W + '"></span>  <span class="hi" data-c="' + of.vulnerable + '">0</span> <span class="dim hide-s">3 to 9 seeders</span>',
          '          <span class="i">● immortal  </span>  <span class="bar i" data-b="' + of.immortal + '" data-t="' + tot + '" data-w="' + W + '"></span>  <span class="hi" data-c="' + of.immortal + '">0</span> <span class="dim hide-s">10 or more seeders</span>',
          '<span class="dim">swarm</span>     <span data-c="' + of.seeders + '">0</span> seeders online · <span data-c="' + of.leechers + '">0</span> downloading · ' + S.num(of.seedNodes) + ' seed nodes'
        ]);
      }
      T.lines(o, [
        '<span class="dim">seed</span>      ' + (sd.coins ? S.num(sd.coins) + ' coin' + (sd.coins === 1 ? '' : 's') + ' · ' + S.num(sd.wired) + ' wired · ' + S.num(sd.nodes) + ' node' + (sd.nodes === 1 ? '' : 's') + ' running · ' + S.eur(sd.earnedEur) + ' earned in fees' : 'no coins yet · <a href="/launch">be the first</a>'),
        '<span class="dim">engine</span>    ' + (e.on ? '<span class="gg">● on</span>' : '<span class="co">○ off</span> <span class="dim">· ' + esc(S.reason(e.reason)) + '</span>') + (e.lastTick ? ' <span class="dim">· last tick ' + S.ago(e.lastTick) + '</span>' : '')
      ]);
      $$('[data-c]', o).forEach(function (n) { S.count(n, Number(n.getAttribute('data-c')), S.num, 1000); n.removeAttribute('data-c'); });
      $$('.bar[data-b]', o).forEach(function (b) {
        var w = Number(b.getAttribute('data-w'));
        S.grow(b, S.fill(Number(b.getAttribute('data-b')), Number(b.getAttribute('data-t')), w), w, 26);
        b.removeAttribute('data-b');
      });
    });
  }
  function top(o, n) {
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading the archive');
    return S.models().then(function (ms) {
      stop(); l0.remove();
      var list = ms.filter(function (m) { return m.health === 'endangered' && !m.coin; }).sort(function (a, b) { return b.size - a.size; }).slice(0, n || 10);
      if (!list.length) return T.line(o, '<span class="dim">every endangered model already has a coin.</span>');
      T.line(o, '<span class="cmt">the biggest models openface marks endangered (fewer than 3 seeders) that have no coin yet. click a row for details.</span>');
      var t = T.html(o, '<div class="tw"><table class="tt"><thead><tr><th class="num">#</th><th><span class="hide-s">health</span></th><th>model</th><th class="num">size</th><th class="seedcol"><span class="hide-s">full seeders</span><span class="ms">full</span></th><th class="hide-s">license</th><th class="act"></th></tr></thead><tbody>' + list.map(function (m, i) { return mrow(m, 6, i + 1); }).join('') + '</tbody></table></div>');
      var tb = t.querySelector('tbody'); wireRows(tb, 7);
      $$('tr.row', tb).forEach(function (r, i) { if (!S.reduced) { r.classList.add('in-a'); r.style.animationDelay = (i * 45) + 'ms'; } });
      T.html(o, '<div class="gap"></div><div class="acts"><a class="b" href="/archive">open the full archive</a><span class="dim">' + ms.length + ' models · read live from openface.co</span></div>');
    });
  }
  // every model in the archive as one cell, most at risk first
  function map(o, g) {
    var l0 = T.line(o, ''), stop = T.spin(l0, 'mapping the archive');
    return S.models().then(function (ms) {
      stop(); l0.remove();
      var R = { endangered: 0, vulnerable: 1, immortal: 2 }, c = { endangered: 0, vulnerable: 0, immortal: 0 }, coins = 0;
      var list = ms.slice().sort(function (a, b) { return R[a.health] - R[b.health] || a.full - b.full || b.size - a.size; });
      list.forEach(function (m) { c[m.health]++; if (m.coin) coins++; });
      T.line(o, '<span class="cmt">every model in the archive is one cell, sorted from most to least at risk. hover to read one, click to open it.</span>');
      var box = T.html(o, '<div class="map" role="list"></div>');
      box.innerHTML = list.map(function (m, i) { var h = S.H[m.health]; return '<i role="listitem" class="' + h.c + (m.coin ? ' coin' : '') + (m.full === 0 ? ' z' : '') + '" data-i="' + i + '" title="' + esc(m.id) + '" style="animation-delay:' + Math.min(i * 5, 1100) + 'ms"></i>'; }).join('');
      var info = T.line(o, '<span class="dim">› ' + S.num(ms.length) + ' models · point at a cell</span>');
      T.line(o, '<span class="e">■ endangered ' + S.num(c.endangered) + '</span>   <span class="v">■ vulnerable ' + S.num(c.vulnerable) + '</span>   <span class="i">■ immortal ' + S.num(c.immortal) + '</span>   <span class="cr">▣ has a coin ' + S.num(coins) + '</span>   <span class="dim">darker = no full seeder right now</span>');
      var det = T.html(o, '<div class="mapdet"></div>');
      T.listen(document, 'models-diff', function (e) {
        (e.detail || []).forEach(function (m) {
          var i = list.findIndex(function (x) { return x.id === m.id; }), c = box.children[i]; if (!c) return;
          list[i] = m; c.className = (S.H[m.health] || S.H.endangered).c + (m.coin ? ' coin' : '') + (m.full === 0 ? ' z' : ''); void c.offsetWidth; c.classList.add('flash');
        });
        info.innerHTML = '<span class="dim">› openface.co reported ' + (e.detail || []).length + ' change' + ((e.detail || []).length === 1 ? '' : 's') + ' at ' + S.hms(Date.now()) + '. they flashed.</span>';
      });
      function say(m) { info.innerHTML = '› ' + S.hchip(m.health) + ' <span class="hi">' + S.idHtml(m.id) + '</span> <span class="dim">· ' + S.bytes(m.size) + ' · ' + m.full + ' of 10 full seeders · ' + esc(m.license) + ' · ' + (m.coin ? '</span><span class="cr">$' + esc(m.coin.symbol) + '</span>' : 'no coin yet</span>'); }
      box.addEventListener('mouseover', function (e) { var t = e.target.closest('i[data-i]'); if (t) say(list[+t.getAttribute('data-i')]); });
      box.addEventListener('click', function (e) {
        var t = e.target.closest('i[data-i]'); if (!t) return;
        var m = list[+t.getAttribute('data-i')]; say(m);
        $$('i.sel', box).forEach(function (x) { x.classList.remove('sel'); }); t.classList.add('sel');
        var l = T.line(det, ''), st = T.spin(l, 'reading ' + esc(m.id));
        modelDetail(m.id).then(function (h) { st(); det.innerHTML = h; }).catch(function (er) { st(); det.innerHTML = '<div class="l co">' + esc(er.message) + '</div>'; });
      });
    });
  }
  function insights(o) {
    var l0 = T.line(o, ''), stop = T.spin(l0, 'adding up the archive');
    return Promise.all([S.models(), S.stats().catch(function () { return {}; })]).then(function (r) {
      stop(); l0.remove();
      var ms = r[0], of = r[1].openface, sum = function (a) { return a.reduce(function (t, m) { return t + (m.size || 0); }, 0); };
      var en = ms.filter(function (m) { return m.health === 'endangered'; }), zero = ms.filter(function (m) { return m.seeders === 0; });
      var bigEn = en.filter(function (m) { return m.size >= 100e9; }), top1 = en.slice().sort(function (a, b) { return b.size - a.size; })[0];
      T.line(o, '<span class="cmt">added up in your browser from openface.co\'s live list of ' + S.num(ms.length) + ' models · <a target="_blank" rel="noopener" href="/api/seed?a=models">the list ↗</a></span>');
      T.html(o, '<div class="ins">' +
        '<div><b class="e">' + S.bytes(sum(en)) + '</b><span>of open weights sit in ' + S.num(en.length) + ' endangered models</span></div>' +
        '<div><b class="e">' + S.num(zero.length) + '</b><span>models with no seeder online at all · ' + S.bytes(sum(zero)) + '</span></div>' +
        '<div><b class="v">' + S.num(bigEn.length) + '</b><span>endangered models over 100 GB</span></div>' +
        '<div><b>' + (top1 ? S.bytes(top1.size) : '—') + '</b><span>biggest endangered: ' + (top1 ? '<a href="/model/' + esc(top1.id) + '">' + esc(S.splitId(top1.id)[1]) + '</a>' : '—') + '</span></div></div>');
      var org = {}; en.forEach(function (m) { var k = S.splitId(m.id)[0] || '?'; org[k] = org[k] || { n: 0, size: 0 }; org[k].n++; org[k].size += m.size; });
      var orgs = Object.keys(org).map(function (k) { return [k, org[k].n, org[k].size]; }).sort(function (a, b) { return b[1] - a[1] || b[2] - a[2]; }).slice(0, 6);
      var lic = {}; ms.forEach(function (m) { var k = String(m.license || 'unknown').toLowerCase(); lic[k] = (lic[k] || 0) + 1; });
      var lics = Object.keys(lic).map(function (k) { return [k, lic[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6);
      var B = [['under 10 GB', 0, 10e9], ['10-100 GB', 10e9, 100e9], ['100-500 GB', 100e9, 500e9], ['500 GB-1 TB', 500e9, 1e12], ['over 1 TB', 1e12, Infinity]];
      var sizes = B.map(function (b) { var inb = ms.filter(function (m) { return m.size >= b[1] && m.size < b[2]; }); return [b[0], inb.length, inb.filter(function (m) { return m.health === 'endangered'; }).length]; });
      var W = innerWidth < 700 ? 10 : 18;
      var chart = function (title, rows, max, cls, fmt) { return '<div><div class="dim" style="margin-bottom:5px">' + title + '</div><div class="chart">' + rows.map(function (x) { return '<span class="lb">' + x[0] + '</span><span class="bar ' + cls + '">' + S.bar(x[1], max, W) + '</span><span class="n">' + fmt(x) + '</span>'; }).join('') + '</div></div>'; };
      T.html(o, '<div class="grid3" style="margin-top:14px">' +
        chart('makers with the most endangered models', orgs.map(function (x) { return ['<a href="/archive?q=' + enc(x[0]) + '">' + esc(x[0]) + '</a>', x[1], x[2]]; }), orgs.length ? orgs[0][1] : 1, 'e', function (x) { return x[1] + ' <span class="dim">· ' + S.bytes(x[2]) + '</span>'; }) +
        chart('licenses across the archive', lics.map(function (x) { return [esc(x[0]), x[1]]; }), lics.length ? lics[0][1] : 1, 'i', function (x) { return S.num(x[1]); }) +
        chart('sizes, and how many are endangered', sizes, Math.max.apply(null, sizes.map(function (x) { return x[1]; })) || 1, 'v', function (x) { return x[1] + ' <span class="e">· ' + x[2] + ' ▲</span>'; }) +
        '</div>');
      if (of) T.line(o, '<span class="dim">openface counts ' + S.num(of.repos) + ' repos in all, models and datasets; these numbers cover the ' + S.num(ms.length) + ' models seed lists.</span>');
    });
  }
  function why(o) {
    return S.stats().catch(function () { return {}; }).then(function (j) {
      var of = j.openface;
      T.lines(o, ['an open model is a set of files. if every host that has them goes offline, the model is gone.', '']);
      var d = T.html(o, '<pre class="diag"></pre>');
      var nar = innerWidth < 700;
      var A = nar ? '  you ───── one host ─────▶ [ model ]' : '   you ──────────── one host ────────────▶ [ model ]',
        B = nar ? '                             <span class="x">✕ host gone</span>' : '                                             <span class="x">✕ host gone → weights gone</span>',
        C = nar ? '  you ◀─┬── peer ── peer ──┬─▶ anyone' : '   you ◀──┬─── peer ─── peer ─── peer ───┬──▶ anyone',
        D = nar ? '        └──── 10+ seeders ─┘ <span class="ok">● immortal</span>' : '          └───────── 10+ seeders ─────────┘   <span class="ok">● immortal</span>';
      var pos = [], k = 0; for (var i = 0; i < A.length; i++) if (A[i] === '─') pos.push(i);
      var posC = []; for (var q = 0; q < C.length; q++) if (C[q] === '─') posC.push(q);
      function frame() {
        var p = pos[k % pos.length], pc = posC[(k * 2) % posC.length], broken = Math.floor(k / pos.length) % 2 === 1;
        var a = broken ? esc(A).replace('one host', '<span class="x">✕ offline</span>') : esc(A.slice(0, p)) + '<span class="cr">●</span>' + esc(A.slice(p + 1));
        var c = esc(C.slice(0, pc)) + '<span class="cr">●</span>' + esc(C.slice(pc + 1));
        d.innerHTML = a + '\n' + (broken ? B : '') + '\n\n' + c + '\n' + D; k++;
      }
      frame(); if (!S.reduced) T.every(frame, 110);
      T.lines(o, ['', 'openface.co keeps a public archive of open models over bittorrent, where anyone can hold a copy and share it.',
        'openface counts a repo as immortal at 10 or more seeders.' + (of ? ' right now <span class="e">' + S.num(of.endangered) + ' of ' + S.num(of.endangered + of.vulnerable + of.immortal) + ' repos</span> have fewer than 3. <a target="_blank" rel="noopener" href="https://openface.co/api/v1/stats">check ↗</a>' : '')]);
    });
  }
  function howBoxes(o) {
    var labels = ['trade', 'fee', 'vault', 'node', 'seed', 'health'], SEG = 7;
    var L = [[], [], []], conn = [], segOf = [];
    function put(line, ch, box, extra) { L[line].push({ ch: ch, box: box, lab: extra === 'lab', conn: extra === 'conn' }); }
    labels.forEach(function (lb, k) {
      var w = lb.length + 2;
      put(0, '┌', k); for (var i = 0; i < w; i++) put(0, '─', k); put(0, '┐', k);
      put(1, '│', k); put(1, ' ', k, 'lab'); for (var j = 0; j < lb.length; j++) put(1, lb[j], k, 'lab'); put(1, ' ', k, 'lab'); put(1, '│', k);
      put(2, '└', k); for (var q = 0; q < w; q++) put(2, '─', k); put(2, '┘', k);
      if (k < labels.length - 1) for (var c = 0; c < SEG; c++) { put(0, ' ', -1); put(2, ' ', -1); conn.push(L[1].length); segOf.push(k); put(1, '━', -1, 'conn'); }
    });
    var N = conn.length, P = [0, Math.round(N / 3), Math.round(2 * N / 3)], hit = labels.map(function () { return 0; }), t = 0;
    var pre = T.html(o, '<pre class="pipe big"></pre>');
    function line(cells, on) {
      var h = '', cur = -2;
      cells.forEach(function (c, i) {
        if (c.box !== cur) { if (cur >= 0) h += '</span>'; if (c.box >= 0) h += '<span class="bx' + (hit[c.box] > 0 ? ' on' : '') + '">'; cur = c.box; }
        if (c.lab) { if (!cells[i - 1].lab) h += '<span class="st">'; h += c.ch; if (!cells[i + 1].lab) h += '</span>'; }
        else if (c.conn) h += on[i] ? '<span class="pk">■</span>' : '━';
        else h += c.ch;
      });
      if (cur >= 0) h += '</span>';
      return h;
    }
    function frame() {
      t++; var on = {};
      P.forEach(function (off) { var pos = (off + t) % N; on[conn[pos]] = 1; var k = segOf[pos]; if (pos === N - 1 || segOf[pos + 1] !== k) hit[k + 1] = 7; if (pos === 0) hit[0] = 7; });
      pre.innerHTML = line(L[0], {}) + '\n' + line(L[1], on) + '\n' + line(L[2], {});
      hit = hit.map(function (x) { return Math.max(0, x - 1); });
    }
    frame(); if (!S.reduced) T.every(frame, 85);
  }
  function how(o) {
    if (innerWidth >= 1100) return howSteps(o, howBoxes(o));
    var labels = ['trade', 'fee', 'vault', 'node', 'seed', 'health'], SEG = innerWidth < 480 ? 2 : innerWidth < 760 ? 4 : 9;
    var cells = [{ ch: ' ' }], connIdx = [], segOf = [];
    labels.forEach(function (l, k) {
      for (var i = 0; i < l.length; i++) cells.push({ ch: l[i], st: k });
      if (k < labels.length - 1) { cells.push({ ch: ' ' }); for (var j = 0; j < SEG; j++) { connIdx.push(cells.length); segOf.push(k); cells.push({ ch: '━', conn: true }); } cells.push({ ch: ' ' }); }
    });
    var L = connIdx.length, P = [0, Math.round(L / 3), Math.round(2 * L / 3)], hit = labels.map(function () { return 0; }), t = 0;
    var pre = T.html(o, '<pre class="pipe"></pre>');
    function frame() {
      t++; var on = {};
      P.forEach(function (off) { var pos = (off + t) % L; on[connIdx[pos]] = 1; var k = segOf[pos]; if (pos === L - 1 || segOf[pos + 1] !== k) hit[k + 1] = 6; if (pos === 0) hit[0] = 6; });
      var h = '';
      for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (c.st != null) { if (i === 0 || cells[i - 1].st !== c.st) h += '<span class="st' + (hit[c.st] > 0 ? ' on' : '') + '">'; h += c.ch; if (i + 1 >= cells.length || cells[i + 1].st !== c.st) h += '</span>'; }
        else h += c.conn ? (on[i] ? '<span class="pk">■</span>' : '━') : c.ch;
      }
      hit = hit.map(function (x) { return Math.max(0, x - 1); }); pre.innerHTML = h;
    }
    frame(); if (!S.reduced) T.every(frame, 95);
    howSteps(o);
  }
  function howSteps(o) {
    var r = function (n, a, b) { return '<span class="dim">' + n + '</span> <span class="hi">' + a.padEnd(7) + '</span> ' + b; };
    T.lines(o, ['',
      r('01', 'trade', 'your coin trades on the launchpad like any other coin.'),
      r('02', 'fee', 'the launchpad\'s own fee sharing sends 100% of the creator fee on.'),
      r('03', 'vault', 'it lands in the coin\'s own vault, derived from the studio wallet and the mint. <a href="#" data-run="vault">vault &lt;mint&gt;</a> re-derives it.'),
      r('04', 'node', 'when the coin\'s balance covers 30 days of one more node, a server with a disk sized for the model starts.'),
      r('05', 'seed', 'the node runs openface\'s cli: it pulls the whole model and keeps sharing it. <a href="#" data-run="cloudinit">see what it runs</a>'),
      r('06', 'health', 'each node is one more seeder. at 10 or more, openface counts the model immortal.')]);
  }
  function ladder(o) {
    var rows = [
      ['▲', 'e', 'endangered', '<3', 'fewer than three seeders online. openface\'s lowest tier.'],
      ['◆', 'v', 'vulnerable', '3-9', 'three to nine seeders online.'],
      ['●', 'i', 'immortal', '10+', 'ten or more seeders: openface\'s top tier. ten seed nodes from one coin get a model here on their own.'],
    ];
    var box = T.html(o, '<div class="ladder">' + rows.map(function (r) { return '<div class="r"><span class="' + r[1] + '">' + r[0] + '</span><span class="t ' + r[1] + '">' + r[2] + '</span><span class="w dim">' + r[3] + '</span><span class="dim">' + r[4] + '</span></div>'; }).join('') + '</div>');
    var climb = T.line(o, '', 'dim'), k = 0, rs = $$('.r', box), W = innerWidth < 700 ? 16 : 40;
    function f() { rs.forEach(function (x, i) { x.classList.toggle('on', i === k % 3); }); climb.innerHTML = 'climb <span class="bar i">' + S.blocks(Math.round(((k % 3) + 1) / 3 * W), W) + '</span>'; k++; }
    f(); if (!S.reduced) T.every(f, 1500);
  }
  function coinsTable(list) {
    return '<div class="tw"><table class="tt"><thead><tr><th>coin</th><th>model</th><th>health</th><th class="seedcol hide-s">full seeders</th><th class="num">nodes</th><th class="num">vault</th><th class="hide-s">fees</th></tr></thead><tbody>' +
      list.map(function (c) {
        var h = c.health || {};
        return '<tr class="row" data-href="/coin/' + c.mint + '"><td><img src="/api/img/' + c.mint + '" alt="" width="16" height="16" loading="lazy" style="vertical-align:-3px;border:1px solid var(--ln2);margin-right:6px"><span class="cr">$' + esc(c.symbol) + '</span></td><td class="mid">' + S.idHtml(c.model.id) + '</td><td>' + (h.health ? S.hchip(h.health) : '<span class="dim">—</span>') + '</td>' +
          '<td class="seedcol hide-s">' + (h.full == null ? '<span class="dim">—</span>' : S.seedBar(h.full) + ' <span class="dim">' + h.full + '</span>') + '</td><td class="num">' + c.nodes + '</td><td class="num">' + S.eur(c.balanceEur) + '</td><td class="hide-s">' + (c.wired ? '<span class="gg">● wired</span>' : '<span class="co">○ not wired</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function wireCoinRows(root) { root.addEventListener('click', function (e) { var tr = e.target.closest('tr.row[data-href]'); if (tr && !e.target.closest('a,button')) T.go(tr.getAttribute('data-href')); }); }
  function emptyCoins(o, big) {
    if (big) T.html(o, '<div class="empty"><pre>' + esc(sprout()) + '</pre></div>');
    T.lines(o, ['no coins yet. every model in the archive is still waiting for its first coin.']);
    T.html(o, '<div class="gap"></div><div class="acts"><a class="b g" href="/launch">adopt the first model</a><a class="b" href="/archive">browse the archive</a></div>');
  }
  function coinsMini(o) {
    return S.coins().then(function (cs) {
      if (!cs.length) return emptyCoins(o, false);
      var w = T.html(o, coinsTable(cs.slice(0, 6))); wireCoinRows(w);
      T.html(o, '<div class="gap"></div><div class="acts"><a class="b" href="/coins">all coins</a></div>');
    });
  }
  var KIND = { adopt: 'gg', fee: 'cr', start: 'gg', stop: 'co', health: 'bl', beat: 'dim', withdraw: 'am', unwired: 'co' };
  function evLine(e, nw) { return '<div class="ev' + (nw ? ' new' : '') + '"><span class="t">' + S.hms(e.t) + '</span><span class="k ' + (KIND[e.kind] || '') + '">' + esc(e.kind) + '</span><span>' + (e.mint ? '<a href="/coin/' + e.mint + '">' + esc(e.text) + '</a>' : esc(e.text)) + '</span></div>'; }
  function log(o, live, mint) {
    var box = T.html(o, '<div class="evs"></div>'), seen = {}, first = true;
    function load() {
      return S.api('events').then(function (j) {
        var it = (j.items || []).filter(function (e) { return !mint || e.mint === mint; });
        if (!it.length) {
          if (!first) return;
          first = false;
          if (mint) { box.innerHTML = '<div class="l dim">nothing yet. fees, nodes and health changes for this coin show up here.</div>'; return; }
          return S.stats().then(function (s) {
            var of = s.openface || {};
            box.innerHTML = '<div class="ev"><span class="t">' + S.hms(Date.now()) + '</span><span class="k">archive</span><span>' + (s.openface ? S.num(of.endangered) + ' models endangered · ' + S.num(of.seeders) + ' seeders online' : 'openface.co is not answering') + '</span></div>' +
              '<div class="ev"><span class="t">' + S.hms(Date.now()) + '</span><span class="k">seed</span><span class="dim">no coins yet. the first adoption, fee and node show up here.</span></div>';
          });
        }
        box.innerHTML = it.slice(0, mint ? 30 : 14).map(function (e) { var k = e.t + e.text, nw = !first && !seen[k]; seen[k] = 1; return evLine(e, nw); }).join('');
        first = false;
      });
    }
    var p = load();
    if (live) T.every(load, 20000);
    return p;
  }
  function footer(o) {
    T.lines(o, ['<span class="bl">x/</span>        <a target="_blank" rel="noopener" href="https://x.com/seeditfun">x.com/seeditfun ↗</a>',
      '<span class="bl">code/</span>     <a target="_blank" rel="noopener" href="https://github.com/madii506/seed">github.com/madii506/seed ↗</a>',
      '<span class="bl">archive/</span>  <a target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a>',
      '<span class="bl">docs/</span>     <a href="/docs">man seed</a> <span class="dim">· every rule, every source, how to verify</span>']);
  }

  V.home = function (ctx) {
    var o = ctx.out, g = ctx.gen;
    motd(o, g);
    var seq = [
      ['seed map', function (x) { return map(x, g); }, 6], ['seed insights', insights, 12], ['seed status', status, 8], ['seed top --endangered', function (x) { return top(x, 8); }, 12], ['seed why', why, 11], ['seed how', how, 9],
      ['seed ladder', ladder, 6], ['seed coins', coinsMini, 4], ['tail -f /var/log/seed', function (x) { return log(x, true); }, 5], ['ls ~/links', footer, 4]
    ];
    var chain = S.sleep(S.reduced ? 0 : 1500);
    seq.forEach(function (s) {
      var b = T.block(s[0], { lazy: true });
      b.out.style.minHeight = (s[2] * 1.55) + 'em';
      S.whenSeen(b.el, function () {
        chain = chain.then(function () {
          if (!T.alive(g)) return;
          return T.wake(b, function (out) { var r = s[1](out); out.style.minHeight = ''; return r; }).then(function () { return S.sleep(140); });
        });
      });
    });
  };

  // ------------------------------------------------------------ archive
  V.archive = function (ctx) {
    var o = ctx.out, F = { h: 'all', s: 'any', x: 'all', o: 'risk', q: ctx.args.join(' ') }, SHOW = 50, ALL = [];
    var RANK = { endangered: 0, vulnerable: 1, immortal: 2 };
    var head = T.line(o, '<span class="cmt">reading openface.co…</span>');
    T.html(o, '<div class="tg" id="fH"><span class="lb">health</span><button class="b on" data-v="all">all</button><button class="b" data-v="endangered">endangered</button><button class="b" data-v="vulnerable">vulnerable</button><button class="b" data-v="immortal">immortal</button></div>');
    T.html(o, '<div class="tg fx" id="fS"><span class="lb">size  </span><button class="b on" data-v="any">any</button><button class="b" data-v="s">&lt;10 GB</button><button class="b" data-v="m">10-100 GB</button><button class="b" data-v="l">100-500 GB</button><button class="b" data-v="x">500 GB+</button></div>');
    T.html(o, '<div class="tg fx" id="fX"><span class="lb">show  </span><button class="b on" data-v="all">all</button><button class="b" data-v="open">no coin</button><button class="b" data-v="coin">has a coin</button><button class="b" data-v="chat">can talk ✦</button></div>');
    T.html(o, '<div class="tg fx" id="fO"><span class="lb">sort  </span><button class="b on" data-v="risk">most at risk</button><button class="b" data-v="big">biggest</button><button class="b" data-v="small">smallest</button><button class="b" data-v="seeded">most seeded</button><button class="b" data-v="name">name</button></div>');
    T.html(o, '<div class="gap"></div><div class="acts"><div class="grep" style="flex:1"><span>grep ›</span><input class="in" id="aq" placeholder="model, org or license" autocomplete="off" spellcheck="false"></div><span class="dim" id="aShown"></span><button class="b mobonly" id="aF">more filters</button></div><div class="gap"></div>');
    var tw = T.html(o, '<div class="tw"><table class="tt"><thead><tr><th><span class="hide-s">health</span></th><th class="srt" data-o="name">model</th><th class="num srt" data-o="size">size ↕</th><th class="seedcol srt on" data-o="risk"><span class="hide-s">full seeders</span><span class="ms">full</span></th><th class="num hide-s srt" data-o="seeded">peers</th><th class="hide-s">license</th><th class="act">coin</th></tr></thead><tbody></tbody></table></div>');
    var tb = tw.querySelector('tbody'); wireRows(tb, 7);
    tw.querySelector('thead').addEventListener('click', function (e) {
      var th = e.target.closest('th.srt'); if (!th) return;
      var k = th.getAttribute('data-o'); F.o = k === 'size' ? (F.o === 'big' ? 'small' : 'big') : k;
      $$('th.srt', tw).forEach(function (x) { x.classList.toggle('on', x === th); });
      $$('#fO button', o).forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === F.o); });
      SHOW = 50; paint();
    });
    var more = T.html(o, '<div class="acts" style="margin-top:10px"><button class="b" id="aMore" hidden>show 50 more</button><span class="dim" id="aFoot"></span></div>');
    $('#aq', o).value = F.q;
    function list() {
      var q = F.q.toLowerCase();
      return ALL.filter(function (m) {
        if (F.h !== 'all' && m.health !== F.h) return false;
        var gb = m.size / 1e9;
        if (F.s === 's' && gb >= 10) return false; if (F.s === 'm' && (gb < 10 || gb >= 100)) return false;
        if (F.s === 'l' && (gb < 100 || gb >= 500)) return false; if (F.s === 'x' && gb < 500) return false;
        if (F.x === 'open' && m.coin) return false; if (F.x === 'coin' && !m.coin) return false; if (F.x === 'chat' && !m.chat) return false;
        return !q || m.id.toLowerCase().indexOf(q) >= 0 || (m.license || '').toLowerCase().indexOf(q) >= 0;
      }).sort({
        risk: function (a, b) { return RANK[a.health] - RANK[b.health] || a.full - b.full || b.size - a.size; },
        big: function (a, b) { return b.size - a.size; }, small: function (a, b) { return a.size - b.size; },
        seeded: function (a, b) { return b.seeders - a.seeders; }, name: function (a, b) { return a.id.localeCompare(b.id); }
      }[F.o]);
    }
    function paint() {
      var r = list();
      $('#aShown', o).textContent = r.length + ' of ' + ALL.length + ' shown';
      tb.innerHTML = r.slice(0, SHOW).map(function (m) { return mrow(m, 7); }).join('') || '<tr><td colspan="7" class="dim">no model matches. try fewer filters.</td></tr>';
      $('#aMore', o).hidden = r.length <= SHOW;
      $('#aFoot', o).textContent = r.length > SHOW ? 'showing ' + SHOW + ' of ' + r.length : '';
      if (!S.reduced) $$('tr.row', tb).slice(0, 30).forEach(function (tr, i) { tr.classList.add('in-a'); tr.style.animationDelay = (i * 16) + 'ms'; });
      var exact = F.q && r.find(function (m) { return m.id.toLowerCase() === F.q.toLowerCase(); });
      if (exact) { var tr = $$('tr.row', tb).find(function (x) { return x.getAttribute('data-id') === exact.id; }); if (tr) tr.click(); }
    }
    [['fH', 'h'], ['fS', 's'], ['fX', 'x'], ['fO', 'o']].forEach(function (p) {
      $('#' + p[0], o).addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; $$('#' + p[0] + ' button', o).forEach(function (x) { x.classList.toggle('on', x === b); }); F[p[1]] = b.getAttribute('data-v'); SHOW = 50; paint(); });
    });
    var tm; $('#aq', o).addEventListener('input', function (e) { clearTimeout(tm); tm = setTimeout(function () { F.q = e.target.value.trim(); SHOW = 50; paint(); history.replaceState(null, '', '/archive' + (F.q ? '?q=' + enc(F.q) : '')); }, 140); });
    $('#aMore', o).addEventListener('click', function () { SHOW += 50; paint(); });
    $('#aF', o).addEventListener('click', function () { var on = !$('#fS', o).classList.contains('on'); $$('.fx', o).forEach(function (x) { x.classList.toggle('on', on); }); this.textContent = on ? 'fewer filters' : 'more filters'; });
    return S.models().then(function (ms) {
      ALL = ms;
      var c = { endangered: 0, vulnerable: 0, immortal: 0 }, coin = 0, chat = 0;
      ms.forEach(function (m) { c[m.health]++; if (m.coin) coin++; if (m.chat) chat++; });
      head.innerHTML = '<span class="cmt">openface.co · ' + ms.length + ' models · <span class="e">▲ ' + c.endangered + '</span> <span class="v">◆ ' + c.vulnerable + '</span> <span class="i">● ' + c.immortal + '</span> · ' + coin + ' with a coin · ' + chat + ' can talk ✦ · read ' + S.hms(Date.now()) + ' utc</span>';
      paint();
    }).catch(function () { tb.innerHTML = '<tr><td colspan="7" class="co">openface.co did not answer. try again in a minute.</td></tr>'; });
  };

  // ------------------------------------------------------------ one model: its own page
  V.model = function (ctx) {
    var o = ctx.out, g = ctx.gen, want = ctx.args.join(' ').trim();
    if (!want) { T.line(o, '<span class="dim">usage:</span> model &lt;org/model&gt; <span class="dim">· or press ctrl+k and type a name</span>'); return top(o, 8); }
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading ' + esc(want) + ' from openface.co');
    return S.models().then(function (ms) {
      var w = want.toLowerCase(), m = ms.find(function (x) { return x.id.toLowerCase() === w; }) || ms.find(function (x) { return x.id.toLowerCase().indexOf(w) >= 0; }) || ms.find(function (x) { return S.splitId(x.id)[1].toLowerCase().indexOf(w) >= 0; });
      if (!m) throw new Error('no model matching ' + want + ' in the archive. try: archive ' + want);
      return Promise.all([S.api('model', { id: m.id }), ms]);
    }).then(function (r) {
      stop(); l0.remove(); if (!T.alive(g)) return;
      var d = r[0], ms = r[1], org = S.splitId(d.id)[0], name = S.splitId(d.id)[1], sl = d.slices;
      if (location.pathname !== '/model/' + d.id) history.replaceState(null, '', '/model/' + d.id);
      T.cwd('~/archive/' + name.toLowerCase());
      T.html(o, '<div class="mh"><div class="mh-t"><span class="org">' + esc(org) + ' /</span>' + esc(name) + '</div>' +
        '<div>' + S.hchip(d.health) + ' <span class="dim">·</span> ' + d.seeders + ' seeder' + (d.seeders === 1 ? '' : 's') + ' online (' + d.full + ' full, ' + d.partial + ' partial) <span class="dim">·</span> ' + S.bytes(d.size) + ' <span class="dim">·</span> ' + d.files + ' files <span class="dim">·</span> ' + esc(d.license) + (d.verifiedOrg ? ' <span class="dim">·</span> <span class="gg">verified org</span>' : '') + '</div>' +
        '<div class="gap"></div><div class="acts">' + (d.coin ? '<a class="b g" href="/coin/' + d.coin.mint + '">open $' + esc(d.coin.symbol) + '</a>' : '<a class="b g" href="/launch?model=' + enc(d.id) + '">adopt with a coin</a>') +
        (d.chat ? '<a class="b" href="/chat?model=' + enc(d.id) + '">talk to it</a>' : '') + '<button class="b" data-copy="' + esc(d.pull) + '">copy the pull command</button>' +
        (d.upstream ? '<a class="b" target="_blank" rel="noopener" href="' + esc(d.upstream) + '">upstream ↗</a>' : '') + '<a class="b" target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a></div></div>');
      // one square per slice, or per a few slices when a model has more slices than fit
      var stot = sl ? Math.max(0, Number(sl.total) || 0) : 0, scov = sl ? Math.min(stot, Math.max(0, Number(sl.covered) || 0)) : 0;
      var per = Math.max(1, Math.ceil(stot / (innerWidth < 700 ? 120 : 320))), total = Math.ceil(stot / per), cov = scov ? Math.min(total, Math.max(1, Math.round(scov / per))) : 0, cells = '';
      for (var i = 0; i < total; i++) cells += '<i' + (i < cov ? ' class="on"' : '') + '></i>';
      var grid = T.html(o, '<div class="grid2"></div>');
      grid.innerHTML = pane('swarm', '<a target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a>',
          '<div class="kv">' + kv('seeders', d.seeders + ' online · ' + d.full + ' full · ' + d.partial + ' partial') +
          kv('tier', S.hchip(d.health) + ' <span class="dim">· ' + (d.seeders >= 10 ? 'immortal' : 'immortal at 10 seeders: ' + (10 - d.seeders) + ' more') + '</span>') +
          kv('toward 10', S.seedBar(d.seeders)) + kv('coverage', (d.coverage != null ? d.coverage + '%' : '—') + (sl ? ' <span class="dim">· ' + sl.covered + ' of ' + sl.total + ' slices of ' + S.bytes(sl.size) + ' have a seeder</span>' : '')) + '</div>' +
          (total ? '<div class="slices">' + cells + '</div><div class="note">one square per ' + (per === 1 ? 'slice' : per + ' slices') + '; the lit share is the share of slices at least one seeder has. the count is openface\'s, the order is not.</div>' : '')) +
        pane('files', 'how to fetch it',
          '<div class="kv">' + kv('size', S.bytes(d.size) + ' · ' + d.files + ' files') + kv('revision', esc(S.short(d.revision, 12, 6) || '—')) +
          kv('infohash', d.infohash ? '<span class="copy" data-copy="' + esc(d.infohash) + '">' + esc(S.short(d.infohash, 14, 8)) + '</span>' : '—') +
          kv('magnet', d.magnet ? '<span class="copy" data-copy="' + esc(d.magnet) + '">copy the magnet link</span>' : '—') +
          kv('webseeds', (d.webseeds || []).length ? d.webseeds.map(function (w) { return '<span class="copy" data-copy="' + esc(w) + '">' + esc(S.short(w.replace(/^https?:\/\//, ''), 26, 10)) + '</span>'; }).join('<br>') : '—') +
          kv('trackers', (d.trackers || []).length ? d.trackers.map(esc).join('<br>') : '—') + '</div>');
      var g2 = T.html(o, '<div class="grid2"></div>');
      g2.innerHTML = pane('seed it yourself', 'openface\'s cli', '<div class="l"><span class="dim"># install, then pull and keep seeding. every full copy counts.</span>\n<span class="gg copy" data-copy="curl -fsSL https://openface.co/install.sh | sh">curl -fsSL https://openface.co/install.sh | sh</span>\n<span class="gg copy" data-copy="' + esc(d.pull) + '">' + esc(d.pull) + '</span></div>') +
        pane('security', 'openface.co', '<div class="kv">' + kv('scan', esc(d.security || '—') + (d.securityNotes ? ' <span class="dim">· ' + esc(d.securityNotes) + '</span>' : '')) + kv('witnesses', d.witnesses + ' signed attestation' + (d.witnesses === 1 ? '' : 's')) + kv('tags', (d.tags || []).length ? d.tags.map(esc).join(' · ') : '—') + kv('updated', d.updated ? S.ago(Date.parse(d.updated)) : '—') + '</div>');
      var same = ms.filter(function (x) { return S.splitId(x.id)[0] === org && x.id !== d.id; }).sort(function (a, b) { return b.size - a.size; }).slice(0, 8);
      if (same.length) {
        var sp = T.html(o, pane('more from ' + esc(org), same.length + ' shown', '<div class="tw"><table class="tt"><tbody>' + same.map(function (x) { return '<tr class="row" data-href="/model/' + esc(x.id) + '"><td>' + S.hchip(x.health) + '</td><td class="mid">' + S.idHtml(x.id) + '</td><td class="num">' + S.bytes(x.size) + '</td><td class="seedcol">' + S.seedBar(x.seeders) + ' <span class="dim">' + x.seeders + '</span></td><td class="act">' + adopt(x) + '</td></tr>'; }).join('') + '</tbody></table></div>'));
        wireCoinRows(sp);
      }
      T.html(o, pane('verify', 'every number above', '<div class="kv">' + kv('openface', '<a target="_blank" rel="noopener" href="https://openface.co/api/v1/repos/model/' + esc(d.id) + '">openface.co/api/v1/repos/model/' + esc(d.id) + ' ↗</a>') +
        kv('seed', '<a target="_blank" rel="noopener" href="/api/seed?a=model&id=' + enc(d.id) + '">/api/seed?a=model ↗</a>') + (d.upstream ? kv('upstream', '<a target="_blank" rel="noopener" href="' + esc(d.upstream) + '">' + esc(d.upstream.replace(/^https?:\/\//, '')) + ' ↗</a>') : '') + '</div>'));
    }).catch(function (e) { stop(); l0.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  };

  // ------------------------------------------------------------ coins
  V.coins = function (ctx) {
    var o = ctx.out;
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading the coins');
    return S.coins().then(function (cs) {
      stop(); l0.remove();
      if (!cs.length) return emptyCoins(o, true);
      var sort = 'new';
      T.line(o, '<span class="cmt">' + cs.length + ' coin' + (cs.length === 1 ? '' : 's') + ' · each keeps one model alive · click a row to open it</span>');
      T.html(o, '<div class="tg" id="cS"><span class="lb">sort</span><button class="b on" data-v="new">newest</button><button class="b" data-v="vault">biggest vault</button><button class="b" data-v="nodes">most nodes</button><button class="b" data-v="risk">model most at risk</button></div><div class="gap"></div>');
      var host = T.html(o, '<div></div>'); wireCoinRows(host);
      function paint() {
        var r = cs.slice().sort({ new: function (a, b) { return (b.created || 0) - (a.created || 0); }, vault: function (a, b) { return b.balanceEur - a.balanceEur; }, nodes: function (a, b) { return b.nodes - a.nodes; }, risk: function (a, b) { return ((a.health || {}).full || 0) - ((b.health || {}).full || 0); } }[sort]);
        host.innerHTML = coinsTable(r);
      }
      $('#cS', o).addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; $$('#cS button', o).forEach(function (x) { x.classList.toggle('on', x === b); }); sort = b.getAttribute('data-v'); paint(); });
      paint();
    });
  };

  // a node's state comes only from its own check-ins: disk used against the model's size
  function nodeState(n, size) {
    if (n.stopped) return '<span class="dim">stopped · ' + esc(n.reason || '') + '</span>';
    if (!n.lastBeat) return '<span class="dim">◌ starting · no check-in yet</span>';
    if (!n.up) return '<span class="co">○ service down at last check-in</span>';
    var pct = size ? Math.min(100, Math.floor((n.usedBytes || 0) / size * 100)) : 0;
    return pct >= 98 ? '<span class="gg">● seeding</span>' : '<span class="am">◌ pulling ' + pct + '%</span>';
  }

  // ------------------------------------------------------------ one coin
  V.coin = function (ctx) {
    var o = ctx.out, a = ctx.args[0], g = ctx.gen;
    if (!a) { T.line(o, '<span class="dim">usage:</span> coin &lt;$TICKER|mint&gt;'); return V.coins(ctx); }
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading the coin');
    var mintP = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) ? Promise.resolve(a) : S.coins().then(function (cs) {
      var q = a.replace(/^\$/, '').toLowerCase(), c = cs.find(function (x) { return x.symbol.toLowerCase() === q; });
      if (!c) throw new Error('no coin called $' + a.replace(/^\$/, '').toUpperCase() + '. type coins to see them all');
      return c.mint;
    });
    return mintP.then(function (mint) { return S.api('coin', { mint: mint }); }).then(function (c) {
      stop(); l0.remove(); if (!T.alive(g)) return;
      if (location.pathname !== '/coin/' + c.mint) history.replaceState(null, '', '/coin/' + c.mint);
      T.cwd('~/coins/$' + c.symbol);
      render(c);
    }).catch(function (e) { stop(); l0.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });

    function render(c) {
      var h = c.health || {}, ch = c.chain || {}, plan = c.plan || {}, led = c.ledger || {};
      var wired = ch.wired != null ? ch.wired : c.wired;
      var share = 'https://x.com/intent/tweet?text=' + enc('$' + c.symbol + ' keeps ' + c.model.id + ' alive. every trade pays servers that seed its weights.') + '&url=' + enc(location.origin + '/coin/' + c.mint);
      T.html(o, '<div class="chd"><img src="' + esc(c.logo) + '" alt="$' + esc(c.symbol) + ' logo"><div>' +
        '<div><span class="sym">$' + esc(c.symbol) + '</span> <span class="hi">' + esc(c.name) + '</span></div>' +
        '<div>keeps <a href="/archive?q=' + enc(c.model.id) + '">' + esc(c.model.id) + '</a> alive <span class="dim">· launched ' + S.ymd(c.created) + ' by</span> <span class="copy" data-copy="' + esc(c.creator) + '">' + esc(S.short(c.creator, 4, 4)) + '</span></div>' +
        '<div>' + (wired ? '<span class="gg">● live</span> <span class="dim">· 100% of the creator fee goes to its vault</span>' : '<span class="co">○ fees not routed to the vault</span> <span class="dim">· nothing new gets seeded until they are</span>') + '</div>' +
        '<div><span class="dim">ca</span> <span class="copy brk" data-copy="' + esc(c.mint) + '">' + esc(c.mint) + '</span></div>' +
        '<div class="gap"></div><div class="acts"><a class="b g" target="_blank" rel="noopener" href="https://pump.fun/coin/' + esc(c.mint) + '">trade on the launchpad ↗</a><a class="b" target="_blank" rel="noopener" href="' + share + '">share on x ↗</a>' + (c.chat ? '<a class="b" href="/chat?model=' + enc(c.model.id) + '">talk to its model</a>' : '') + '<a class="b" target="_blank" rel="noopener" href="https://solscan.io/token/' + esc(c.mint) + '">solscan ↗</a></div>' +
        '</div></div>');
      var mk = T.line(o, '<span class="mk">market · reading jupiter…</span>');
      S.api('market', { mint: c.mint }).then(function (j) {
        if (!j.listed) { mk.innerHTML = '<span class="mk">market · not listed on jupiter yet</span>'; return; }
        mk.innerHTML = '<span class="mk">price <b>' + S.usd(j.usdPrice) + '</b> · mcap <b>' + S.usd(j.mcap) + '</b>' + (j.holders != null ? ' · holders <b>' + S.num(j.holders) + '</b>' : '') +
          (j.change24h != null ? ' · 24h <b class="' + (j.change24h >= 0 ? 'gg' : 'co') + '">' + (j.change24h >= 0 ? '+' : '') + Number(j.change24h).toFixed(1) + '%</b>' : '') + (j.volume24h ? ' · volume 24h <b>' + S.usd(j.volume24h) + '</b>' : '') +
          ' · <a target="_blank" rel="noopener" href="https://jup.ag/tokens/' + esc(c.mint) + '">jupiter ↗</a> <span class="dim2">read ' + S.hms(j.at) + '</span></span>';
      }).catch(function () { mk.innerHTML = '<span class="mk">market · jupiter did not answer</span>'; });
      if (c.description) T.line(o, '<span class="dim">' + esc(c.description) + '</span>');
      var hist = (c.history || []).slice(-96), spark = hist.length > 1 ? S.spark(hist.map(function (x) { return x[1]; }), innerWidth < 700 ? 26 : 48) : '';
      var monthly = plan.monthlyEur, bal = led.balanceEur || 0, alive = (c.nodeList || []).filter(function (n) { return !n.stopped; });
      var burn = alive.reduce(function (s, n) { return s + (n.monthlyEur || 0); }, 0);
      var runway = burn > 0 ? Math.max(0, bal / burn * 30) : null;
      var grid = T.html(o, '<div class="grid2"></div>');
      grid.innerHTML = pane('model', '<a target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a>',
        '<div>' + (h.health ? S.hchip(h.health) : '<span class="dim">health not read yet</span>') + (h.seeders == null ? '' : ' <span class="dim">·</span> ' + h.seeders + ' seeder' + (h.seeders === 1 ? '' : 's') + ' online, ' + h.full + ' full') + '</div>' +
        '<div class="meterbig">' + S.seedBar(h.seeders || 0) + ' <span class="dim">' + (h.seeders == null ? '' : h.seeders >= 10 ? 'immortal tier' : 'immortal at 10 seeders: ' + (10 - h.seeders) + ' more') + '</span></div>' +
        (spark ? '<div><span class="dim">seeders, hourly</span>  <span class="spark">' + spark + '</span></div>' : hist.length === 1 ? '<div class="dim">first reading ' + S.ago(hist[0][0]) + '. the chart fills in hour by hour.</div>' : '<div class="dim">the health history starts with the engine\'s first tick.</div>') +
        '<div class="gap"></div><div class="acts"><a class="b" href="/model/' + esc(c.model.id) + '">the model\'s page</a><span class="dim">' + S.bytes(c.model.size) + ' · ' + esc(c.model.license || '') + '</span></div>') +
        pane('vault', '<a target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(c.vault) + '">solscan ↗</a>',
          '<div class="kv">' + kv('on chain', ch.vaultSol != null ? S.sol(ch.vaultSol) : '<span class="dim">—</span>') +
          kv('waiting', ch.pendingSol != null ? S.sol(ch.pendingSol) + (ch.pendingSol > 0 ? ' <button class="b" id="feedB">move it to the vault</button>' : '') : '<span class="dim">—</span>') +
          kv('earned', S.eur(led.earnedEur) + ' <span class="dim">in fees</span>') + kv('spent', S.eur(led.spentEur) + ' <span class="dim">on nodes</span>') +
          kv('left', '<span class="hi">' + S.eur(bal) + '</span>' + (runway != null ? ' <span class="dim">· about ' + Math.floor(runway) + ' days at ' + S.eur(burn) + '/month</span>' : '')) +
          kv('address', '<span class="copy" data-copy="' + esc(c.vault) + '">' + esc(S.short(c.vault, 6, 6)) + '</span>') + '</div>' +
          '<div class="note">the vault is derived from the studio wallet and this mint: check it with <a href="#" data-run="vault ' + esc(c.mint) + '">vault</a>. only the studio wallet can move it. the engine\'s rule is to take only what this coin\'s nodes cost, and every withdrawal is a public transaction in the log.</div>');
      var fb = $('#feedB', grid); if (fb) fb.addEventListener('click', function () { runTx(fb.closest('.pane'), 'move the waiting fees', function () { return S.api('feed', null, { mint: c.mint, wallet: MW.address }); }).then(function () { S.forget('coins'); T.later(function () { T.exec('seed coin ' + c.mint, { typed: false, push: false }); }, 1800); }).catch(function () {}); });
      var nodes = c.nodeList || [];
      var nh = nodes.length ? '<div class="tw"><table class="tt"><thead><tr><th>node</th><th>where</th><th>type</th><th class="num">disk</th><th>started</th><th>last beat</th><th class="num">€/month</th><th>state</th></tr></thead><tbody>' + nodes.slice().reverse().map(function (n) {
        return '<tr><td class="hi">' + esc(n.name) + '</td><td>' + esc(n.location) + '</td><td class="dim">' + esc(n.type) + '</td><td class="num">' + n.volGb + ' GB</td><td class="dim">' + S.ago(n.started) + '</td><td class="dim">' + (n.lastBeat ? S.ago(n.lastBeat) : 'not yet') + '</td><td class="num">' + S.eur(n.monthlyEur) + '</td><td>' + nodeState(n, c.model.size) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
        : '<div class="l">no node yet.' + (monthly ? ' one node for this model costs about <span class="hi">' + S.eur(monthly) + '/month</span> (' + esc(plan.location || '') + ', ' + plan.volGb + ' GB disk). it starts when the vault can prepay 30 days.' : ' a node starts when the vault can prepay 30 days of one server.') + '</div>' +
          (plan.engine === 'off' ? '<div class="note">the engine is off right now: ' + esc(S.reason(plan.reason)) + '.</div>' : '');
      T.html(o, pane('nodes', alive.length + ' running · up to 10', nh));
      var acts = T.html(o, pane('fee split', wired ? '<span class="gg">wired</span>' : '<span class="co">not wired</span>',
        '<div class="l">' + (wired ? '100% of the creator fee goes to this coin\'s vault. the creator is still the admin of the split; if it ever points elsewhere, no new nodes start and the running ones stop when the vault runs dry.' : 'the fee split does not point at the vault. until it does, this coin earns nothing for its model.') + '</div>' +
        (!wired ? '<div class="gap"></div><div class="acts" id="wireA"></div>' : '')));
      var wa = $('#wireA', acts);
      function paintWire() {
        if (!wa) return;
        var me = window.MW && MW.address;
        wa.innerHTML = me === c.creator ? '<button class="b g" id="wireB">route the fees to the vault</button>' : me ? '<span class="dim">only the creator (' + esc(S.short(c.creator, 4, 4)) + ') can route the fees.</span>' : '<button class="b" data-act="connect">connect the creator wallet</button>';
        var wb = $('#wireB', wa); if (wb) wb.addEventListener('click', function () { runTx(acts, 'route the fees', function () { return S.api('wire', null, { mint: c.mint, wallet: MW.address }); }).then(function () { T.later(function () { T.exec('seed coin ' + c.mint, { typed: false, push: false }); }, 1800); }).catch(function () {}); });
      }
      paintWire(); T.listen(document, 'wallet', paintWire);
      T.html(o, pane('verify', '<button class="b g" data-run="verify ' + esc(c.mint) + '">run verify</button>', '<div class="kv">' +
        kv('mint', S.solscan('token', c.mint, esc(c.mint))) + kv('vault', S.solscan('account', c.vault, esc(c.vault))) +
        (c.sharingConfig ? kv('fee config', S.solscan('account', c.sharingConfig, esc(c.sharingConfig))) : '') + kv('creator', S.solscan('account', c.creator, esc(c.creator))) +
        ((c.sigs || []).length ? kv('launch', c.sigs.map(function (s) { return S.solscan('tx', s); }).join(' · ')) : '') +
        kv('model', '<a target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a> <span class="dim">·</span> <a target="_blank" rel="noopener" href="/api/seed?a=model&id=' + enc(c.model.id) + '">/api/seed?a=model ↗</a>') +
        kv('this page', '<a target="_blank" rel="noopener" href="/api/seed?a=coin&mint=' + esc(c.mint) + '">/api/seed?a=coin ↗</a>') + '</div>'));
      var lg = T.html(o, pane('log', 'this coin', '<div></div>'));
      log(lg.lastElementChild, true, c.mint);
    }
  };

  // ------------------------------------------------------------ engine
  V.engine = function (ctx) {
    var o = ctx.out, g = ctx.gen;
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading the engine');
    return Promise.all([S.api('engine'), S.stats()]).then(function (r) {
      stop(); l0.remove(); if (!T.alive(g)) return;
      var e = r[0], st = r[1], sw = st.switches || {}, tot = e.totals || {};
      var dot = function (ok, a, b) { return ok ? '<span class="gg">● ' + a + '</span>' : '<span class="dim">○ ' + b + '</span>'; };
      T.html(o, '<div class="kv">' +
        kv('status', e.on ? '<span class="gg">● on</span>' : '<span class="co">○ off</span> <span class="dim">· ' + esc(S.reason(e.reason)) + '</span>') +
        kv('last tick', e.lastTick ? S.ago(e.lastTick) + (e.took ? ' <span class="dim">· took ' + (e.took / 1000).toFixed(1) + ' s</span>' : '') : '<span class="dim">no tick yet. the engine ticks every 10 minutes.</span>') +
        kv('switches', [dot(sw.store, 'storage', 'storage'), dot(sw.studio, 'studio wallet', 'studio wallet'), dot(sw.hetzner, 'servers', 'servers'), dot(sw.secret, 'node keys', 'node keys'), dot(sw.chat, 'chat', 'chat')].join('  ')) +
        kv('sol price', e.price ? '1 SOL = ' + S.eur(e.price.eur) + ' · $' + Number(e.price.usd).toFixed(2) + ' <span class="dim">(' + esc(e.price.src) + ', ' + S.ago(e.price.at) + ')</span>' : '<span class="dim">read on the first tick</span>') +
        kv('ledger', pl(tot.coins, 'coin') + ' · ' + S.num(tot.wired || 0) + ' wired · ' + pl(tot.nodes, 'node') + ' · ' + S.eur(tot.earnedEur || 0) + ' earned · ' + S.eur(tot.spentEur || 0) + ' spent') +
        (st.studio ? kv('studio', '<span class="copy" data-copy="' + esc(st.studio) + '">' + esc(S.short(st.studio, 6, 6)) + '</span> <a target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(st.studio) + '">solscan ↗</a>') : '') + '</div>');
      var up = T.html(o, pane('upstreams', '<a target="_blank" rel="noopener" href="/api/seed?a=health">/api/seed?a=health ↗</a>', '<div></div>'));
      doctor(up.lastElementChild);
      T.html(o, pane('rules', S.gh('api/seed.js', 'source: api/seed.js'), '<div class="l">' + [
        '<span class="gg">start</span>  a node starts when its coin\'s balance (fees earned − node costs) covers ' + e.prepayDays + ' days of one more node. one new node per coin per tick.',
        '<span class="gg">where</span>  falkenstein, nuremberg, helsinki, ashburn, hillsboro, singapore: the next node goes where the coin has the fewest.',
        '<span class="gg">cap  </span>  up to ' + e.nodeCap + ' nodes per coin, which puts a model in openface\'s immortal tier on their own. ' + e.maxNodes + ' across all of seed.',
        '<span class="gg">size </span>  the cheapest current x86 server with 2+ vCPU and 2+ GB of RAM. the disk is the model\'s size + 8% + 8 GB.',
        '<span class="gg">stop </span>  when a coin\'s balance reaches zero its newest node is deleted; the disk goes on a later tick.',
        '<span class="gg">cost </span>  each node costs its monthly price ÷ 730 per hour. the studio pays hetzner and withdraws what a coin\'s nodes cost from its vault; withdrawals are public.'
      ].join('\n') + '</div>'));
      var cat = e.catalog, locs = cat && cat.locations ? Object.keys(cat.locations) : [];
      T.html(o, pane('prices', '<a target="_blank" rel="noopener" href="https://www.hetzner.com/cloud">hetzner cloud ↗</a>' + (cat && cat.at ? ' · read ' + S.ago(cat.at) : ''),
        locs.length ? '<div class="tw"><table class="tt"><thead><tr><th>location</th><th>server</th><th class="num hide-s">vcpu</th><th class="num hide-s">ram</th><th class="num">€/month</th><th class="num">disk €/GB-month</th></tr></thead><tbody>' + locs.map(function (k) { var l = cat.locations[k]; return '<tr><td class="hi">' + esc(k) + '</td><td>' + esc(l.type) + '</td><td class="num hide-s">' + (l.cores || '—') + '</td><td class="num hide-s">' + (l.memory ? l.memory + ' GB' : '—') + '</td><td class="num">' + S.eur(l.monthly) + '</td><td class="num">€' + Number(cat.volumeGbMonth).toFixed(4) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
          '<div class="note">example: a 300 GB model needs a ' + Math.ceil(300 * 1.08 + 8) + ' GB disk, about ' + S.eur(Math.min.apply(null, locs.map(function (k) { return cat.locations[k].monthly; })) + Math.ceil(300 * 1.08 + 8) * cat.volumeGbMonth) + ' a month per node.</div>'
          : '<div class="l dim">prices appear here after the first tick with a server key. they are read from hetzner\'s own price list, never typed in by hand.</div>'));
      var nodesP = T.html(o, pane('nodes', S.num(e.maxNodes) + ' slots across seed', '<div class="rackw"></div><div class="l"></div>'));
      function rack(rows) {
        var n = e.maxNodes || 20, h = '';
        for (var i = 0; i < n; i++) {
          var x = rows[i];
          if (!x) { h += '<i>free</i>'; continue; }
          var nn = x[1], st = !nn.lastBeat ? 'idle' : !nn.up ? 'down' : (nn.usedBytes || 0) >= (x[0].model.size || 1) * 0.98 ? 'seeding' : '';
          h += '<i class="run ' + st + '" title="' + esc(nn.name + ' · $' + x[0].symbol + ' · ' + nn.location) + '">' + esc(nn.location) + '</i>';
        }
        return '<div class="rack">' + h + '</div><div class="note">' + rows.length + ' of ' + n + ' slots in use · <span class="gg">■</span> seeding · <span class="am">■</span> pulling · <span class="dim2">■</span> no check-in yet · <span class="co">■</span> down · each light comes from that node\'s own check-ins</div>';
      }
      var withNodes = (e.coins || []).filter(function (c) { return c.nodes > 0; }).slice(0, 20);
      if (!withNodes.length) { $('.rackw', nodesP).innerHTML = rack([]); nodesP.lastElementChild.innerHTML = '<span class="dim">no nodes running yet. the first one starts when a coin\'s balance covers 30 days of one node.</span>'; }
      else {
        var stp = T.spin(nodesP.lastElementChild, 'reading nodes');
        Promise.all(withNodes.map(function (c) { return S.api('coin', { mint: c.mint }).catch(function () { return null; }); })).then(function (cs) {
          stp();
          var rows = []; cs.filter(Boolean).forEach(function (c) { (c.nodeList || []).filter(function (n) { return !n.stopped; }).forEach(function (n) { rows.push([c, n]); }); });
          $('.rackw', nodesP).innerHTML = rack(rows);
          nodesP.lastElementChild.outerHTML = '<div class="tw"><table class="tt"><thead><tr><th>node</th><th>coin</th><th>model</th><th>where</th><th class="num">disk</th><th>last beat</th><th class="num">€/month</th></tr></thead><tbody>' + rows.map(function (x) { var c = x[0], n = x[1]; return '<tr><td class="hi">' + esc(n.name) + '</td><td><a href="/coin/' + c.mint + '">$' + esc(c.symbol) + '</a></td><td class="mid">' + S.idHtml(c.model.id) + '</td><td>' + esc(n.location) + '</td><td class="num">' + n.volGb + ' GB</td><td class="dim">' + (n.lastBeat ? S.ago(n.lastBeat) : 'not yet') + '</td><td class="num">' + S.eur(n.monthlyEur) + '</td></tr>'; }).join('') + '</tbody></table></div>';
        });
      }
      var ci = T.html(o, pane('cat /etc/seed/cloud-init.yaml', 'what every node runs', '<div class="acts"><button class="b" id="ciB">show it</button><span class="dim">the whole setup of a node: install openface\'s cli, pull the model, seed it, check in every 5 minutes.</span></div><pre class="l pre" id="ciP" hidden></pre>'));
      $('#ciB', ci).addEventListener('click', function () {
        var p = $('#ciP', ci), b = $('#ciB', ci);
        if (!p.hidden) { p.hidden = true; b.textContent = 'show it'; return; }
        b.textContent = 'hide it'; p.hidden = false; p.textContent = 'loading…';
        S.api('cloudinit').then(function (j) { p.textContent = j.text; }).catch(function (er) { p.textContent = er.message; });
      });
      if (e.notes && e.notes.length) T.html(o, pane('last tick notes', '', '<div class="l dim">' + e.notes.map(esc).join('\n') + '</div>'));
      var opP = T.html(o, '<div></div>');
      function operator() {
        opP.innerHTML = '';
        if (!(st.studio && window.MW && MW.address === st.studio)) return;
        var p = T.html(opP, pane('operator', 'studio wallet connected', '<div class="l">pay the node bill out of each vault: exactly what its nodes have cost so far, no more.</div><div id="opL"></div>'));
        var L = $('#opL', p);
        (e.coins || []).forEach(function (c) {
          var row = T.html(L, '<div class="acts"><span class="cr">$' + esc(c.symbol) + '</span><button class="b">withdraw what it owes</button></div>');
          row.querySelector('button').addEventListener('click', function () {
            var lam = 0;
            runTx(L, 'withdraw from $' + esc(c.symbol), function () { return S.api('withdraw', null, { wallet: MW.address, mint: c.mint }).then(function (j) { lam = j.lamports; return j; }); })
              .then(function (sig) { return S.api('withdrawn', null, { mint: c.mint, sig: sig, lamports: lam }); }).then(function () { T.line(L, '<span class="gg">recorded</span> <span class="dim">· it shows in the public log</span>'); }).catch(function () {});
          });
        });
      }
      operator(); T.listen(document, 'wallet', operator);
    });
  };

  // ------------------------------------------------------------ chat
  var PRI = ['openai/gpt-oss-20b', 'deepseek-ai/DeepSeek-V4-Pro', 'zai-org/GLM-5.3-Flash', 'moonshotai/Kimi-K3.1-Pro', 'openai/gpt-oss-120b'];
  V.chat = function (ctx) {
    var o = ctx.out, want = ctx.args.join(' ');
    T.lines(o, ['<span class="cmt">answers come from a hosted copy of the same open model through vercel\'s ai gateway, not from seed\'s nodes, which only hold and share weights.</span>',
      '<span class="cmt">10 messages a minute. seed keeps no copy of your messages; they go through the gateway to the model\'s host.</span>', '']);
    var l0 = T.line(o, ''), stop = T.spin(l0, 'finding models that can talk');
    return S.models().then(function (ms) {
      stop(); l0.remove();
      var ok = ms.filter(function (m) { return m.chat; }).sort(function (a, b) { var x = (a.coin ? -100 : 0) + (PRI.indexOf(a.id) < 0 ? 50 : PRI.indexOf(a.id)), y = (b.coin ? -100 : 0) + (PRI.indexOf(b.id) < 0 ? 50 : PRI.indexOf(b.id)); return x - y; });
      if (want) {
        var w = want.toLowerCase(), m = ms.find(function (x) { return x.id.toLowerCase() === w; }) || ok.find(function (x) { return x.id.toLowerCase().indexOf(w) >= 0; });
        if (m && m.chat) return start(m);
        T.line(o, '<span class="co">' + esc(want) + ' has no hosted copy to talk to yet.</span>');
      }
      if (!ok.length) return T.line(o, '<span class="dim">no model in the archive has a hosted copy right now.</span>');
      T.line(o, 'pick a model <span class="dim">(' + ok.length + ' can talk)</span>');
      var box = T.html(o, '<div class="acts">' + ok.slice(0, 24).map(function (m) { return '<button class="b" data-pick="' + esc(m.id) + '">' + esc(S.splitId(m.id)[1]) + (m.coin ? ' · $' + esc(m.coin.symbol) : '') + '</button>'; }).join('') + '</div>');
      T.line(o, '<span class="dim">or type</span> chat &lt;org/model&gt;');
      var orT = o.lastElementChild;
      box.addEventListener('click', function (e) { var b = e.target.closest('[data-pick]'); if (!b) return; var m = ok.find(function (x) { return x.id === b.getAttribute('data-pick'); }); box.remove(); if (orT) orT.remove(); start(m); });
    });
    function start(m) {
      history.replaceState(null, '', '/chat?model=' + enc(m.id));
      var short = S.splitId(m.id)[1].toLowerCase(), msgs = [];
      var logEl = T.html(o, '<div class="chat"></div>');
      T.line(logEl, 'now talking to <a href="/model/' + esc(m.id) + '">' + esc(m.id) + '</a>' + (m.coin ? ' · kept alive by <a href="/coin/' + m.coin.mint + '">$' + esc(m.coin.symbol) + '</a>' : '') + '. type below. <span class="dim">exit or esc leaves.</span>', 'sys');
      var SUG = ['who made you?', 'what are you good at?', 'what does it feel like to be kept alive by a memecoin?', 'explain bittorrent in one line'];
      var sg = T.html(logEl, '<div class="sugg">' + SUG.map(function (q) { return '<button class="b" data-ask="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div>');
      sg.addEventListener('click', function (e) { var b = e.target.closest('[data-ask]'); if (!b) return; sg.remove(); T.stickOn(); send(b.getAttribute('data-ask')); });
      var busy = false;
      function send(text) {
        if (!text || busy) return;
        if (sg.isConnected) sg.remove();
        busy = true;
        T.line(logEl, esc(text), 'me');
        msgs.push({ role: 'user', content: text });
        var a = T.line(logEl, '', 'ai'), stp = T.spin(a, '<span class="who">' + esc(short) + ' ›</span> <span class="dim">thinking</span>'), got = false;
        S.stream('chat', { model: m.id, messages: msgs.slice(-8), coin: m.coin ? m.coin.symbol : undefined, stream: true }, function (t, all) {
          if (!got) { got = true; stp(); a.innerHTML = '<span class="who">' + esc(short) + ' ›</span> <span class="rt2"></span>'; }
          a.querySelector('.rt2').textContent = all; T.stick();
        }).then(function (all) {
          if (!got) { stp(); a.innerHTML = '<span class="who">' + esc(short) + ' ›</span> <span class="rt2">' + esc(all || '…') + '</span>'; }
          msgs.push({ role: 'assistant', content: all || '…' }); T.stick();
        }).catch(function (er) { stp(); msgs.pop(); a.className = 'l sys'; a.innerHTML = '<span class="co">' + esc(er.message) + '</span>'; T.stick(); })
          .then(function () { busy = false; });
      }
      T.mode({ ps1: '<span class="ps1x"><span class="p">you</span><span class="d"> ›</span></span>', hint: 'ask ' + short + ' anything · exit to leave', line: send });
      var q = $('#q'); if (q && matchMedia('(pointer:fine)').matches) q.focus();
    }
  };

  // ------------------------------------------------------------ docs
  // ------------------------------------------------------------ docs: every claim with a way to check it
  var API = [
    ['stats', '/api/seed?a=stats', 'the archive and seed right now, and which switches are on'],
    ['models', '/api/seed?a=models', 'every model seed lists, read from openface.co'],
    ['model', '/api/seed?a=model&id=zai-org/GLM-5.2', 'one model: size, seeders, slices, magnet, pull command'],
    ['coins', '/api/seed?a=coins', 'every coin'],
    ['coin', '/api/seed?a=coin&mint=<mint>', 'one coin, with its vault and fee split read from the chain'],
    ['engine', '/api/seed?a=engine', 'rules, hetzner prices, totals, last tick'],
    ['events', '/api/seed?a=events', 'the log: adoptions, fees, nodes, health, withdrawals'],
    ['cloudinit', '/api/seed?a=cloudinit', 'what every node runs, with placeholders for its name and key'],
    ['health', '/api/seed?a=health', 'is every upstream answering right now: openface, solana, price, hetzner, storage'],
    ['balance', '/api/seed?a=balance&address=<wallet>', 'a wallet\'s SOL, read from the chain'],
    ['market', '/api/seed?a=market&mint=<mint>', 'a coin\'s price, market cap and holders, read from jupiter'],
    ['meta', '/api/meta/<mint>', 'a coin\'s token metadata, as the launchpad reads it'],
    ['img', '/api/img/<mint>', 'a coin\'s logo']
  ];
  function apiRows() {
    return API.map(function (r) { var live = r[1].indexOf('<') < 0; return '<span class="gg">GET</span> ' + (live ? '<a target="_blank" rel="noopener" href="' + esc(r[1]) + '">' + esc(r[1]) + ' ↗</a>' : esc(r[1])) + '\n    <span class="dim">' + esc(r[2]) + '</span>'; }).join('\n') +
      '\n<span class="am">POST</span> /api/seed?a=prepare · submit · send · wire · feed · chat\n    <span class="dim">used by this page to build transactions, register a launch and chat. nothing is signed on the server.</span>';
  }
  V.docs = function (ctx) {
    var o = ctx.out, g = ctx.gen;
    var p = function (h) { return '<p>' + h + '</p>'; };
    var A = function (href, label) { return '<a target="_blank" rel="noopener" href="' + href + '">' + label + ' ↗</a>'; };
    var SEC = [
      ['name', 'NAME', p('<b class="hi">seed</b> — tokens that keep AI alive. One coin per open AI model; its trading fees pay for servers that seed the model\'s weights.')],
      ['synopsis', 'SYNOPSIS', '<p class="syn">' + [
        ['seed archive [grep]', 'every open model on openface.co and its seeders'], ['seed model &lt;org/model&gt;', 'one model: swarm, slices, files, how to seed it'], ['seed launch &lt;org/model&gt;', 'adopt a model with a coin: two signatures in your wallet'],
        ['seed coin &lt;$TICKER&gt;', 'one coin: vault, fees, nodes, model health'], ['seed verify &lt;$TICKER&gt;', 'check a coin against the chain, step by step'],
        ['seed vault &lt;mint&gt;', 'derive a coin\'s vault in your own browser'], ['seed engine', 'the rules, the prices, every node'], ['seed chat &lt;org/model&gt;', 'talk to a hosted copy of a model']
      ].map(function (r) { return '<span class="opt">' + r[0] + '</span>' + ' '.repeat(Math.max(2, 28 - r[0].replace(/&lt;|&gt;/g, '.').length)) + r[1]; }).join('\n') + '</p>'],
      ['what', 'DESCRIPTION',
        p('An open AI model is a set of files. It stays available only while someone hosts them.') +
        p('openface.co keeps a public archive of open models and shares them over BitTorrent, where anyone can hold a copy. It puts every repo in one of three tiers by the seeders online: <span class="e">endangered</span> under 3, <span class="v">vulnerable</span> 3 to 9, <span class="i">immortal</span> 10 or more. Check its live counts: ' + A('https://openface.co/api/v1/stats', 'openface.co/api/v1/stats') + '.') +
        p('SEED ties one coin to one model in that archive. The coin\'s creator fees pay for servers that hold a full copy of the model and seed it. One coin per model: the first launch that confirms on chain gets it.')],
      ['how', 'HOW IT WORKS',
        p('<b class="hi">1. Launch.</b> You pick a model and sign two transactions in your own wallet. The first calls the launchpad program to create the coin, with an optional first buy. The second sends 0.001 SOL to open the coin\'s vault, sets up the launchpad\'s fee sharing for the coin and makes the vault its only shareholder at 100%. Code: ' + S.gh('assets/js/launch.js') + ', ' + S.gh('api/_pump.js') + '.') +
        p('<b class="hi">2. Fees.</b> Trading pays creator fees into the launchpad\'s fee account for the coin. Anyone can move them to the vault: the coin page has a button that builds that transaction. The engine counts the waiting amount too.') +
        p('<b class="hi">3. Ticks.</b> Every 10 minutes the engine reads each vault and its waiting fees on chain, the SOL price, openface\'s health for the model and Hetzner\'s price list, then applies the rules below. Schedule: ' + S.gh('vercel.json') + '. Code: ' + S.gh('api/seed.js') + ', function <span class="gg">tick</span>.') +
        p('<b class="hi">4. Nodes.</b> A node is one Hetzner Cloud server and one disk. Its cloud-init installs openface\'s CLI, runs <span class="gg">openface pull &lt;org/model&gt; --seed --catalog https://openface.co</span> as a service, and checks in every 5 minutes with its disk use. Read it: <a href="#" data-run="cloudinit">cloudinit</a>.') +
        p('<b class="hi">5. Health.</b> Each running node is one more seeder of the model on openface. A coin that runs 10 nodes puts its model in openface\'s immortal tier on its own.')],
      ['rules', 'THE RULES',
        p('<b class="hi">Balance</b> = fees earned − node costs. Fees count in euros at the SOL price when they arrive. Each node costs its monthly price ÷ 730 for every hour it runs.') +
        p('<b class="hi">Start.</b> When the balance covers 30 days of one more node. At most one new node per coin per tick.') +
        p('<b class="hi">Where.</b> Falkenstein, Nuremberg, Helsinki, Ashburn, Hillsboro and Singapore, wherever Hetzner lists a price. The next node goes where the coin has the fewest.') +
        p('<b class="hi">Size.</b> The cheapest current x86 server with 2+ vCPU and 2+ GB of RAM. The disk is the model\'s size + 8% + 8 GB.') +
        p('<b class="hi">Caps.</b> 10 nodes per coin; 20 across SEED (setting SEED_MAX_NODES).') +
        p('<b class="hi">Stop.</b> When the balance reaches zero, the coin\'s newest node is deleted. Its disk is deleted on a later tick.') +
        p('<b class="hi">Unwired.</b> If the fee split stops pointing at the vault, no new node starts. Running nodes keep going until the balance reaches zero.') +
        p('<b class="hi">Pay.</b> The studio pays Hetzner and withdraws from a coin\'s vault what its nodes have cost and has not been withdrawn yet, at the day\'s SOL price. Each withdrawal is a public transaction and shows in the coin\'s log.')],
      ['verify', 'VERIFY IT YOURSELF', '<div class="vt" id="vt"></div><div class="pane"><span class="pt">derive a vault</span><span class="pr">sha-256 in your browser</span><div class="grep" style="max-width:none"><span>mint ›</span><input class="in" id="dvM" placeholder="a coin\'s mint address" autocomplete="off" spellcheck="false"><button class="b g" id="dvB">derive</button></div><div class="l dim" id="dvO">vault = createWithSeed(studio wallet, first 32 characters of the mint, system program)</div></div>'],
      ['limits', 'WHAT THE CHAIN CAN\'T SHOW',
        p('<b class="hi">That a node exists.</b> Servers are rented on the studio\'s Hetzner account, which you can\'t see. What you can check: each node\'s check-ins on its coin page, and the model\'s seeder count on openface.co.') +
        p('<b class="hi">The euro ledger.</b> Earned and spent are computed by the engine from on-chain balances, the SOL price and Hetzner\'s prices, by the rules above. The code is public and the inputs are linked.') +
        p('<b class="hi">What the studio does with a vault.</b> Only the studio wallet can move it. The rule is to withdraw only what a coin\'s nodes cost, and every withdrawal is public, but nothing on chain enforces that rule.') +
        p('<b class="hi">The fee split\'s admin.</b> The coin\'s creator stays the admin of its fee sharing, because the launchpad doesn\'t let anyone give that up yet. A creator can redirect the fees. The coin page and <a href="#" data-run="verify">verify</a> show the live split.') +
        p('<b class="hi">Chat answers.</b> They come from a hosted copy of the model through Vercel\'s AI Gateway, not from the nodes.')],
      ['api', 'API', '<p class="syn">' + apiRows() + '</p>'],
      ['words', 'GLOSSARY', '<p class="syn">' + [
        ['seeder', 'a peer sharing a model\'s files. openface counts them.'], ['full seeder', 'a seeder that has every slice of the model.'],
        ['vault', 'a coin\'s SOL address, derived from the studio wallet and the coin\'s mint.'], ['waiting fees', 'creator fees in the launchpad\'s fee account, not moved to the vault yet.'],
        ['wired', 'the fee split\'s only shareholder is the vault, at 100%.'], ['tick', 'one run of the engine, every 10 minutes.'],
        ['node', 'one server and one disk seeding one model.'], ['studio', 'the wallet that runs seed: vaults derive from it, and it pays the servers.']
      ].map(function (r) { return '<span class="opt">' + r[0].padEnd(14) + '</span>' + r[1]; }).join('\n') + '</p>'],
      ['commands', 'COMMANDS', '<p class="syn">' + [
        ['ctrl+k', 'find any model, coin, page or command'], ['help', 'every command'], ['status · map · insights · top', 'the archive right now'], ['model &lt;org/model&gt;', 'a model\'s own page'], ['info &lt;org/model&gt;', 'a quick look'], ['pull &lt;org/model&gt;', 'seed a model yourself'],
        ['coins · coin &lt;$T&gt;', 'coins'], ['verify &lt;$T&gt; · vault &lt;mint&gt;', 'check a coin'], ['engine · cloudinit', 'the servers'], ['api', 'the endpoints'],
        ['chat · talk &lt;m&gt; &lt;q&gt;', 'talk to a model'], ['doctor', 'is every upstream answering'], ['log · price · ping', 'live readings'], ['whoami · connect', 'your wallet']
      ].map(function (r) { return '<span class="opt">' + r[0] + '</span>' + ' '.repeat(Math.max(2, 30 - r[0].replace(/&lt;|&gt;/g, '.').length)) + r[1]; }).join('\n') + '</p>'],
      ['license', 'LICENSES', p('Every model keeps its own license, shown in the archive. SEED only seeds what openface.co already distributes, and leaves out models whose names mark them as uncensored. Read a model\'s license before you use it. SEED\'s own code is MIT: ' + S.gh('LICENSE') + '.')],
      ['risks', 'RISKS', p('Coins can go to zero. Fees can stop, and then nodes stop. A creator can redirect the fee split. Hetzner, openface.co or the launchpad can change or go down. Euro figures move with the SOL price. The vaults are held by the studio wallet.') + p('Nothing here is financial advice, and a coin is not a share of anything.')],
      ['credits', 'CREDITS', p('Built on the archive and CLI at ' + A('https://openface.co', 'openface.co') + ', the launchpad\'s fee sharing, ' + A('https://www.hetzner.com/cloud', 'Hetzner Cloud') + ' and ' + A('https://vercel.com/ai-gateway', 'Vercel\'s AI Gateway') + '. Not affiliated with any of them or with any model\'s makers. Source: ' + A('https://github.com/madii506/seed', 'github.com/madii506/seed') + '.')]
    ];
    var W = innerWidth >= 700;
    T.line(o, W ? '<span class="dim">SEED(1)' + ' '.repeat(30) + 'seed manual' + ' '.repeat(30) + 'SEED(1)</span>' : '<span class="dim">SEED(1) · seed manual</span>', 'pre');
    T.html(o, '<div class="toc">' + SEC.map(function (s) { return '<a href="#man-' + s[0] + '" data-to="' + s[0] + '">' + s[1].toLowerCase() + '</a>'; }).join('') + '</div>');
    var man = T.html(o, '<div class="man">' + SEC.map(function (s) { return '<h4 id="man-' + s[0] + '">' + s[1] + '</h4>' + s[2]; }).join('') + '</div>');
    T.line(o, '');
    T.line(o, '<span class="dim">seed 1.0' + ' '.repeat(W ? 30 : 1) + 'december 2026' + ' '.repeat(W ? 30 : 1) + 'SEED(1)</span>', 'pre');
    function go(id, smooth) { var h = $('#man-' + id, o); if (h) h.scrollIntoView({ behavior: smooth && !S.reduced ? 'smooth' : 'auto', block: 'start' }); }
    $$('.toc a', o).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); go(a.getAttribute('data-to'), true); history.replaceState(null, '', '/docs#' + a.getAttribute('data-to')); }); });
    if (!S.reduced) $$('h4, p', man).forEach(function (n, i) { n.classList.add('in-a'); n.style.animationDelay = Math.min(i * 12, 400) + 'ms'; });
    // the verify table, with live values
    var vt = $('#vt', o);
    S.stats().catch(function () { return {}; }).then(function (j) {
      if (!T.alive(g)) return;
      var st = j.studio;
      var rows = [
        ['the launchpad program', S.solscan('account', S.PROG.pump, esc(S.PROG.pump))],
        ['the fee-sharing program', S.solscan('account', S.PROG.fees, esc(S.PROG.fees))],
        ['the studio wallet', st ? S.solscan('account', st, esc(st)) : '<span class="dim">not set yet</span>'],
        ['a coin\'s vault', 'derive it below, or type <a href="#" data-run="vault">vault &lt;mint&gt;</a>'],
        ['a coin\'s fee split', '<a href="#" data-run="coins">verify &lt;$TICKER&gt;</a> reads the shareholders from the chain'],
        ['archive numbers', A('https://openface.co/api/v1/stats', 'openface.co/api/v1/stats') + ' <span class="dim">· seed caches it up to 60 s</span>'],
        ['a model\'s seeders', A('https://openface.co', 'openface.co') + ' <span class="dim">· or</span> <a target="_blank" rel="noopener" href="/api/seed?a=model&id=zai-org/GLM-5.2">/api/seed?a=model ↗</a>'],
        ['node prices', A('https://www.hetzner.com/cloud', 'hetzner.com/cloud') + ' <span class="dim">· as the engine read them:</span> <a target="_blank" rel="noopener" href="/api/seed?a=engine">/api/seed?a=engine ↗</a>'],
        ['the SOL price', A('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd,eur', 'coingecko simple price') + ' <span class="dim">· fallback: jupiter and the ECB rate</span>'],
        ['what a node runs', '<a target="_blank" rel="noopener" href="/api/seed?a=cloudinit">/api/seed?a=cloudinit ↗</a>'],
        ['the 10-minute schedule', S.gh('vercel.json')],
        ['all of the code', A('https://github.com/madii506/seed', 'github.com/madii506/seed')]
      ];
      vt.innerHTML = '<div class="kv">' + rows.map(function (r) { return '<span>' + r[0] + '</span><span>' + r[1] + '</span>'; }).join('') + '</div>';
      var dv = function () {
        var m = $('#dvM', o).value.trim(), out = $('#dvO', o);
        if (!st) { out.innerHTML = '<span class="am">the studio wallet is not set yet, so no vaults exist.</span>'; return; }
        if (!S.isKey(m)) { out.innerHTML = '<span class="co">that is not a mint address.</span>'; return; }
        S.deriveVault(st, m).then(function (v) {
          out.innerHTML = 'vault <span class="hi">' + esc(v) + '</span> ' + S.solscan('account', v, 'solscan');
          return S.api('coin', { mint: m }).then(function (c) { out.innerHTML += '<br>' + (c.vault === v ? '<span class="gg">matches $' + esc(c.symbol) + '\'s record ✓</span>' : '<span class="co">does not match $' + esc(c.symbol) + '\'s record (' + esc(c.vault) + ')</span>'); }).catch(function () { out.innerHTML += '<br><span class="dim">no coin with this mint on seed.</span>'; });
        }).catch(function (e) { out.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
      };
      $('#dvB', o).addEventListener('click', dv);
      $('#dvM', o).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); dv(); } });
      S.coins().then(function (cs) { if (cs[0] && !$('#dvM', o).value) $('#dvM', o).placeholder = 'e.g. ' + cs[0].mint; }).catch(function () {});
    });
    var want = (S.wantHash || location.hash || '').replace(/^#/, '').replace(/^man-/, ''); S.wantHash = null;
    if (want) T.later(function () { go(want, false); history.replaceState(null, '', '/docs#' + want); }, 60);
  };

  // ------------------------------------------------------------ verify, vault, api, cloudinit
  T.def('vault', { alias: ['derive'], run: function (o, a) {
    return S.stats().then(function (j) {
      if (!a[0]) return T.lines(o, ['<span class="dim">usage:</span> vault &lt;mint&gt;', 'a coin\'s vault = createWithSeed(studio wallet, first 32 characters of the mint, system program), computed here with sha-256.', 'studio: ' + (j.studio ? S.solscan('account', j.studio, esc(j.studio)) : '<span class="dim">not set yet</span>')]);
      if (!j.studio) return T.line(o, '<span class="am">the studio wallet is not set yet, so no vaults exist.</span>');
      if (!S.isKey(a[0])) return T.line(o, '<span class="co">' + esc(a[0]) + ' is not a mint address</span>');
      return S.deriveVault(j.studio, a[0]).then(function (v) {
        T.lines(o, ['<span class="dim">studio </span> ' + S.solscan('account', j.studio, esc(j.studio)), '<span class="dim">seed   </span> ' + esc(a[0].slice(0, 32)), '<span class="dim">program</span> system (' + S.PROG.system + ')', '<span class="dim">vault  </span> <span class="hi">' + esc(v) + '</span> ' + S.solscan('account', v, 'solscan')]);
        return S.api('coin', { mint: a[0] }).then(function (c) { T.line(o, c.vault === v ? '<span class="gg">[ ok ]</span> matches $' + esc(c.symbol) + '\'s record' : '<span class="co">[ !! ] does not match $' + esc(c.symbol) + '\'s record: ' + esc(c.vault) + '</span>'); }).catch(function () { T.line(o, '<span class="dim">no coin with this mint on seed</span>'); });
      });
    });
  } });
  T.def('verify', { alias: ['check', 'audit'], run: function (o, a) {
    if (!a[0]) return T.lines(o, ['<span class="dim">usage:</span> verify &lt;$TICKER|mint&gt; <span class="dim">· checks a coin against the chain, step by step</span>']);
    var l0 = T.line(o, ''), stop = T.spin(l0, 'reading the coin and the chain');
    var mintP = S.isKey(a[0]) ? Promise.resolve(a[0]) : S.coins().then(function (cs) { var q = a[0].replace(/^\$/, '').toLowerCase(), c = cs.find(function (x) { return x.symbol.toLowerCase() === q; }); if (!c) throw new Error('no coin called $' + a[0].replace(/^\$/, '').toUpperCase()); return c.mint; });
    return mintP.then(function (mint) { return Promise.all([S.api('coin', { mint: mint }), S.stats()]); }).then(function (r) {
      var c = r[0], st = r[1].studio, ch = c.chain, OK = '<span class="gg">[ ok ]</span> ', NO = '<span class="co">[ !! ]</span> ', IN = '<span class="dim">[ .. ]</span> ';
      stop(); l0.remove();
      T.line(o, OK + 'registered: <span class="cr">$' + esc(c.symbol) + '</span> · mint ' + S.solscan('token', c.mint) + ' · launched ' + S.ymd(c.created) + ' by ' + S.solscan('account', c.creator));
      return (st ? S.deriveVault(st, c.mint) : Promise.resolve(null)).then(function (v) {
        T.line(o, !v ? NO + 'the studio wallet is not set, so the vault can\'t be derived' : v === c.vault ? OK + 'vault re-derived in your browser: ' + S.solscan('account', v, esc(v)) + ' = the coin\'s record' : NO + 'vault mismatch: derived ' + esc(v) + ', record ' + esc(c.vault));
        if (ch) {
          var hs = (ch.holders || []).map(function (h) { return (h.address === c.vault ? 'the vault' : S.short(h.address, 4, 4)) + ' ' + (h.bps / 100) + '%'; }).join(', ') || 'none';
          T.line(o, (ch.wired ? OK : NO) + 'fee split read from chain: ' + esc(hs) + (c.sharingConfig ? ' · config ' + S.solscan('account', c.sharingConfig) : ''));
          T.line(o, (ch.adminRevoked ? OK + 'split admin revoked: nobody can change it' : IN + 'split admin: ' + S.solscan('account', ch.admin || c.creator) + (ch.admin === c.creator ? ' (the creator)' : '') + ' · it can still redirect the fees'));
          T.line(o, IN + 'vault on chain: ' + S.sol(ch.vaultSol) + ' · waiting fees: ' + S.sol(ch.pendingSol));
        } else T.line(o, NO + 'the chain read is not available right now; try again');
        if (c.sigs && c.sigs.length) T.line(o, IN + 'launch transactions: ' + c.sigs.map(function (s) { return S.solscan('tx', s); }).join(' · '));
        var h = c.health || {};
        T.line(o, IN + 'model: ' + esc(c.model.id) + ' · ' + (h.health ? S.hchip(h.health) + ' · ' + h.seeders + ' seeders, ' + h.full + ' full' : 'health not read yet') + ' · ' + '<a target="_blank" rel="noopener" href="https://openface.co">openface.co ↗</a>');
        var nodes = (c.nodeList || []).filter(function (n) { return !n.stopped; });
        T.line(o, IN + 'nodes: ' + nodes.length + ' running' + (nodes.length ? ' · last check-ins ' + nodes.map(function (n) { return esc(n.name) + ' ' + (n.lastBeat ? S.ago(n.lastBeat) : 'none yet'); }).join(', ') : ''));
        T.line(o, '<span class="dim">not on chain: that the nodes exist (check their check-ins and the model\'s seeders on openface.co) and how the studio uses the vault (every withdrawal is public).</span> <a href="/docs#limits">why</a>');
      });
    }).catch(function (e) { stop(); l0.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  } });
  function doctor(o) {
    var l = T.line(o, ''), stop = T.spin(l, 'asking every upstream');
    return S.api('health').then(function (j) {
      stop(); l.remove();
      T.lines(o, j.checks.map(function (c) { return (c.ok ? '<span class="gg">[ ok ]</span> ' : '<span class="co">[fail]</span> ') + '<span class="hi">' + esc(c.name).padEnd(14) + '</span> ' + String(c.ms).padStart(5) + ' ms  <span class="dim">' + esc(c.what) + '</span>' + (c.note ? '  · ' + (c.ok ? esc(c.note) : '<span class="co">' + esc(c.note) + '</span>') : ''); }).concat(['<span class="dim">checked ' + S.ago(j.at) + ' by seed\'s server · </span><a target="_blank" rel="noopener" href="/api/seed?a=health">/api/seed?a=health ↗</a>']));
      T.stick();
    }).catch(function (e) { stop(); l.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  }
  T.def('doctor', { alias: ['health', 'upstreams'], run: function (o) { return doctor(o); } });
  T.def('api', { alias: ['endpoints'], run: function (o) { T.html(o, '<pre class="l pre">' + apiRows() + '</pre>'); } });
  T.def('cloudinit', { alias: ['cloud-init', 'node-setup'], run: function (o) {
    var l = T.line(o, ''), stop = T.spin(l, 'reading the cloud-init every node runs');
    return S.api('cloudinit').then(function (j) { stop(); l.innerHTML = '<span class="cmt">what every node runs. the name, model and key are filled in per node.</span>'; T.html(o, '<pre class="l pre ci">' + esc(j.text) + '</pre>'); T.stick(); }).catch(function (e) { stop(); l.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  } });

  // ------------------------------------------------------------ register
  T.def('home', { view: true, path: function () { return '/'; }, cwd: function () { return '~'; }, cmd: function () { return 'seed'; } });
  T.def('archive', { view: true, alias: ['models', 'browse', 'grep'], path: function (a) { return '/archive' + (a.length ? '?q=' + enc(a.join(' ')) : ''); }, cwd: function () { return '~/archive'; }, cmd: function (a) { return 'seed archive' + (a.length ? ' ' + a.join(' ') : ''); } });
  T.def('launch', { view: true, alias: ['adopt', 'new'], path: function (a) { return '/launch' + (a[0] ? '?model=' + enc(a[0]) : ''); }, cwd: function () { return '~/launch'; }, cmd: function (a) { return 'seed launch' + (a[0] ? ' ' + a[0] : ''); } });
  T.def('coins', { view: true, path: function () { return '/coins'; }, cwd: function () { return '~/coins'; }, cmd: function () { return 'seed coins'; } });
  T.def('coin', { view: true, nav: 'coins', path: function (a) { return a[0] ? '/coin/' + a[0] : '/coins'; }, cwd: function (a) { return '~/coins' + (a[0] ? '/' + (a[0].length > 20 ? S.short(a[0], 4, 4) : a[0]) : ''); }, cmd: function (a) { return 'seed coin ' + (a[0] || ''); } });
  T.def('engine', { view: true, alias: ['nodes', 'node'], path: function () { return '/engine'; }, cwd: function () { return '~/engine'; }, cmd: function () { return 'seed engine'; } });
  T.def('chat', { view: true, path: function (a) { return '/chat' + (a[0] ? '?model=' + enc(a[0]) : ''); }, cwd: function () { return '~/chat'; }, cmd: function (a) { return 'seed chat' + (a[0] ? ' ' + a[0] : ''); } });
  T.def('docs', { view: true, alias: ['manual', 'readme', 'faq'], path: function () { return '/docs'; }, cwd: function () { return '~/docs'; }, cmd: function () { return 'man seed'; } });
  T.def('status', { alias: ['stats', 'stat', 'watch'], run: function (o) { return status(o); } });
  T.def('top', function (o, a) { return top(o, Math.min(30, Number(a[0]) || 10)); });
  T.def('why', function (o) { return why(o); });
  T.def('map', { alias: ['field', 'grid'], run: function (o) { return map(o, T.gen()); } });
  T.def('how', function (o) { return how(o); });
  T.def('ladder', function (o) { return ladder(o); });
  T.def('log', { alias: ['tail', 'events'], run: function (o) { return log(o, false); } });
  T.def('motd', { alias: ['logo', 'banner'], run: function (o) { motd(o, T.gen()); } });
  T.def('model', { view: true, nav: 'archive', path: function (a) { return a[0] ? '/model/' + a[0] : '/archive'; }, cwd: function (a) { return '~/archive' + (a[0] ? '/' + S.splitId(a[0])[1].toLowerCase() : ''); }, cmd: function (a) { return 'seed model ' + (a[0] || ''); } });
  T.def('insights', { alias: ['numbers', 'stats-full'], run: function (o) { return insights(o); } });
  T.def('info', { alias: ['show', 'cat'], run: function (o, a) {
    if (!a[0]) return T.line(o, '<span class="dim">usage:</span> info &lt;org/model&gt; <span class="dim">· a quick look; model &lt;org/model&gt; opens its page</span>');
    var l = T.line(o, ''), stop = T.spin(l, 'reading ' + esc(a[0]));
    var id = a[0];
    return S.models().then(function (ms) { var m = ms.find(function (x) { return x.id.toLowerCase() === id.toLowerCase(); }) || ms.find(function (x) { return x.id.toLowerCase().indexOf(id.toLowerCase()) >= 0; }); if (!m) throw new Error('no model matching ' + id + ' in the archive'); return modelDetail(m.id); })
      .then(function (h) { stop(); l.remove(); T.html(o, h); T.stick(); }).catch(function (e) { stop(); l.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  } });
  T.def('pull', function (o, a) {
    if (!a[0]) return T.line(o, '<span class="dim">usage:</span> pull &lt;org/model&gt;');
    T.lines(o, ['<span class="cmt">seed it yourself with openface\'s cli. every full copy counts.</span>', '<span class="gg copy" data-copy="curl -fsSL https://openface.co/install.sh | sh">curl -fsSL https://openface.co/install.sh | sh</span>', '<span class="gg copy" data-copy="openface pull ' + esc(a[0]) + ' --seed --catalog https://openface.co">openface pull ' + esc(a[0]) + ' --seed --catalog https://openface.co</span>', '<span class="dim">click a line to copy it</span>']);
  });
  T.def('talk', { alias: ['ask'], run: function (o, a) {
    if (!a[0]) return T.line(o, '<span class="dim">usage:</span> talk &lt;org/model&gt; &lt;question&gt; <span class="dim">· or open</span> <a href="/chat">chat</a>');
    var q = a.slice(1).join(' ') || 'who are you, and what does it feel like to be kept alive by a memecoin?';
    var l = T.line(o, ''), stop = T.spin(l, 'asking a hosted copy of ' + esc(a[0]));
    return S.api('chat', null, { model: a[0], messages: [{ role: 'user', content: q }] }).then(function (r) { stop(); l.innerHTML = '<span class="gg">' + esc(S.splitId(a[0])[1].toLowerCase()) + ' ›</span> ' + esc(r.reply); T.stick(); }).catch(function (e) { stop(); l.innerHTML = '<span class="co">' + esc(e.message) + '</span>'; });
  } });
  T.def('price', { alias: ['sol'], run: function (o) {
    return S.stats().then(function (j) { var p = j.engine && j.engine.price; T.line(o, p ? '1 SOL = ' + S.eur(p.eur) + ' · $' + Number(p.usd).toFixed(2) + ' <span class="dim">(' + esc(p.src) + ', read by the engine ' + S.ago(p.at) + ')</span>' : '<span class="dim">the engine has not read a price yet</span>'); });
  } });
})();
