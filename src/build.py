"""Builds SEED's one-page terminal app (index.html) and its 404 twin."""
import pathlib, hashlib

SRC = pathlib.Path(__file__).parent
ROOT = SRC.parent
SITE = 'https://seed-it.vercel.app'
DESC = 'Tokens that keep AI alive. One coin per open model: its trading fees rent servers that seed the model\'s weights for anyone to download.'
SCRIPTS = ['wallet', 'core', 'app', 'views', 'launch']


def ver():
    h = hashlib.sha1()
    for p in sorted((ROOT / 'assets').rglob('*')):
        if p.is_file() and p.suffix in ('.js', '.css'):
            h.update(p.read_bytes())
    return h.hexdigest()[:8]


NAV = [('home', '/', '~'), ('archive', '/archive', '<span id="nArch">—</span>'), ('launch', '/launch', 'adopt'), ('coins', '/coins', '<span id="nCoins">—</span>'),
       ('engine', '/engine', '<span id="nEng">—</span>'), ('chat', '/chat', '<span id="nChat">—</span>'), ('docs', '/docs', 'man')]


def page():
    v = ver()
    nav = ''.join(f'<a href="{h}" data-k="{k}"><span class="k">{i + 1}</span><span>{k}</span><span class="n">{n}</span></a>' for i, (k, h, n) in enumerate(NAV))
    wins = ''.join(f'<a href="{h}" data-k="{k}"><b>{i + 1}</b> {k}</a>' for i, (k, h, n) in enumerate(NAV))
    tags = ''.join(f'<script src="/assets/js/{s}.js?v={v}" defer></script>' for s in SCRIPTS)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>SEED</title>
<meta name="description" content="{DESC}">
<meta name="theme-color" content="#050b07">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/jbm.woff2" as="font" type="font/woff2" crossorigin>
<meta property="og:type" content="website">
<meta property="og:site_name" content="SEED">
<meta property="og:title" content="SEED">
<meta property="og:description" content="{DESC}">
<meta property="og:image" content="{SITE}/og.png">
<meta property="og:url" content="{SITE}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@seeditfun">
<meta name="twitter:title" content="SEED">
<meta name="twitter:description" content="{DESC}">
<meta name="twitter:image" content="{SITE}/og.png">
<link rel="stylesheet" href="/assets/css/seed.css?v={v}">
</head>
<body>
<div class="app">
  <header class="top">
    <button class="b menu" id="menu" aria-label="menu">≡</button>
    <a class="brand" href="/" aria-label="SEED home"><i class="sprout" aria-hidden="true"></i>SEED</a>
    <span class="cwd" id="cwd"><span class="u">seeder@seed</span>:<span class="p">~</span></span>
    <span class="sp"></span>
    <span class="live" id="live" title="live from openface.co"><i></i><span>connecting</span></span>
    <span class="clock" id="clock">--:--:-- utc</span>
    <button class="b g" id="wbtn">connect</button>
  </header>
  <nav class="wins" id="wins" aria-label="pages">{wins}</nav>
  <aside class="side" id="side">
    <section class="pane"><span class="pt">~/seed</span><span class="pr">keys 1-7</span><nav class="nav" id="nav" aria-label="pages">{nav}</nav></section>
    <section class="pane"><span class="pt">archive health</span><span class="pr" id="hAt">openface.co</span><div id="health"><div class="dim">reading openface.co…</div></div></section>
    <section class="pane"><span class="pt">on watch</span><span class="pr">no coin yet</span><div class="watch" id="watch"><div class="dim">loading…</div></div></section>
    <section class="pane"><span class="pt">engine</span><span class="pr" id="eAt">—</span><div class="sw" id="eng"><span class="dim">reading…</span></div></section>
    <section class="pane"><span class="pt">wallet</span><div class="wal" id="wal"></div></section>
    <div class="sfoot"><a href="https://x.com/seeditfun" target="_blank" rel="noopener">x.com/seeditfun</a> · <a href="https://github.com/madii506/seed" target="_blank" rel="noopener">github</a> · <a href="https://openface.co" target="_blank" rel="noopener">openface.co</a><br>not affiliated with openface or any model's makers.<br>nothing here is financial advice.</div>
  </aside>
  <div class="scrim" id="scrim"></div>
  <main class="term" id="term">
    <div class="screen" id="screen" tabindex="-1"></div>
    <form class="cmdline" id="cmd" autocomplete="off"><label class="ps1" id="ps1" for="q"></label><input id="q" spellcheck="false" autocapitalize="off" autocomplete="off" enterkeyhint="go" aria-label="command" placeholder="type help"><span class="hint"><b>tab</b> completes · <b>↑</b> history · <b>1-7</b> pages</span></form>
  </main>
</div>
<noscript><p style="padding:20px">SEED is a terminal and needs JavaScript.</p></noscript>
{tags}
</body>
</html>
"""


html = page()
(ROOT / 'index.html').write_text(html)
(ROOT / '404.html').write_text(html)
print('built index.html + 404.html', len(html), 'bytes')
