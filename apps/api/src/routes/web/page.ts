// Mel, 2026-10-12 — the web page to drop files from the PC (and fetch the
// phone's): one page, no build, the app's own login (2FA included). Kept
// as a string: the image ships the compiled code only. Its script uses no
// backtick nor template placeholder (this is a String.raw literal).
export const WEB_PAGE = String.raw`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NEXUS Fichiers</title>
<style>
:root { --bg:#f6f4f1; --card:#fff; --ink:#1d1f23; --soft:#6b6f76; --line:#e3dfd8; --accent:#ff6b1a; --accent-ink:#fff; --ok:#2f8f5b; --bad:#c2402f; }
@media (prefers-color-scheme: dark) { :root { --bg:#15181d; --card:#1e2228; --ink:#eceae6; --soft:#9aa0a8; --line:#2c3139; --accent:#ff7a2e; --accent-ink:#15181d; --ok:#5cc28a; --bad:#ef7a6a; } }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
main { max-width:760px; margin:0 auto; padding:24px 16px 48px; }
h1 { font-size:24px; margin:0 0 4px; } .sub { color:var(--soft); margin:0 0 20px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:18px; margin-bottom:16px; }
label { display:block; font-size:14px; color:var(--soft); margin:10px 0 4px; }
input[type=email], input[type=password], input[type=text] { width:100%; padding:12px; border-radius:10px; border:1px solid var(--line); background:var(--bg); color:var(--ink); font-size:16px; }
button { min-height:44px; padding:0 18px; border-radius:10px; border:0; background:var(--accent); color:var(--accent-ink); font-weight:600; font-size:15px; cursor:pointer; }
button.ghost { background:transparent; color:var(--ink); border:1px solid var(--line); }
button:disabled { opacity:.6; cursor:default; }
.row { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:14px; }
.drop { border:2px dashed var(--line); border-radius:16px; padding:28px 16px; text-align:center; color:var(--soft); cursor:pointer; }
.drop.over { border-color:var(--accent); color:var(--ink); }
.drop strong { color:var(--ink); }
ul { list-style:none; margin:0; padding:0; }
li { display:flex; gap:12px; align-items:center; padding:12px 0; border-bottom:1px solid var(--line); }
li:last-child { border-bottom:0; }
.name { flex:1; min-width:0; } .name b { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.meta { font-size:13px; color:var(--soft); }
.status-ok { color:var(--ok); } .status-wait { color:var(--soft); }
.msg { min-height:20px; margin-top:10px; font-size:14px; } .msg.bad { color:var(--bad); }
[hidden] { display:none !important; }
</style>
</head>
<body>
<main>
  <h1>NEXUS · Fichiers</h1>
  <p class="sub">Ce que tu déposes ici est gardé sur ton PC, lu par l’IA, et rangé dans l’app (tes billets, contrats, factures deviennent événements et tâches).</p>

  <section id="login" class="card" hidden>
    <form id="login-form">
      <label for="email">E-mail</label><input id="email" type="email" autocomplete="username" required>
      <label for="password">Mot de passe</label><input id="password" type="password" autocomplete="current-password" required>
      <div id="totp-box" hidden><label for="totp">Code de double authentification</label><input id="totp" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
      <div class="row"><button id="login-btn" type="submit">Se connecter</button></div>
      <div id="login-msg" class="msg" role="status"></div>
    </form>
  </section>

  <section id="app" hidden>
    <div class="card">
      <div id="drop" class="drop" tabindex="0" role="button" aria-label="Choisir ou déposer des fichiers">
        <strong>Dépose tes fichiers ici</strong><br>ou clique pour les choisir · PDF, photos, textes… (25 Mo max chacun)
      </div>
      <input id="picker" type="file" multiple hidden>
      <div id="up-msg" class="msg" role="status"></div>
    </div>
    <div class="card">
      <div class="row" style="margin-top:0;justify-content:space-between"><strong>Tes fichiers</strong><button id="logout" class="ghost" type="button">Se déconnecter</button></div>
      <ul id="list"></ul>
      <p id="empty" class="meta" hidden>Aucun fichier pour l’instant.</p>
    </div>
  </section>
</main>
<script>
(function () {
  var API = '/api/v1';
  var token = null;
  try { token = sessionStorage.getItem('nexus-web-token'); } catch (e) {}
  var challenge = null;
  var $ = function (id) { return document.getElementById(id); };
  function keep(t) { token = t; try { if (t) sessionStorage.setItem('nexus-web-token', t); else sessionStorage.removeItem('nexus-web-token'); } catch (e) {} }

  async function refresh() {
    var res = await fetch(API + '/auth/refresh', { method: 'POST', credentials: 'same-origin' });
    if (!res.ok) return false;
    var body = await res.json();
    keep(body.data && body.data.accessToken);
    return !!token;
  }
  async function call(path, options, again) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {}, token ? { authorization: 'Bearer ' + token } : {});
    var res = await fetch(API + path, Object.assign({}, options, { headers: headers, credentials: 'same-origin' }));
    if (res.status === 401 && !again && (await refresh())) return call(path, options, true);
    if (res.status === 401) { show('login'); throw new Error('session'); }
    return res;
  }
  function show(which) { $('login').hidden = which !== 'login'; $('app').hidden = which !== 'app'; }
  function size(n) { return n < 1024 ? n + ' o' : n < 1048576 ? Math.round(n / 1024) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo'; }
  function when(iso) { return new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }

  $('login-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    var msg = $('login-msg'); msg.textContent = ''; msg.className = 'msg';
    $('login-btn').disabled = true;
    try {
      var res = challenge
        ? await fetch(API + '/auth/2fa/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ code: $('totp').value.trim(), challengeToken: challenge }) })
        : await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: $('email').value.trim(), password: $('password').value }) });
      var body = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error((body.error && body.error.message) || 'Connexion refusée');
      if (body.data && body.data.requiresTOTP) { challenge = body.data.challengeToken; $('totp-box').hidden = false; $('totp').focus(); msg.textContent = 'Entre le code de ton application d’authentification.'; return; }
      keep(body.data.accessToken); challenge = null; show('app'); load();
    } catch (err) { msg.textContent = err.message === 'Failed to fetch' ? 'Serveur injoignable.' : 'Identifiants ou code incorrects.'; msg.className = 'msg bad'; }
    finally { $('login-btn').disabled = false; }
  });

  $('logout').addEventListener('click', async function () {
    await fetch(API + '/auth/logout', { method: 'POST', credentials: 'same-origin', headers: token ? { authorization: 'Bearer ' + token } : {} }).catch(function () {});
    keep(null); show('login');
  });

  var timer = null;
  async function load() {
    var res = await call('/files');
    var files = (await res.json()).data || [];
    var list = $('list'); list.textContent = '';
    $('empty').hidden = files.length > 0;
    var waiting = false;
    files.forEach(function (file) {
      var li = document.createElement('li');
      var name = document.createElement('div'); name.className = 'name';
      var b = document.createElement('b'); b.textContent = file.name; name.appendChild(b);
      var meta = document.createElement('span'); meta.className = 'meta';
      meta.textContent = (file.source === 'phone' ? '📱 ' : '💻 ') + size(file.size) + ' · ' + when(file.createdAt) + ' · ';
      var status = document.createElement('span');
      status.className = file.readAt ? 'status-ok' : 'status-wait';
      status.textContent = file.readAt ? 'lu et rangé' : 'l’IA le lit…';
      if (!file.readAt) waiting = true;
      meta.appendChild(status); name.appendChild(meta);
      var get = document.createElement('button'); get.className = 'ghost'; get.type = 'button'; get.textContent = 'Télécharger';
      get.addEventListener('click', function () { download(file); });
      li.appendChild(name); li.appendChild(get); list.appendChild(li);
    });
    clearTimeout(timer);
    if (waiting) timer = setTimeout(function () { load().catch(function () {}); }, 5000);
  }

  async function download(file) {
    var res = await call('/files/' + file.id + '/download');
    var blob = await res.blob();
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  async function upload(files) {
    var msg = $('up-msg'); msg.className = 'msg';
    var done = 0, failed = 0;
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      msg.textContent = 'Envoi de « ' + file.name + ' »… (' + (i + 1) + ' / ' + files.length + ')';
      if (file.size > 25 * 1024 * 1024) { failed++; continue; }
      var form = new FormData(); form.append('source', 'web'); form.append('file', file, file.name);
      try { var res = await call('/files', { method: 'POST', body: form }); if (res.ok) done++; else failed++; } catch (e) { failed++; }
    }
    msg.textContent = done + ' fichier' + (done > 1 ? 's' : '') + ' gardé' + (done > 1 ? 's' : '') + ' sur le PC' + (failed ? ', ' + failed + ' refusé' + (failed > 1 ? 's' : '') + ' (plus de 25 Mo ou erreur)' : '') + '.';
    if (failed) msg.className = 'msg bad';
    load().catch(function () {});
  }

  var drop = $('drop');
  drop.addEventListener('click', function () { $('picker').click(); });
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('picker').click(); } });
  $('picker').addEventListener('change', function () { upload(Array.prototype.slice.call(this.files)); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (type) { drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (type) { drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { upload(Array.prototype.slice.call(e.dataTransfer.files)); });

  (async function start() {
    if (!token && !(await refresh().catch(function () { return false; }))) { show('login'); return; }
    show('app'); load().catch(function () {});
  })();
})();
</script>
</body>
</html>`
