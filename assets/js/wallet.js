/* MINED wallet: Wallet Standard discovery (Phantom, Solflare, Backpack, ...), a picker, connect, sign.
   Your keys never leave your wallet; MINED only asks it to sign the launch. */
(function () {
  'use strict';
  var LS = 'seed:wallet', found = new Map(), subs = [];
  function emit(ev) { subs.forEach(function (f) { try { f(ev); } catch (e) {} }); }
  function isSol(w) { try { return w && w.features && w.features['standard:connect'] && (w.chains || []).some(function (c) { return String(c).indexOf('solana:') === 0; }); } catch (e) { return false; } }
  var reg = { register: function () { for (var i = 0; i < arguments.length; i++) { var w = arguments[i]; if (isSol(w) && !found.has(w.name)) found.set(w.name, w); } emit('list'); return function () {}; } };
  window.addEventListener('wallet-standard:register-wallet', function (e) { try { e.detail(reg); } catch (er) {} });
  try { window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: reg })); } catch (e) {}

  var cur = null, acct = null;
  var B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function b58(u8) {
    var d = [0], i, j;
    for (i = 0; i < u8.length; i++) { var c = u8[i]; for (j = 0; j < d.length; j++) { c += d[j] << 8; d[j] = c % 58; c = (c / 58) | 0; } while (c) { d.push(c % 58); c = (c / 58) | 0; } }
    var s = ''; for (i = 0; i < u8.length && u8[i] === 0; i++) s += '1';
    for (i = d.length - 1; i >= 0; i--) s += B58[d[i]];
    return s.replace(/^1+$/, '1');
  }
  function unb58(s) {
    var bytes = [0];
    for (var i = 0; i < s.length; i++) { var v = B58.indexOf(s[i]); if (v < 0) throw new Error('bad base58'); var c = v; for (var j = 0; j < bytes.length; j++) { c += bytes[j] * 58; bytes[j] = c & 255; c >>= 8; } while (c) { bytes.push(c & 255); c >>= 8; } }
    for (var k = 0; k < s.length && s[k] === '1'; k++) bytes.push(0);
    return new Uint8Array(bytes.reverse());
  }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  function connect(name, silent) {
    var w = found.get(name); if (!w) return Promise.reject(new Error(name + ' is not installed in this browser'));
    return w.features['standard:connect'].connect(silent ? { silent: true } : undefined).then(function (r) {
      var a = (r && r.accounts && r.accounts[0]) || (w.accounts || [])[0]; if (!a) throw new Error('The wallet did not share an account');
      cur = w; acct = a; try { localStorage.setItem(LS, name); } catch (e) {}
      try { if (w.features['standard:events']) w.features['standard:events'].on('change', function (ch) { if (ch.accounts) { acct = ch.accounts[0] || null; if (!acct) cur = null; emit('change'); } }); } catch (e) {}
      emit('connect'); return a.address;
    });
  }
  function disconnect() {
    var p = cur && cur.features['standard:disconnect'] ? cur.features['standard:disconnect'].disconnect().catch(function () {}) : Promise.resolve();
    return p.then(function () { cur = null; acct = null; try { localStorage.removeItem(LS); } catch (e) {} emit('disconnect'); });
  }
  function need() { if (!cur || !acct) throw new Error('Connect a wallet first'); }
  // sign (and send) a serialized transaction; returns { sig } when the wallet sent it, { signed } when we must send it
  function signAndSend(u8) {
    need();
    var f = cur.features['solana:signAndSendTransaction'];
    if (f) return f.signAndSendTransaction({ account: acct, transaction: u8, chain: 'solana:mainnet' }).then(function (r) { r = Array.isArray(r) ? r[0] : r; return { sig: b58(r.signature) }; });
    var g = cur.features['solana:signTransaction']; if (!g) return Promise.reject(new Error('This wallet cannot sign transactions'));
    return g.signTransaction({ account: acct, transaction: u8, chain: 'solana:mainnet' }).then(function (r) { r = Array.isArray(r) ? r[0] : r; return { signed: b64(r.signedTransaction) }; });
  }

  // sign several transactions behind one prompt; resolves to base64 strings, or null when the wallet can't
  function signAll(list) {
    need();
    var g = cur.features['solana:signTransaction'];
    if (!g) return Promise.resolve(null);
    var inputs = list.map(function (u8) { return { account: acct, transaction: u8, chain: 'solana:mainnet' }; });
    return g.signTransaction.apply(g, inputs).then(function (r) { r = Array.isArray(r) ? r : [r]; return r.map(function (x) { return b64(x.signedTransaction); }); });
  }

  setTimeout(function () {
    var n = null; try { n = localStorage.getItem(LS); } catch (e) {} if (!n) return;
    var tries = 0; (function wait() { if (found.has(n)) connect(n, true).catch(function () {}); else if (tries++ < 20) setTimeout(wait, 150); })();
  }, 60);

  var KNOWN = [
    { name: 'Phantom', url: 'https://phantom.app/download', deep: function (u) { return 'https://phantom.app/ul/browse/' + encodeURIComponent(u) + '?ref=' + encodeURIComponent(location.origin); } },
    { name: 'Solflare', url: 'https://solflare.com/download', deep: function (u) { return 'https://solflare.com/ul/v1/browse/' + encodeURIComponent(u) + '?ref=' + encodeURIComponent(location.origin); } },
    { name: 'Backpack', url: 'https://backpack.app/download', deep: null }
  ];
  var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function picker() {
    var m = document.getElementById('mw'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'mw'; m.className = 'mw';
    var det = Array.from(found.values()), miss = KNOWN.filter(function (k) { return !found.has(k.name); });
    m.innerHTML = '<div class="mw-card" role="dialog" aria-modal="true" aria-label="Connect a wallet"><div class="mw-top"><b>Connect a wallet</b><button class="mw-close" aria-label="Close">×</button></div><div class="mw-list">' +
      det.map(function (w, i) { return '<button class="mw-row" data-w="' + esc(w.name) + '" style="--i:' + i + '"><img src="' + esc(w.icon) + '" alt=""><span>' + esc(w.name) + '</span><em>Detected</em></button>'; }).join('') +
      miss.map(function (k, i) { return '<a class="mw-row off" style="--i:' + (det.length + i) + '" target="_blank" rel="noopener" href="' + (mobile && k.deep ? k.deep(location.href) : k.url) + '"><i>' + k.name[0] + '</i><span>' + k.name + '</span><em>' + (mobile && k.deep ? 'Open in app' : 'Install') + '</em></a>'; }).join('') +
      '</div><p class="mw-note">SEED never holds your keys. You sign every transaction in your own wallet.</p><p class="mw-err" hidden></p></div>';
    document.body.appendChild(m); requestAnimationFrame(function () { m.classList.add('on'); });
    function close() { m.classList.remove('on'); setTimeout(function () { m.remove(); }, 250); }
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.mw-close')) close(); });
    Array.prototype.forEach.call(m.querySelectorAll('[data-w]'), function (b) {
      b.addEventListener('click', function () {
        b.classList.add('busy');
        connect(b.getAttribute('data-w')).then(close, function (e) { var er = m.querySelector('.mw-err'); er.hidden = false; er.textContent = (e && e.message) || 'The connection was rejected'; b.classList.remove('busy'); });
      });
    });
    document.addEventListener('keydown', function escK(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escK); } });
  }

  window.MW = {
    found: found, connect: connect, disconnect: disconnect, signAndSend: signAndSend, signAll: signAll, picker: picker, b58: b58, unb58: unb58, b64: b64, unb64: unb64,
    on: function (f) { subs.push(f); }, get address() { return acct ? acct.address : null; }, get name() { return cur ? cur.name : null; }, get icon() { return cur ? cur.icon : null; }
  };
})();
