/* SEED · the terminal: shell, sidebar, router, prompt, commands */
(function () {
  'use strict';
  var $ = S.$, $$ = S.$$, esc = S.esc;
  var T = S.t = {}, V = S.views = S.views || {};
  var screen, input, ps1, CWD = '~', VIEW = null, gen = 0, cleanups = [], STICK = false, MODE = null;
  var CMDS = {}, HIST = [], hi = 0;
  try { HIST = JSON.parse(localStorage.getItem('seed:hist') || '[]').slice(-60); } catch (e) { HIST = []; }
  hi = HIST.length;

  var ROUTES = [
    { k: 'home', path: '/', label: 'home', n: '~' },
    { k: 'archive', path: '/archive', label: 'archive' },
    { k: 'launch', path: '/launch', label: 'launch', n: 'adopt' },
    { k: 'coins', path: '/coins', label: 'coins' },
    { k: 'engine', path: '/engine', label: 'engine' },
    { k: 'chat', path: '/chat', label: 'chat' },
    { k: 'docs', path: '/docs', label: 'docs', n: 'man' }
  ];

  // ------------------------------------------------------------ lifecycle of a view
  T.gen = function () { return gen; };
  T.alive = function (g) { return g === gen; };
  T.every = function (fn, ms) { var id = setInterval(function () { if (!document.hidden) fn(); }, ms); cleanups.push(function () { clearInterval(id); }); return id; };
  T.later = function (fn, ms) { var id = setTimeout(fn, ms); cleanups.push(function () { clearTimeout(id); }); return id; };
  T.listen = function (target, ev, fn) { target.addEventListener(ev, fn); cleanups.push(function () { target.removeEventListener(ev, fn); }); };
  T.onClear = function (fn) { cleanups.push(fn); };
  T.loop = function (fn) { var g = gen, last = 0; (function f(t) { if (g !== gen) return; if (!document.hidden) fn(t, t - last); last = t; requestAnimationFrame(f); })(performance.now()); };
  function teardown() { cleanups.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); gen++; T.mode(null); }

  // ------------------------------------------------------------ output
  function ps1Html(cwd) { return '<span class="ps1"><span class="u">seeder</span><span class="h">@seed:</span><span class="p">' + esc(cwd) + '</span><span class="d">$</span></span>'; }
  T.cwd = function (c) {
    if (c != null) CWD = c;
    if (ps1) ps1.innerHTML = MODE ? MODE.ps1 : ps1Html(CWD).replace('class="ps1"', 'class="ps1x"');
    var w = $('#cwd'); if (w) w.innerHTML = '<span class="u">seeder@seed</span>:<span class="p">' + esc(CWD) + '</span>';
    return CWD;
  };
  // keep the newest output in view, but only for commands run on top of a page, and only at the bottom
  function stick(el) {
    if (!STICK || !screen) return;
    if (el && el.closest && el.closest('.blk') !== screen.lastElementChild) return;
    screen.scrollTop = screen.scrollHeight;
  }
  T.stick = function () { stick(); };
  // a click inside a page (a suggestion, a button) that adds output should follow it down
  T.stickOn = function () { STICK = true; };
  T.clear = function () { teardown(); screen.innerHTML = ''; screen.scrollTop = 0; };
  function typeInto(el, text) {
    if (S.reduced) { el.textContent = text; return Promise.resolve(); }
    var per = Math.max(1, Math.ceil(text.length / 26)), i = 0, g = gen;
    return new Promise(function (done) {
      (function f() {
        i += per; el.textContent = text.slice(0, i);
        if (i < text.length && g === gen) setTimeout(f, 14 + Math.random() * 18); else { el.textContent = text; done(); }
      })();
    });
  }
  T.block = function (cmd, o) {
    o = o || {};
    var el = document.createElement('div'); el.className = 'blk' + (o.cls ? ' ' + o.cls : '');
    var cl = document.createElement('div'); cl.className = 'cl';
    cl.innerHTML = (o.bare ? '' : '<span class="rt">' + (o.lazy ? '' : S.hms(Date.now())) + '</span>' + ps1Html(o.cwd || CWD)) + '<span class="c"></span>';
    var c = cl.lastChild, out = document.createElement('div'); out.className = 'out';
    el.appendChild(cl); el.appendChild(out);
    (o.into || screen).appendChild(el);
    var typed;
    if (o.lazy) { typed = null; el.__cmd = cmd; cl.style.visibility = 'hidden'; }
    else if (o.type && cmd) { var cur = document.createElement('span'); cur.className = 'cur'; cl.appendChild(cur); typed = typeInto(c, cmd).then(function () { cur.remove(); }); }
    else { c.textContent = cmd; typed = Promise.resolve(); }
    stick(el);
    return { el: el, cl: cl, out: out, typed: typed, c: c };
  };
  // a lazy block types its command when it scrolls into view, then renders
  T.wake = function (b, render) {
    var g = gen; b.cl.style.visibility = ''; var rt = b.cl.querySelector('.rt'); if (rt) rt.textContent = S.hms(Date.now());
    var cur = document.createElement('span'); cur.className = 'cur'; b.cl.appendChild(cur);
    return typeInto(b.c, b.el.__cmd).then(function () {
      cur.remove(); if (g !== gen) return;
      try { var r = render(b.out); if (r && r.catch) r.catch(function (e) { T.fail(b.out, e); }); } catch (e) { T.fail(b.out, e); }
    });
  };
  T.line = function (out, html, cls) { var d = document.createElement('div'); d.className = 'l' + (cls ? ' ' + cls : ''); d.innerHTML = html == null ? '' : html; out.appendChild(d); stick(d); return d; };
  T.lines = function (out, arr, cls) {
    return arr.map(function (h, i) { var d = T.line(out, h, cls); if (!S.reduced && i < 40) { d.classList.add('in-a'); d.style.animationDelay = Math.min(i * 22, 700) + 'ms'; } return d; });
  };
  T.html = function (out, html) { var d = document.createElement('div'); d.innerHTML = html; while (d.firstChild) out.appendChild(d.firstChild); stick(out); return out.lastElementChild; };
  T.fail = function (out, e) { T.line(out, '<span class="co">' + esc((e && e.message) || 'something went wrong') + '</span>'); };
  T.spin = function (el, text) {
    var i = 0, id = setInterval(function () { if (!el.isConnected) return clearInterval(id); el.innerHTML = '<span class="am">' + S.SPIN[i++ % 10] + '</span> ' + text; }, 80);
    el.innerHTML = '<span class="am">' + S.SPIN[0] + '</span> ' + text;
    return function () { clearInterval(id); };
  };

  // ------------------------------------------------------------ modes (chat repl)
  T.mode = function (m) {
    var was = MODE; MODE = m || null;
    if (was && was.exit && was !== MODE) { try { was.exit(); } catch (e) {} }
    T.cwd();
    if (input) input.placeholder = MODE ? (MODE.hint || 'say something · exit to leave') : 'type help';
  };
  T.inMode = function () { return !!MODE; };

  // ------------------------------------------------------------ commands
  var PRIMARY = {};
  T.def = function (name, c) { if (typeof c === 'function') c = { run: c }; CMDS[name] = c; PRIMARY[name] = 1; (c.alias || []).forEach(function (a) { CMDS[a] = c; }); };
  T.cmds = function () { return CMDS; };
  function words(t) { return String(t).trim().split(/\s+/).filter(Boolean); }

  T.exec = function (raw, o) {
    o = o || {};
    var text = String(raw == null ? '' : raw).trim();
    if (o.prompt) {
      if (text) { if (HIST[HIST.length - 1] !== text) HIST.push(text); HIST = HIST.slice(-60); hi = HIST.length; try { localStorage.setItem('seed:hist', JSON.stringify(HIST)); } catch (e) {} }
      if (MODE && !/^(exit|quit|\/exit|\/quit|:q)$/i.test(text)) { STICK = true; MODE.line(text); return; }
      if (!text) { STICK = true; T.block(''); return; }
    }
    if (!text) return;
    var w = words(text), name = w[0].toLowerCase(), args = w.slice(1);
    if (name === 'seed' || name === './seed') {
      if (!args.length) name = 'home';
      else if (/^(-h|--help)$/.test(args[0])) { name = 'help'; args = args.slice(1); }
      else if (/^-/.test(args[0])) name = 'home';
      else { name = args[0].toLowerCase(); args = args.slice(1); }
    }
    if (name === 'man') name = 'docs';
    if ((name === 'cd' || name === 'open') && args[0]) {
      var p = args[0].replace(/^~\/?/, '').replace(/^\//, '').replace(/\/$/, '').toLowerCase();
      if (!p || p === '..' || p === 'home') name = 'home'; else if (CMDS[p] && CMDS[p].view) name = p;
      else { STICK = true; var bb = T.block(text, { type: o.typed }); bb.typed.then(function () { CMDS.notfound.run(bb.out, [args[0]]); }); return; }
      args = args.slice(1);
    } else if (name === 'cd' || name === 'open') name = 'home';
    if (/^(exit|quit|:q)$/.test(name) && MODE) { var bx = T.block(text); T.mode(null); T.line(bx.out, '<span class="dim">left the chat</span>'); return; }
    var c = CMDS[name];
    if (!c) { STICK = true; var b = T.block(text, { type: o.typed }); b.typed.then(function () { T.line(b.out, '<span class="co">' + esc(w[0]) + ': command not found</span> <span class="dim">· type</span> <a href="#" data-run="help">help</a>'); }); return; }
    if (c.view) return view(name, c, args, text, o);
    STICK = true;
    var blk = T.block(text, { type: o.typed });
    blk.typed.then(function () { try { var r = c.run(blk.out, args, text); if (r && r.catch) r.catch(function (e) { T.fail(blk.out, e); }); } catch (e) { T.fail(blk.out, e); } });
  };
  function view(name, c, args, text, o) {
    closeDrawer();
    T.clear(); STICK = false; VIEW = name;
    if (T.refresh) T.refresh();
    setNav(c.nav || name);
    var path = c.path ? c.path(args) : '/' + name;
    if (o.push !== false && (location.pathname + location.search) !== path) history.pushState({ seed: 1 }, '', path);
    T.cwd(c.cwd ? c.cwd(args) : '~/' + name);
    var blk = T.block(c.cmd ? c.cmd(args) : text, { type: o.typed !== false });
    var g = gen;
    if (input && matchMedia('(pointer:fine)').matches) { var ae = document.activeElement; if (!ae || ae === document.body || ae.tagName === 'A' || ae.tagName === 'BUTTON') input.focus({ preventScroll: true }); }
    blk.typed.then(function () { if (g !== gen) return; try { var r = V[c.view === true ? name : c.view]({ out: blk.out, blk: blk, args: args, gen: g }); if (r && r.catch) r.catch(function (e) { T.fail(blk.out, e); }); } catch (e) { T.fail(blk.out, e); console.error(e); } });
  }
  T.view = function () { return VIEW; };

  // map a location to a command line
  function routeOf(loc) {
    var p = loc.pathname.replace(/\/+$/, '') || '/', qs = new URLSearchParams(loc.search);
    if (p === '/' || p === '/index.html') return 'seed';
    if (p === '/archive' || p === '/models') return 'seed archive' + (qs.get('q') ? ' ' + qs.get('q') : '');
    if (p === '/launch') return 'seed launch' + (qs.get('model') ? ' ' + qs.get('model') : '');
    if (p === '/coins') return 'seed coins';
    var m = /^\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(p); if (m) return 'seed coin ' + m[1];
    var md = /^\/model\/(.+)$/.exec(p); if (md) { try { return 'seed model ' + decodeURIComponent(md[1]); } catch (e) { return 'seed model ' + md[1]; } }
    if (p === '/engine') return 'seed engine';
    if (p === '/chat') return 'seed chat' + (qs.get('model') ? ' ' + qs.get('model') : '');
    if (p === '/docs') return 'man seed';
    return 'cd ' + p;
  }
  T.go = function (href, o) {
    var u = new URL(href, location.origin);
    T.exec(routeOf(u), { typed: !(o && o.typed === false), push: true });
  };

  // ------------------------------------------------------------ built-in commands
  T.def('help', { alias: ['?', '-h', '--help'], run: function (o) {
    var row = function (a, b) { return '    <span class="gg">' + esc(a.padEnd(24)) + '</span><span class="dim">' + esc(b) + '</span>'; };
    T.lines(o, [
      '<span class="cr">seed</span> <span class="dim">· tokens that keep AI alive · every page is a command · click anything in [ brackets ]</span>', '',
      '  <span class="hi">pages</span>',
      row('seed', 'home: what SEED is and the archive right now'), row('archive [grep]', 'every open model in the archive, live from openface.co'),
      row('launch [org/model]', 'adopt a model with a coin: two signatures in your wallet'), row('coins', 'every coin and the model it keeps alive'),
      row('coin <$TICKER|mint>', 'one coin: fees, vault, nodes, health'), row('engine', 'the servers, the rules, the prices, the ledger'),
      row('chat [org/model]', 'talk to a hosted copy of a model'), row('man seed', 'the docs'),
      row('model <org/model>', 'a model\'s own page: swarm, slices, files, how to seed it'), '',
      '  <span class="hi">tools</span>',
      row('status', 'the archive and SEED right now'), row('map', 'every model in the archive as one cell'), row('insights', 'what the archive numbers add up to'),
      row('top', 'the biggest endangered models with no coin'), row('info <org/model>', 'a quick look at one model, inline'), row('pull <org/model>', 'the command to seed a model yourself'),
      row('how · why · ladder', 'how a coin keeps its model alive'), row('log', 'the live event log'),
      row('verify <$TICKER|mint>', 'check a coin against the chain, step by step'), row('vault <mint>', 'derive a coin\'s vault in your browser'),
      row('api · cloudinit', 'the endpoints, and what every node runs'), row('doctor', 'is every upstream answering right now'),
      row('whoami · connect', 'your wallet'), row('ping · neofetch · history', 'the usual, and clear'), '',
      '  <span class="hi">keys</span>',
      '    <span class="dim">ctrl+k finds anything · 1-7 pages · / focus the prompt · tab or → completes · ↑ ↓ history · ctrl+l clears · esc leaves the chat</span>'
    ]);
  } });
  T.def('clear', { alias: ['cls', 'reset'], run: function () { T.clear(); } });
  T.def('history', function (o) { if (!HIST.length) return T.line(o, '<span class="dim">nothing yet</span>'); T.lines(o, HIST.slice(-20).map(function (h, i) { return '<span class="dim">' + String(HIST.length - Math.min(20, HIST.length) + i + 1).padStart(4) + '</span>  <a href="#" data-run="' + esc(h) + '">' + esc(h) + '</a>'; })); });
  T.def('date', function (o) { T.line(o, new Date().toUTCString()); });
  T.def('echo', function (o, a) { T.line(o, esc(a.join(' '))); });
  T.def('pwd', function (o) { T.line(o, esc(CWD.replace('~', '/home/seeder'))); });
  T.def('ls', function (o) { T.line(o, ROUTES.map(function (r) { return '<a href="' + r.path + '" class="bl">' + r.k + '/</a>'; }).join('   ')); });
  T.def('sudo', { alias: ['su', 'rm'], run: function (o) { T.line(o, '<span class="co">nice try. nothing here has root, and nothing here deletes a model.</span>'); } });
  T.def('whoami', function (o) {
    if (!(window.MW && MW.address)) return T.lines(o, ['<span class="dim">no wallet connected.</span> <button class="b g" data-act="connect">connect</button>']);
    T.lines(o, ['<span class="hi">' + esc(MW.address) + '</span> <span class="dim">· ' + esc(MW.name || 'wallet') + '</span>',
      '<span class="acts"><button class="b" data-copy="' + esc(MW.address) + '">copy</button><a class="b" target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(MW.address) + '">solscan ↗</a><button class="b co" data-act="disconnect">disconnect</button></span>']);
  });
  T.def('connect', { alias: ['login'], run: function (o) { if (window.MW && MW.address) return T.line(o, 'already connected: ' + esc(S.short(MW.address, 6, 6))); if (window.MW) MW.picker(); T.line(o, '<span class="dim">opening the wallet picker…</span>'); } });
  T.def('disconnect', { alias: ['logout'], run: function (o) { if (!(window.MW && MW.address)) return T.line(o, '<span class="dim">no wallet connected</span>'); MW.disconnect().then(function () { T.line(o, 'disconnected'); }); } });
  T.def('exit', { alias: ['quit'], run: function (o) { T.line(o, '<span class="dim">there is no exit. the weights stay online.</span>'); } });
  T.def('neofetch', { alias: ['fetch', 'uname'], run: function (o) {
    return S.stats().then(function (j) {
      var of = j.openface || {}, art = S.halfBlocks(S.ICON).split('\n');
      var info = ['<span class="gg">seeder</span>@<span class="gg">seed</span>', '<span class="dim">───────────</span>', '<span class="gg">os</span>       seed', '<span class="gg">archive</span>  ' + (j.openface ? S.num(of.repos) + ' repos on openface.co' : 'offline'),
        '<span class="gg">swarm</span>    ' + (j.openface ? S.num(of.seeders) + ' seeders' : '—'), '<span class="gg">coins</span>    ' + S.num(j.seed.coins), '<span class="gg">nodes</span>    ' + S.num(j.seed.nodes), '<span class="gg">engine</span>   ' + (j.engine.on ? 'on' : 'off'), '<span class="gg">wallet</span>   ' + (window.MW && MW.address ? esc(S.short(MW.address, 4, 4)) : 'none'), '<span class="gg">shell</span>    seedsh'];
      T.html(o, '<div class="fetch"><pre class="plant">' + esc(art.join('\n')) + '</pre><div>' + info.map(function (x) { return '<div class="l">' + x + '</div>'; }).join('') + '</div></div>');
    });
  } });
  T.def('ping', function (o, a) {
    var n = 0, times = [];
    T.line(o, 'PING seed\'s api (/api/seed?a=stats, which reads openface.co and caches it up to 60 s)');
    function one() {
      var t0 = performance.now();
      return fetch('/api/seed?a=stats', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
        var ms = Math.round(performance.now() - t0); times.push(ms);
        T.line(o, (j.openface ? 'reply' : 'reply without archive data') + ' from seed: seq=' + (++n) + ' time=<span class="hi">' + ms + ' ms</span>');
      }).catch(function () { T.line(o, '<span class="co">request timeout for seq=' + (++n) + '</span>'); });
    }
    return one().then(function () { return S.sleep(700); }).then(one).then(function () { return S.sleep(700); }).then(one).then(function () {
      if (times.length) T.line(o, '<span class="dim">--- ' + times.length + ' replies, min/avg/max = ' + Math.min.apply(null, times) + '/' + Math.round(times.reduce(function (x, y) { return x + y; }, 0) / times.length) + '/' + Math.max.apply(null, times) + ' ms</span>');
    });
  });
  T.def('uptime', function (o) { var s = Math.round(performance.now() / 1000); T.line(o, 'up ' + (s >= 3600 ? Math.floor(s / 3600) + 'h ' : '') + Math.floor(s % 3600 / 60) + 'm ' + (s % 60) + 's in this tab · the weights stay up after you close it'); });
  T.def('notfound', function (o, a) {
    var p = a.join(' ') || '?';
    T.lines(o, ['<span class="co">seedsh: cd: ' + esc(p) + ': no such file or directory</span>', '']);
    T.html(o, '<pre class="nf">' + esc(S.halfBlocks(S.wilt())) + '</pre>');
    T.lines(o, ['', 'this page was never seeded. nothing here to keep alive.', '<span class="acts"><a class="b g" href="/">seed</a><a class="b" href="/archive">archive</a><a class="b" href="/launch">launch</a><button class="b" data-run="help">help</button></span>']);
  });

  // ------------------------------------------------------------ prompt
  function complete() {
    var v = input.value, w = v.split(/\s+/);
    if (w.length <= 1) {
      var ks = Object.keys(CMDS).filter(function (k) { return k.indexOf(v.toLowerCase()) === 0 && k.length > 1 && !/^[-?]/.test(k) && k !== 'notfound'; }).sort();
      if (ks.length === 1) input.value = ks[0] + ' ';
      else if (ks.length) { STICK = true; var b = T.block(v); T.line(b.out, '<span class="dim">' + ks.join('   ') + '</span>'); }
      return;
    }
    var cmd = w[0].toLowerCase(), part = w.slice(1).join(' ').toLowerCase();
    if (/^(model|launch|chat|talk|pull|adopt|archive)$/.test(cmd)) {
      S.models().then(function (ms) {
        var hit = ms.filter(function (m) { return m.id.toLowerCase().indexOf(part) >= 0; });
        if (hit.length === 1) input.value = w[0] + ' ' + hit[0].id + ' ';
        else if (hit.length) { STICK = true; var b = T.block(v); T.line(b.out, '<span class="dim">' + hit.slice(0, 14).map(function (m) { return esc(m.id); }).join('   ') + (hit.length > 14 ? '   … ' + (hit.length - 14) + ' more' : '') + '</span>'); }
      }).catch(function () {});
    } else if (cmd === 'coin') {
      S.coins().then(function (cs) { var hit = cs.filter(function (c) { return ('$' + c.symbol).toLowerCase().indexOf(part.replace(/^\$?/, '$')) === 0; }); if (hit.length === 1) input.value = 'coin $' + hit[0].symbol; }).catch(function () {});
    }
  }
  // fish-style suggestion: the rest of a likely command, dimmed after what you typed
  var MODELS = [], ghost = null, chW = 0;
  function suggest(v) {
    if (!v || MODE || /\s$/.test(v) && v.trim().split(/\s+/).length > 2) return '';
    var lv = v.toLowerCase();
    for (var i = HIST.length - 1; i >= 0; i--) if (HIST[i].toLowerCase().indexOf(lv) === 0 && HIST[i].length > v.length) return HIST[i].slice(v.length);
    var w = v.split(' ');
    if (w.length === 1) {
      var ks = Object.keys(CMDS).filter(function (k) { return k.indexOf(lv) === 0 && k.length > lv.length && /^[a-z]{2,}$/.test(k) && k !== 'notfound'; }).sort(function (a, b) { return (PRIMARY[b] ? 1 : 0) - (PRIMARY[a] ? 1 : 0) || a.length - b.length; });
      return ks[0] ? ks[0].slice(v.length) : '';
    }
    if (w.length === 2 && w[1] && /^(model|launch|chat|talk|pull|adopt|archive|info)$/.test(w[0].toLowerCase())) {
      var q = w[1].toLowerCase(), m = MODELS.find(function (x) { return x.id.toLowerCase().indexOf(q) === 0; });
      return m ? m.id.slice(w[1].length) : '';
    }
    return '';
  }
  function paintGhost() {
    if (!ghost) return;
    var v = input.value, rest = document.activeElement === input && input.selectionStart === v.length ? suggest(v) : '';
    if (!rest) { ghost.textContent = ''; return; }
    if (!chW) { var m = document.createElement('span'); m.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:inherit'; m.textContent = 'MMMMMMMMMM'; input.parentNode.appendChild(m); chW = m.getBoundingClientRect().width / 10; m.remove(); }
    ghost.style.left = (input.offsetLeft + v.length * chW - input.scrollLeft) + 'px';
    ghost.style.top = input.offsetTop + 'px'; ghost.style.lineHeight = input.offsetHeight + 'px';
    ghost.textContent = rest;
  }
  function acceptGhost() { var g = ghost && ghost.textContent; if (!g) return false; input.value += g; paintGhost(); return true; }
  function prompt() {
    var form = $('#cmd'); input = $('#q'); ps1 = $('#ps1');
    ghost = document.createElement('span'); ghost.className = 'ghost'; ghost.setAttribute('aria-hidden', 'true'); form.appendChild(ghost);
    S.models().then(function (ms) { MODELS = ms; }).catch(function () {});
    ['input', 'focus', 'blur', 'click', 'keyup'].forEach(function (ev) { input.addEventListener(ev, paintGhost); });
    addEventListener('resize', function () { chW = 0; paintGhost(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value; input.value = ''; paintGhost(); T.exec(v, { prompt: true }); });
    // the empty prompt suggests a command every few seconds
    var TIPS = ['type help', 'try top', 'try map', 'try status', 'try model glm', 'try chat', 'try neofetch', 'try ping'], tip = 0;
    setInterval(function () { if (document.hidden || MODE || input.value) return; input.placeholder = TIPS[++tip % TIPS.length]; }, 3600);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp') { if (hi > 0) { hi--; input.value = HIST[hi] || ''; } e.preventDefault(); }
      else if (e.key === 'ArrowDown') { if (hi < HIST.length) { hi++; input.value = HIST[hi] || ''; } e.preventDefault(); }
      else if (e.key === 'ArrowRight' && input.selectionStart === input.value.length && ghost.textContent) { e.preventDefault(); acceptGhost(); }
      else if (e.key === 'Tab') { e.preventDefault(); if (!acceptGhost()) complete(); }
      else if (/^[1-7]$/.test(e.key) && !input.value && !MODE) { e.preventDefault(); T.go(ROUTES[Number(e.key) - 1].path); }
      else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); T.clear(); }
      else if (e.key === 'c' && e.ctrlKey && input.selectionStart === input.selectionEnd && !String(window.getSelection())) { e.preventDefault(); STICK = true; var b = T.block(input.value + '^C'); input.value = ''; if (MODE) { T.mode(null); T.line(b.out, '<span class="dim">left the chat</span>'); } }
      else if (e.key === 'Escape') { if (MODE) { e.preventDefault(); T.exec('exit', { prompt: true }); } else input.value = ''; }
    });
  }

  // ------------------------------------------------------------ clicks: links, data-run, data-act, data-copy
  function clicks() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-run],[data-act],[data-copy],a[href]'); if (!t) return;
      if (t.hasAttribute('data-copy')) { e.preventDefault(); var txt = t.getAttribute('data-copy'); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { t.classList.add('did'); setTimeout(function () { t.classList.remove('did'); }, 1300); }).catch(function () {}); return; }
      if (t.hasAttribute('data-run')) { e.preventDefault(); closeDrawer(); T.exec(t.getAttribute('data-run'), { typed: true }); return; }
      if (t.hasAttribute('data-act')) {
        e.preventDefault(); var a = t.getAttribute('data-act');
        if (a === 'connect' && window.MW) MW.picker();
        if (a === 'disconnect' && window.MW) MW.disconnect();
        return;
      }
      var href = t.getAttribute('href');
      if (!href || t.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      if (href === '#') { e.preventDefault(); return; }
      if (href.charAt(0) !== '/' || /^\/(api|assets)\//.test(href) || (!/^\/model\//.test(href) && /\.\w{2,4}$/.test(href.split('?')[0]))) return;
      e.preventDefault(); if (href.indexOf('#') > 0) S.wantHash = href.split('#')[1]; T.go(href.split('#')[0]);
    });
    window.addEventListener('popstate', function () { T.exec(routeOf(location), { typed: false, push: false }); });
    // focus the prompt on a plain click in the screen (mouse only, never while selecting text)
    $('#screen').addEventListener('mouseup', function (e) {
      if (!matchMedia('(pointer:fine)').matches) return;
      if (e.target.closest('a,button,input,textarea,select,label,canvas,summary,[data-run]')) return;
      if (String(window.getSelection())) return;
      input.focus({ preventScroll: true });
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); T.find(); return; }
      var tag = (document.activeElement || {}).tagName || '';
      var typing = /INPUT|TEXTAREA|SELECT/.test(tag) || (document.activeElement && document.activeElement.isContentEditable);
      if (e.key === 'Escape') { closeDrawer(); var mw = $('#mw'); if (mw) return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || $('#mw') || $('#pal')) return;
      if (/^[1-7]$/.test(e.key)) { e.preventDefault(); var r = ROUTES[Number(e.key) - 1]; T.go(r.path); return; }
      if (e.key === '/' || e.key === ':') { e.preventDefault(); input.focus(); return; }
      if (e.key.length === 1 && /\S/.test(e.key)) input.focus();
    });
  }

  // ------------------------------------------------------------ finder: fzf for pages, commands, models and coins
  var PAGES = [['home', 'seed', 'what seed is, the archive map, live status'], ['archive', 'seed archive', 'every open model on openface.co'], ['launch', 'seed launch', 'adopt a model with a coin'],
    ['coins', 'seed coins', 'every coin and its model'], ['engine', 'seed engine', 'servers, rules, prices, upstreams'], ['chat', 'seed chat', 'talk to a hosted copy of a model'], ['docs', 'man seed', 'every rule, every source, how to verify']];
  var TOOLS = [['status', 'the archive and seed right now'], ['map', 'every model as one cell'], ['insights', 'what the archive numbers add up to'], ['top', 'the biggest endangered models with no coin'],
    ['why', 'why an open model can disappear'], ['how', 'how a coin keeps its model online'], ['ladder', 'openface\'s three tiers'], ['log', 'the live event log'], ['doctor', 'is every upstream answering'],
    ['verify', 'check a coin against the chain'], ['vault', 'derive a coin\'s vault in your browser'], ['api', 'every endpoint'], ['cloudinit', 'what every node runs'], ['price', 'the SOL price the engine uses'],
    ['info', 'a quick look at one model'], ['ping', 'round trip to seed\'s api'], ['neofetch', 'seed, at a glance'], ['whoami', 'your wallet'], ['connect', 'connect a wallet'], ['history', 'what you typed'], ['help', 'every command']];
  T.find = function () {
    if ($('#pal')) { closeFind(); return; }
    var el = document.createElement('div'); el.id = 'pal'; el.className = 'pal';
    el.innerHTML = '<div class="pal-card" role="dialog" aria-label="find"><div class="pal-top"><span class="gg">find ›</span><input id="palq" placeholder="a model, a coin, a page or a command" autocomplete="off" spellcheck="false" aria-label="find"><span class="dim">esc</span></div><div class="pal-list" id="pall" role="listbox"></div><div class="pal-foot"><span id="palc" class="dim"></span><span class="dim">↑ ↓ move · enter open · ctrl+k</span></div></div>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('on'); });
    var q = $('#palq'), list = $('#pall'), sel = 0, shown = [];
    var all = PAGES.map(function (p) { return { k: 'page', t: p[0], s: p[2], run: p[1] }; }).concat(TOOLS.map(function (t) { return { k: 'cmd', t: t[0], s: t[1], run: t[0] }; }));
    Promise.all([S.models().catch(function () { return []; }), S.coins().catch(function () { return []; })]).then(function (r) {
      if (!el.isConnected) return;
      all = all.concat(r[1].map(function (c) { return { k: 'coin', t: '$' + c.symbol, s: c.model.id + ' · ' + c.nodes + ' nodes', run: 'seed coin ' + c.mint }; }),
        r[0].map(function (m) { var h = S.H[m.health] || S.H.endangered; var rest = ' · ' + S.bytes(m.size) + ' · ' + m.seeders + ' seeder' + (m.seeders === 1 ? '' : 's') + (m.coin ? ' · $' + m.coin.symbol : '');
          return { k: 'model', t: m.id, s: h.g + ' ' + h.t + rest, sh: '<span class="' + h.c + '">' + h.g + ' ' + h.t + '</span>' + esc(rest), h: h.c, run: 'seed model ' + m.id }; }));
      draw();
    });
    function draw() {
      var v = q.value.trim();
      shown = all.map(function (it) { var f = S.fuzzy(v, it.t), g2 = !f && v.length > 2 ? S.fuzzy(v, it.s) : null; if (g2) f = [g2[0] - 30, []]; return f ? { it: it, sc: f[0] + (it.k === 'page' ? 6 : it.k === 'cmd' ? 3 : 0), pos: f[1] } : null; })
        .filter(Boolean).sort(function (a, b) { return b.sc - a.sc; }).slice(0, 60);
      if (sel >= shown.length) sel = Math.max(0, shown.length - 1);
      list.innerHTML = shown.map(function (x, i) { return '<div class="pal-row' + (i === sel ? ' on' : '') + '" data-i="' + i + '" role="option"><span class="k ' + x.it.k + '">' + x.it.k + '</span><span class="t' + (x.it.h ? ' ' + x.it.h : '') + '">' + S.mark(x.it.t, x.pos) + '</span><span class="s">' + (x.it.sh || esc(x.it.s)) + '</span></div>'; }).join('') || '<div class="pal-row dim">nothing matches</div>';
      $('#palc').textContent = shown.length + ' of ' + all.length;
      var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    }
    function pick(i) { var x = shown[i]; if (!x) return; closeFind(); T.exec(x.it.run, { typed: true }); }
    q.addEventListener('input', function () { sel = 0; draw(); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
    });
    list.addEventListener('mousemove', function (e) { var r = e.target.closest('.pal-row[data-i]'); if (r && +r.getAttribute('data-i') !== sel) { sel = +r.getAttribute('data-i'); $$('.pal-row', list).forEach(function (x) { x.classList.toggle('on', +x.getAttribute('data-i') === sel); }); } });
    list.addEventListener('click', function (e) { var r = e.target.closest('.pal-row[data-i]'); if (r) pick(+r.getAttribute('data-i')); });
    el.addEventListener('mousedown', function (e) { if (e.target === el) closeFind(); });
    draw(); q.focus();
  };
  function closeFind() { var el = $('#pal'); if (!el) return; el.remove(); if (input && matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true }); }

  // ------------------------------------------------------------ nav + sidebar
  function setNav(k) {
    $$('#nav a, #wins a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-k') === k); });
    var w = $('#wins a.on'); if (w && w.scrollIntoView) w.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function closeDrawer() { document.body.classList.remove('drawer'); }
  function drawer() {
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('drawer'); });
    $('#scrim').addEventListener('click', closeDrawer);
  }
  function clock() { var c = $('#clock'); if (!c) return; var f = function () { c.textContent = S.hms(Date.now()) + ' utc'; }; f(); setInterval(f, 1000); }

  var W = 14, SEEN = [];
  function health(j) {
    var el = $('#health'), of = j && j.openface;
    if (!of) { el.innerHTML = '<div class="dim">openface.co is not answering. retrying every 30 s.</div>'; return; }
    var tot = (of.endangered + of.vulnerable + of.immortal) || 1;
    var rows = [['▲ endangered', 'e', of.endangered], ['◆ vulnerable', 'v', of.vulnerable], ['● immortal', 'i', of.immortal]];
    var fresh = !el.querySelector('.meter');
    el.innerHTML = rows.map(function (r) { return '<div class="meter"><span class="' + r[1] + '">' + r[0] + '</span><span class="mb bar ' + r[1] + '" data-n="' + S.fill(r[2], tot, W) + '">' + S.blocks(fresh ? 0 : S.fill(r[2], tot, W), W) + '</span><span class="mn">' + S.num(r[2]) + '</span></div>'; }).join('') +
      '<div class="sline"><span>seeders online</span><b>' + S.num(of.seeders) + '</b></div><div class="sline"><span>verified weights</span><b>' + S.bytes(of.verifiedBytes) + '</b></div>' +
      (SEEN.length > 1 ? '<div class="sline" title="seeders online, read every 30 s since you opened seed"><span>this visit</span><b><span class="spark">' + S.spark(SEEN.map(function (x) { return x[1]; }), 12) + '</span> ' + (function (d) { return '<span class="' + (d > 0 ? 'gg' : d < 0 ? 'co' : 'dim') + '">' + (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) + '</span>'; })(SEEN[SEEN.length - 1][1] - SEEN[0][1]) + '</b></div>' : '');
    if (fresh) $$('.mb', el).forEach(function (b) { S.grow(b, Number(b.getAttribute('data-n')), W, 34); });
    $('#hAt').textContent = S.hms(Date.now());
  }
  function engine(j) {
    var el = $('#eng'), e = j.engine || {}, s = j.switches || {};
    var dot = function (ok, t) { return '<span class="' + (ok ? 'y' : 'n') + '">' + (ok ? '● ' : '○ ') + t + '</span>'; };
    el.innerHTML = '<span class="row"><span>seeding engine</span>' + (e.on ? '<b class="gg">● on</b>' : '<b class="co">○ off</b>') + '</span>' +
      dot(s.store, 'storage') + dot(s.studio, 'studio wallet') + dot(s.hetzner, 'servers') + dot(s.chat, 'chat') +
      '<span class="row"><span>nodes running</span><b>' + S.num(j.seed.nodes) + '</b></span>';
    $('#eAt').textContent = e.lastTick ? 'tick ' + S.ago(e.lastTick) : 'no tick yet';
    var ne = $('#nEng'); if (ne) ne.textContent = e.on ? 'on' : 'off';
    var nc = $('#nCoins'); if (nc) nc.textContent = S.num(j.seed.coins);
  }
  var WL = [], wk = 0;
  var LASTM = null;
  function watch() {
    var el = $('#watch');
    S.models().then(function (ms) {
      var now = {}; ms.forEach(function (m) { now[m.id] = m.seeders + '/' + m.health; });
      if (LASTM) { var ch = ms.filter(function (m) { return LASTM[m.id] != null && LASTM[m.id] !== now[m.id]; }); if (ch.length) document.dispatchEvent(new CustomEvent('models-diff', { detail: ch })); }
      LASTM = now;
      var na = $('#nArch'); if (na) na.textContent = S.num(ms.length);
      var nch = $('#nChat'); if (nch) nch.textContent = ms.filter(function (m) { return m.chat; }).length + ' ✦';
      WL = ms.filter(function (m) { return m.health === 'endangered' && !m.coin; }).sort(function (a, b) { return b.size - a.size; }).slice(0, 6);
      if (!WL.length) { el.innerHTML = '<div class="dim">every endangered model has a coin</div>'; return; }
      el.innerHTML = WL.map(function (m) { var gb = m.size / 1e9; return '<a href="/model/' + esc(m.id) + '" title="' + esc(m.id) + '"><span class="e">▲</span><span class="nm">' + esc(S.splitId(m.id)[1]) + '</span><span class="s">' + (gb >= 1000 ? (gb / 1000).toFixed(1) + 'T' : Math.round(gb) + 'G') + ' · ' + m.seeders + ' seed</span></a>'; }).join('');
    }).catch(function () { el.innerHTML = '<div class="dim">the archive did not answer</div>'; });
  }
  function wallet() {
    var el = $('#wal'), btn = $('#wbtn');
    function paint() {
      var a = window.MW && MW.address;
      btn.textContent = a ? '◉ ' + S.short(a, 4, 4) : 'connect';
      btn.classList.toggle('g', !a);
      el.innerHTML = a ? '<div><span class="gg">◉</span> ' + esc(MW.name || 'wallet') + '</div><div class="ad copy" data-copy="' + esc(a) + '" title="copy">' + esc(S.short(a, 6, 6)) + '</div><div class="sline"><span>balance</span><b id="walBal">reading…</b></div><div class="acts"><a class="b" target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(a) + '">solscan ↗</a><button class="b co" data-act="disconnect">disconnect</button></div>'
        : '<div class="dim">no wallet connected</div><div class="acts"><button class="b g" data-act="connect">connect</button></div>';
      if (!a) { S.walletSol = null; S.walletSolFor = null; }
      document.dispatchEvent(new CustomEvent('wallet'));
      if (a) bal();
    }
    function bal() {
      var a = window.MW && MW.address; if (!a) return;
      S.api('balance', { address: a }).then(function (j) { S.walletSol = j.sol; S.walletSolFor = a; var b = $('#walBal'); if (b && MW.address === a) b.textContent = S.sol(j.sol); document.dispatchEvent(new CustomEvent('balance')); })
        .catch(function () { var b = $('#walBal'); if (b) b.textContent = '—'; });
    }
    btn.addEventListener('click', function () { if (!window.MW) return; if (!MW.address) MW.picker(); else T.exec('whoami', { typed: true }); });
    if (window.MW) MW.on(paint);
    setInterval(function () { if (!document.hidden) bal(); }, 60000);
    paint();
  }
  var lastPoll = 0;
  T.refresh = function (all) { if (all || Date.now() - lastPoll > 8000) { pollNow(); if (all) { S.forget('models'); watch(); } } };
  var pollNow = function () {};
  function live() {
    var lv = $('#live');
    function poll() {
      lastPoll = Date.now();
      S.forget('stats');
      S.stats().then(function (j) {
        var of = j.openface;
        if (of) { SEEN.push([Date.now(), of.seeders]); SEEN = SEEN.slice(-120); }
        if (lv) { lv.classList.toggle('on', !!of); lv.innerHTML = '<i></i><span>' + (of ? 'live' : 'archive offline') + '</span>' + (of ? '<b>· ' + S.num(of.endangered) + ' endangered</b>' : ''); }
        health(j); engine(j);
      }).catch(function () { if (lv) { lv.classList.remove('on'); lv.innerHTML = '<i></i><span>offline</span>'; } health(null); });
    }
    pollNow = poll;
    poll(); setInterval(function () { if (!document.hidden) poll(); }, 30000);
    watch(); setInterval(function () { if (!document.hidden) { S.forget('models'); watch(); } }, 120000);
    setInterval(function () { if (document.hidden || !WL.length) return; var as = $$('#watch a'); as.forEach(function (a, i) { a.classList.toggle('hot', i === wk % as.length); }); wk++; }, 1700);
  }

  // ------------------------------------------------------------ boot (once per session)
  function boot() {
    var force = /[?&]boot\b/.test(location.search), seen = false;
    try { seen = sessionStorage.getItem('seed:boot') === '1'; } catch (e) {}
    if ((seen && !force) || S.reduced) return Promise.resolve();
    try { sessionStorage.setItem('seed:boot', '1'); } catch (e) {}
    var b = T.block('', { bare: true, cls: 'boot' }), o = b.out, skip = false;
    var stop = function () { skip = true; };
    document.addEventListener('keydown', stop, { once: true }); screen.addEventListener('click', stop, { once: true });
    var st = Promise.race([S.stats().catch(function () { return null; }), S.sleep(1400).then(function () { return null; })]);
    var ok = '<span class="ok">[ ok ]</span> ', steps = [
      function () { T.line(o, '<span class="cr">SEED</span> <span class="dim">tty1 · tokens that keep AI alive</span>'); },
      function () { T.line(o, ok + 'mounting /archive from openface.co'); },
      function () { return st.then(function (j) { var of = j && j.openface; T.line(o, of ? ok + S.num(of.repos) + ' repos · ' + S.bytes(of.verifiedBytes) + ' of weights verified' : '<span class="am">[warn]</span> the archive is not answering yet'); if (of) T.line(o, ok + 'swarm: ' + S.num(of.seeders) + ' seeders · <span class="e">' + S.num(of.endangered) + ' repos endangered</span>'); }); },
      function () { T.line(o, ok + 'wallet standard: ' + (window.MW ? MW.found.size : 0) + ' wallet' + (window.MW && MW.found.size === 1 ? '' : 's') + ' in this browser'); },
      function () { return st.then(function (j) { T.line(o, ok + 'seed engine: ' + (j && j.engine && j.engine.on ? 'on' : 'standing by')); }); },
      function () { T.line(o, '<span class="gg">&gt;</span> starting seedsh'); }
    ];
    return steps.reduce(function (p, f) { return p.then(function () { if (skip) return; return Promise.resolve(f()).then(function () { return skip ? 0 : S.sleep(150); }); }); }, Promise.resolve())
      .then(function () { return skip ? 0 : S.sleep(260); })
      .then(function () { document.removeEventListener('keydown', stop); T.clear(); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    screen = $('#screen');
    prompt(); clicks(); drawer(); clock(); wallet(); live(); T.cwd('~');
    var pb = $('#pbtn'); if (pb) pb.addEventListener('click', function () { T.find(); });
    var first = routeOf(location);
    boot().then(function () { T.exec(first, { typed: true, push: false }); });
  });
})();
