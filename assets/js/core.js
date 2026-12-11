/* SEED · shared: api, formatting, ascii art, motion */
(function () {
  'use strict';
  var S = window.S = {};
  var $ = S.$ = function (q, r) { return (r || document).querySelector(q); };
  S.$$ = function (q, r) { return Array.prototype.slice.call((r || document).querySelectorAll(q)); };
  var esc = S.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  S.reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  S.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // ------------------------------------------------------------ api
  S.api = function (a, params, body) {
    var q = '/api/seed?a=' + encodeURIComponent(a);
    if (params) Object.keys(params).forEach(function (k) { if (params[k] != null) q += '&' + k + '=' + encodeURIComponent(params[k]); });
    var opt = body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {};
    return fetch(q, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok && r.status !== 202) { var e = new Error(j.error || ('error ' + r.status)); e.status = r.status; e.body = j; throw e; }
        return j;
      });
    });
  };
  // POST and read the answer as it arrives; falls back to a JSON reply
  S.stream = function (a, body, onText) {
    return fetch('/api/seed?a=' + encodeURIComponent(a), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('json') >= 0 || !r.body || !r.body.getReader) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error || ('error ' + r.status)); e.status = r.status; throw e; }
          var t = j.reply || ''; onText(t, t); return t;
        });
      }
      var rd = r.body.getReader(), dec = new TextDecoder(), all = '';
      return (function pump() { return rd.read().then(function (x) { if (x.done) return all; var t = dec.decode(x.value, { stream: true }); all += t; onText(t, all); return pump(); }); })();
    });
  };
  var memo = {};
  S.once = function (key, ms, fn) { var m = memo[key]; if (m && Date.now() - m.t < ms) return m.p; var p = fn(); memo[key] = { t: Date.now(), p: p }; p.catch(function () { delete memo[key]; }); return p; };
  S.forget = function (key) { delete memo[key]; };
  S.stats = function () { return S.once('stats', 15000, function () { return S.api('stats'); }); };
  S.models = function () { return S.once('models', 60000, function () { return S.api('models').then(function (j) { return j.items || []; }); }); };
  S.coins = function () { return S.once('coins', 10000, function () { return S.api('coins').then(function (j) { return j.coins || []; }); }); };
  var loaded = {};
  S.load = function (src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { delete loaded[src]; no(new Error('could not load ' + src)); }; document.head.appendChild(s); });
    return loaded[src];
  };

  // ------------------------------------------------------------ format
  S.bytes = function (b) { b = Number(b) || 0; var u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'], i = 0; while (b >= 1000 && i < u.length - 1) { b /= 1000; i++; } return (b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)) + ' ' + u[i]; };
  S.eur = function (x) { x = Number(x) || 0; return (x < 0 ? '-€' : '€') + (Math.abs(x) >= 100 ? Math.round(Math.abs(x)).toLocaleString('en') : Math.abs(x).toFixed(2)); };
  S.sol = function (x) { x = Number(x) || 0; return (x >= 10 ? x.toFixed(2) : x >= 1 ? x.toFixed(3) : x.toFixed(4)) + ' SOL'; };
  S.num = function (n) { return Math.round(Number(n) || 0).toLocaleString('en'); };
  S.short = function (s, a, b) { s = String(s || ''); a = a || 4; b = b || 4; return s.length > a + b + 1 ? s.slice(0, a) + '…' + s.slice(-b) : s; };
  S.ago = function (t) { if (!t) return '—'; var s = Math.max(0, (Date.now() - t) / 1000); if (s < 60) return Math.floor(s) + 's ago'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago'; };
  S.hms = function (t) { var d = new Date(t); return [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map(function (x) { return String(x).padStart(2, '0'); }).join(':'); };
  S.ymd = function (t) { return new Date(t).toISOString().slice(0, 10); };
  S.splitId = function (id) { var i = String(id).indexOf('/'); return i < 0 ? ['', String(id)] : [id.slice(0, i), id.slice(i + 1)]; };
  S.idHtml = function (id) { var p = S.splitId(id); return (p[0] ? '<span class="org">' + esc(p[0]) + '/</span><wbr>' : '') + esc(p[1]).replace(/([-_.])/g, '$1<wbr>'); };
  S.H = { endangered: { c: 'e', g: '▲', t: 'endangered' }, vulnerable: { c: 'v', g: '◆', t: 'vulnerable' }, immortal: { c: 'i', g: '●', t: 'immortal' } };
  S.hchip = function (h) { var x = S.H[h] || S.H.endangered; return '<span class="chip ' + x.c + '">' + x.g + '<span class="t"> ' + x.t + '</span></span>'; };
  S.box = function (title, rows, w) {
    w = w || 48; var top = '┌─ ' + title + ' ' + '─'.repeat(Math.max(0, w - title.length - 3)) + '┐';
    var body = rows.map(function (r) { var vis = (r[0] + '').padEnd(8) + r[1]; vis = vis.length > w - 2 ? vis.slice(0, w - 2) : vis; return '│ <span class="gg">' + esc((r[0] + '').padEnd(8)) + '</span>' + (r[2] ? '<span class="' + r[2] + '">' : '') + esc(vis.slice(8)) + (r[2] ? '</span>' : '') + ' '.repeat(Math.max(0, w - 1 - vis.length)) + '│'; });
    return [top].concat(body, ['└' + '─'.repeat(w) + '┘']).join('\n');
  };
  // a bar is a lit part and a dim track drawn with the same block, so it reads clean at any size
  S.blocks = function (n, w) { n = Math.max(0, Math.min(w, n)); return '<b>' + '█'.repeat(n) + '</b><i>' + '█'.repeat(w - n) + '</i>'; };
  S.fill = function (v, max, w) { var n = Math.round((Number(v) || 0) / (max || 1) * w); if (v > 0 && n === 0) n = 1; return Math.max(0, Math.min(w, n)); };
  S.bar = function (v, max, w) { w = w || 10; return S.blocks(S.fill(v, max, w), w); };
  S.seedBar = function (full) { full = Number(full) || 0; return '<span class="bar ' + (full >= 10 ? 'i' : full >= 3 ? 'v' : 'e') + '">' + S.blocks(Math.min(10, full), 10) + '</span>'; };
  // grow a bar element from empty to n of w blocks
  S.grow = function (el, n, w, ms) { var i = 0; if (S.reduced) { el.innerHTML = S.blocks(n, w); return; } (function f() { el.innerHTML = S.blocks(i, w); if (i++ < n) setTimeout(f, ms || 28); })(); };
  S.spark = function (vals, w) {
    var B = '▁▂▃▄▅▆▇█'; vals = (vals || []).map(Number); if (!vals.length) return '';
    if (w && vals.length > w) { var out = [], step = vals.length / w; for (var i = 0; i < w; i++) out.push(vals[Math.floor(i * step)]); vals = out; }
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), r = mx - mn || 1;
    return vals.map(function (v) { return B[Math.min(7, Math.round((v - mn) / r * 7))]; }).join('');
  };
  S.copy = function (el, text) {
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { el.classList.add('did'); setTimeout(function () { el.classList.remove('did'); }, 1400); }).catch(function () {});
    });
  };
  S.reason = function (r) {
    if (!r) return '';
    if (/storage/i.test(r)) return 'storage is not connected yet';
    if (/STUDIO/.test(r)) return 'the studio wallet is not set yet';
    if (/Hetzner|HCLOUD/i.test(r)) return 'the server key is not set yet';
    if (/SECRET/.test(r)) return 'the node key is not set yet';
    return r;
  };

  // ------------------------------------------------------------ chain facts anyone can check
  S.PROG = { pump: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', fees: 'pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ', system: '11111111111111111111111111111111' };
  S.solscan = function (kind, id, label) { return '<a target="_blank" rel="noopener" href="https://solscan.io/' + kind + '/' + esc(id) + '">' + (label || esc(S.short(id, 6, 6))) + ' ↗</a>'; };
  S.gh = function (path, label) { return '<a target="_blank" rel="noopener" href="https://github.com/madii506/seed/blob/main/' + path + '">' + (label || path) + ' ↗</a>'; };
  // a coin's vault = createWithSeed(studio, first 32 chars of the mint, system program) = sha256(studio | seed | program)
  S.deriveVault = function (studio, mint) {
    var base = MW.unb58(studio), seed = new TextEncoder().encode(String(mint).slice(0, 32)), owner = new Uint8Array(32);
    if (base.length !== 32) return Promise.reject(new Error('the studio address is not a public key'));
    var buf = new Uint8Array(64 + seed.length); buf.set(base, 0); buf.set(seed, 32); buf.set(owner, 32 + seed.length);
    return crypto.subtle.digest('SHA-256', buf).then(function (h) { return MW.b58(new Uint8Array(h)); });
  };
  S.isKey = function (s) { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) && MW.unb58(s).length === 32; } catch (e) { return false; } };

  // fzf-like score: every query letter in order, extra for runs and word starts; returns [score, positions] or null
  S.fuzzy = function (q, s) {
    q = String(q || '').toLowerCase(); var t = String(s || '').toLowerCase();
    if (!q) return [1, []];
    // a contiguous hit beats letters scattered across the string; prefer one that starts a word
    var at = -1, k = t.indexOf(q), wb = function (x) { return x === 0 || /[\/\-_.\s$]/.test(t[x - 1]); };
    while (k >= 0) { if (wb(k)) { at = k; break; } if (at < 0) at = k; k = t.indexOf(q, k + 1); }
    // words typed with spaces each match in order, each preferably at the start of a word: "glm 5" finds GLM-5.x
    if (at < 0 && /\s/.test(q.trim())) {
      var toks = q.trim().split(/\s+/), from = 0, tot = 0, hs = [];
      for (var ti = 0; ti < toks.length && tot !== null; ti++) {
        var tk = toks[ti], best = -1, x = t.indexOf(tk, from);
        while (x >= 0) { if (wb(x)) { best = x; break; } if (best < 0) best = x; x = t.indexOf(tk, x + 1); }
        if (best < 0) { tot = null; break; }
        for (var r2 = 1; r2 <= tk.length; r2++) { hs.push(best + r2 - 1); tot += 1 + r2 * 2; }
        tot += (wb(best) ? 6 : 0) + (ti && best - from <= 1 ? 8 : 0); from = best + tk.length;
      }
      if (tot !== null) return [tot - hs[0] * 0.15 - t.length * 0.02 + 8, hs];
    }
    if (at >= 0) {
      var hit = [], base = 0; for (var r = 1; r <= q.length; r++) { hit.push(at + r - 1); base += 1 + r * 2; }
      var seg = t.slice(t.lastIndexOf('/') + 1);
      return [base + (wb(at) ? 6 : 0) + (seg === q || t === q ? 40 : 0) - at * 0.15 - t.length * 0.02 + (at === 0 ? 20 : 8), hit];
    }
    q = q.replace(/\s+/g, ''); if (!q) return [1, []];
    var i = 0, j = 0, sc = 0, run = 0, pos = [];
    while (i < q.length && j < t.length) {
      if (q[i] === t[j]) { run++; sc += 1 + run * 2 + (j === 0 || /[\/\-_.\s$]/.test(t[j - 1]) ? 6 : 0); pos.push(j); i++; } else run = 0;
      j++;
    }
    if (i < q.length) return null;
    return [sc - pos[0] * 0.15 - t.length * 0.02 + (t.indexOf(q) === 0 ? 20 : t.indexOf(q) > 0 ? 8 : 0), pos];
  };
  S.mark = function (s, pos) { var set = {}; (pos || []).forEach(function (p) { set[p] = 1; }); var o = ''; for (var i = 0; i < s.length; i++) o += set[i] ? '<b>' + esc(s[i]) + '</b>' : esc(s[i]); return o; };
  S.usd = function (x) { x = Number(x); if (!isFinite(x)) return '—'; if (x >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B'; if (x >= 1e6) return '$' + (x / 1e6).toFixed(2) + 'M'; if (x >= 1e3) return '$' + (x / 1e3).toFixed(1) + 'K'; if (x >= 1) return '$' + x.toFixed(2); return '$' + x.toPrecision(3); };

  // ------------------------------------------------------------ ascii art
  S.LOGO = [
    '███████╗███████╗███████╗██████╗ ',
    '██╔════╝██╔════╝██╔════╝██╔══██╗',
    '███████╗█████╗  █████╗  ██║  ██║',
    '╚════██║██╔══╝  ██╔══╝  ██║  ██║',
    '███████║███████╗███████╗██████╔╝',
    '╚══════╝╚══════╝╚══════╝╚═════╝ '
  ];
  S.ICON = [
    '......................', '..####..........####..', '.#######......#######.', '.########....########.', '..####.###..###.####..',
    '...####.##..##.####...', '.....############.....', '........######........', '..........##..........', '..........##..........',
    '..........##..........', '..........##..........', '......##########......', '....###........###....', '......#..####..#......',
    '....###..####..###....', '......#..####..#......', '....###........###....', '......##########......', '......................'
  ];
  S.halfBlocks = function (grid, show) {
    var out = [];
    for (var y = 0; y < grid.length; y += 2) {
      var a = grid[y] || '', b = grid[y + 1] || '', line = '';
      for (var x = 0; x < a.length; x++) {
        var t = a[x] === '#' && (!show || show(x, y)), u = b[x] === '#' && (!show || show(x, y + 1));
        line += t && u ? '█' : t ? '▀' : u ? '▄' : ' ';
      }
      out.push(line);
    }
    return out.join('\n');
  };
  S.plantFrames = function () {
    var g = S.ICON, H = g.length, frames = [];
    for (var lim = H; lim >= 0; lim -= 1) frames.push(S.halfBlocks(g, (function (L) { return function (x, y) { return y >= L; }; })(lim)));
    return frames;
  };
  // the sprout with its leaves hanging down and its stem bent
  S.wilt = function () {
    var g = S.ICON.slice(), top = g.slice(1, 6).reverse();
    for (var i = 0; i < 5; i++) g[i + 1] = top[i];
    return g.map(function (row, y) { var s = y < 6 ? 2 : y < 8 ? 1 : 0; return s ? ('.'.repeat(s) + row).slice(0, row.length) : row; });
  };

  // ------------------------------------------------------------ motion
  var GL = '█▓▒░#@%&*+=-:.<>/\\|_01';
  S.scramble = function (el, text, ms) {
    if (S.reduced) { el.textContent = text; return Promise.resolve(); }
    ms = ms || 900; var t0 = performance.now(), n = text.length;
    return new Promise(function (done) {
      (function f(now) {
        var p = Math.min(1, (now - t0) / ms), k = Math.floor(p * n), s = '';
        for (var i = 0; i < n; i++) { var ch = text[i]; s += i < k || ch === '\n' || ch === ' ' ? ch : GL[(Math.random() * GL.length) | 0]; }
        el.textContent = s; if (p < 1) requestAnimationFrame(f); else { el.textContent = text; done(); }
      })(t0);
      setTimeout(function () { el.textContent = text; done(); }, ms + 400);
    });
  };
  S.type = function (el, text, speed) {
    if (S.reduced) { el.textContent = text; return Promise.resolve(); }
    speed = speed || 14; var i = 0, step = Math.max(1, Math.round(text.length / 70));
    return new Promise(function (done) { (function f() { i += step; el.textContent = text.slice(0, i); if (i < text.length) setTimeout(f, speed); else done(); })(); });
  };
  S.count = function (el, to, fmt, ms) {
    to = Number(to) || 0; fmt = fmt || S.num;
    if (S.reduced) { el.textContent = fmt(to); return; }
    ms = ms || 900; var t0 = performance.now();
    (function f(now) { var p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(f); else el.textContent = fmt(to); })(t0);
    setTimeout(function () { el.textContent = fmt(to); }, ms + 300);
  };
  S.SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (e) { if (!e.isIntersecting) return; io.unobserve(e.target); var f = e.target.__seen; e.target.__seen = null; if (f) f(); });
  }, { rootMargin: '0px 0px -6% 0px' }) : null;
  S.whenSeen = function (el, fn) { if (!io) return fn(); el.__seen = fn; io.observe(el); };
})();
