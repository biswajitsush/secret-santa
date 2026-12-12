{
const $ = s => document.querySelector(s);
const app = $('#app');
const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null, config = {}, timers = [];

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = r.status; throw e; }
  return data;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2600); }
function go(path) { history.pushState(null, '', path); route(); }
document.addEventListener('click', e => { const a = e.target.closest('a[data-link]'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(a.getAttribute('href')); } });
window.addEventListener('popstate', route);

// ---------- avatars ----------
const AV = {
  santa: '<circle cx="50" cy="50" r="50" fill="#c8102e"/><circle cx="50" cy="58" r="26" fill="#f6d2b8"/><path d="M22 52q28-40 56 0z" fill="#c8102e"/><rect x="20" y="48" width="60" height="10" rx="5" fill="#fff"/><path d="M28 66q22 34 44 0q-6 10-22 10t-22-10z" fill="#fff"/><circle cx="41" cy="62" r="3" fill="#222"/><circle cx="59" cy="62" r="3" fill="#222"/><circle cx="76" cy="30" r="7" fill="#fff"/>',
  elf: '<circle cx="50" cy="50" r="50" fill="#14532d"/><circle cx="50" cy="60" r="24" fill="#f6d2b8"/><path d="M24 54L50 10 76 54z" fill="#2f9e44"/><circle cx="50" cy="10" r="6" fill="#f2b705"/><path d="M22 60l8-10 4 12zM78 60l-8-10-4 12z" fill="#f6d2b8"/><circle cx="42" cy="62" r="3" fill="#222"/><circle cx="58" cy="62" r="3" fill="#222"/><path d="M42 72q8 6 16 0" stroke="#a33" stroke-width="3" fill="none"/>',
  reindeer: '<circle cx="50" cy="50" r="50" fill="#f2b705"/><path d="M34 30l-8-16M30 22l-10 0M66 30l8-16M70 22l10 0" stroke="#5b3a1e" stroke-width="5" stroke-linecap="round"/><ellipse cx="50" cy="58" rx="24" ry="26" fill="#9c6b3e"/><circle cx="42" cy="52" r="3.5" fill="#222"/><circle cx="58" cy="52" r="3.5" fill="#222"/><circle cx="50" cy="70" r="7" fill="#c8102e"/>',
  snowman: '<circle cx="50" cy="50" r="50" fill="#3b82c4"/><circle cx="50" cy="58" r="26" fill="#fff"/><rect x="34" y="18" width="32" height="20" fill="#222"/><rect x="28" y="36" width="44" height="5" fill="#222"/><circle cx="42" cy="54" r="3" fill="#222"/><circle cx="58" cy="54" r="3" fill="#222"/><path d="M50 60l16 4-16 3z" fill="#f08c00"/>',
  penguin: '<circle cx="50" cy="50" r="50" fill="#8ecae6"/><ellipse cx="50" cy="60" rx="28" ry="32" fill="#1f2937"/><ellipse cx="50" cy="64" rx="18" ry="22" fill="#fff"/><circle cx="43" cy="48" r="3" fill="#222"/><circle cx="57" cy="48" r="3" fill="#222"/><path d="M44 56h12l-6 7z" fill="#f08c00"/><rect x="26" y="28" width="48" height="8" rx="4" fill="#c8102e"/>',
  ginger: '<circle cx="50" cy="50" r="50" fill="#fdf1f2"/><circle cx="50" cy="40" r="20" fill="#b7712f"/><rect x="30" y="56" width="40" height="34" rx="14" fill="#b7712f"/><circle cx="43" cy="38" r="3" fill="#fff"/><circle cx="57" cy="38" r="3" fill="#fff"/><path d="M42 47q8 6 16 0" stroke="#fff" stroke-width="3" fill="none"/><circle cx="50" cy="66" r="3" fill="#c8102e"/><circle cx="50" cy="78" r="3" fill="#2f9e44"/>',
};
const avatar = (k, cls = '') => `<span class="av ${cls}"><svg viewBox="0 0 100 100" aria-hidden="true">${AV[k] || AV.santa}</svg></span>`;

// ---------- snow ----------
(function snow() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#snow'), x = c.getContext('2d'); let flakes = [];
  const size = () => { c.width = innerWidth; c.height = innerHeight; flakes = Array.from({ length: Math.min(90, innerWidth / 14) }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: 1 + Math.random() * 3, s: .4 + Math.random(), d: Math.random() * 6 })); };
  size(); addEventListener('resize', size);
  (function tick(t) {
    x.clearRect(0, 0, c.width, c.height); x.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) { f.y += f.s; f.x += Math.sin(t / 1000 + f.d) * .4; if (f.y > c.height) { f.y = -5; f.x = Math.random() * c.width; } x.beginPath(); x.arc(f.x, f.y, f.r, 0, 7); x.fill(); }
    requestAnimationFrame(tick);
  })(0);
})();

// ---------- dates ----------
const fmtDay = d => d ? new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Not set';
const fmtDT = d => d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not set';
const daysTo = d => { if (!d) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + 'T00:00') - t) / 864e5); };
const ago = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ---------- router ----------
async function route() {
  timers.forEach(clearInterval); timers = [];
  document.body.classList.remove('reveal-mode');
  const p = location.pathname;
  try { if (!me) me = await api('GET', '/api/me'); }
  catch (e) { me = null; }
  renderNav();
  const jm = p.match(/^\/join\/([\w-]+)$/);
  if (!me) return jm ? viewJoin(jm[1]) : viewLogin(p);
  if (!me.name) return viewProfile(true);
  let m;
  if (p === '/' || p === '/login') return viewHome();
  if (p === '/new') return viewCreate();
  if (p === '/profile') return viewProfile(false);
  if ((m = p.match(/^\/join\/([\w-]+)$/))) return viewJoin(m[1]);
  if ((m = p.match(/^\/g\/([\w-]+)\/reveal$/))) return viewReveal(m[1]);
  if ((m = p.match(/^\/g\/([\w-]+)$/))) return viewGroup(m[1]);
  app.innerHTML = '<h2>Page not found</h2><a href="/" data-link>Go home</a>';
}
function renderNav() {
  $('.hat').innerHTML = avatar('santa');
  $('#nav').innerHTML = me && me.name ? `<a href="/profile" data-link aria-label="Your profile">${h(me.name)}</a><button id="logout">Log out</button>` : '';
  const lo = $('#logout'); if (lo) lo.onclick = async () => {
    if (me.kind !== 'google' && !lo.dataset.sure) { lo.dataset.sure = 1; lo.textContent = 'Log out? Your code: ' + me.key; return; }
    await api('POST', '/api/auth/logout'); me = null; go('/');
  };
}

// ---------- login ----------
function viewLogin(next) {
  const demoG = !config.googleClientId;
  app.innerHTML = `<section class="hero">
    <div>
      <h1>Secret Santa for the whole office</h1>
      <p class="lead">Draw names fairly, share wishlists, chat anonymously with your giftee and reveal it all on exchange day.</p>
      <form id="jf" class="card" style="max-width:440px">
        <h3>Join or come back</h3><p class="hint" style="margin-top:0">Type the <b>invite code</b> from your organizer to join. Already joined? Type your <b>personal code</b> to see your giftee.</p>
        <div class="row" style="flex-wrap:nowrap"><input id="jc" placeholder="Invite or personal code" aria-label="Invite or personal code" autocapitalize="characters"><button class="pine">Go</button></div>
        <p class="err" id="kerr"></p>
      </form>
      <div class="card" style="max-width:440px;margin-top:16px">
        <h3>Organizing one?</h3><p class="hint" style="margin-top:0">Sign in with Google to create an exchange and draw names.</p>
        ${demoG ? `<form id="df" class="row" style="flex-wrap:nowrap"><input id="de" type="email" placeholder="you@gmail.com" aria-label="Email"><button>Sign in</button></form><p class="hint">Google sign-in isn't switched on yet, so any email works for now.</p>` : '<div id="gbtn"></div>'}
        <p class="err" id="err"></p>
      </div>
    </div>
    <div class="scene">${sceneSVG()}</div></section>`;
  const after = () => { me = null; route(); };
  $('#jf').onsubmit = async e => {
    e.preventDefault(); $('#kerr').textContent = '';
    const c = $('#jc').value.trim().replace(/.*\/join\//, '').replace(/\s/g, '').toUpperCase(); if (!c) return;
    if (c.length === 6) { try { await api('POST', '/api/auth/key', { key: c }); return after(); } catch (x) { /* maybe an invite code */ } }
    try { await api('GET', '/api/join/' + encodeURIComponent(c)); go('/join/' + encodeURIComponent(c)); }
    catch (x) { $('#kerr').textContent = "That code doesn't match an exchange or a person. Check it with your organizer."; }
  };
  if (demoG) $('#df').onsubmit = async e => { e.preventDefault(); try { await api('POST', '/api/auth/demo', { email: $('#de').value }); after(); } catch (x) { $('#err').textContent = x.message; } };
  else loadGoogle().then(() => {
    google.accounts.id.initialize({ client_id: config.googleClientId, callback: async r => { try { await api('POST', '/api/auth/google', { credential: r.credential }); after(); } catch (x) { $('#err').textContent = x.message; } } });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
  }).catch(() => { $('#err').textContent = 'Could not load Google sign-in. Check your connection and refresh.'; });
}
let gLoad;
function loadGoogle() {
  return gLoad ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
}
function sceneSVG() {
  const gifts = [[60, 300, 90, '#c8102e', '#f2b705'], [170, 320, 70, '#f2b705', '#c8102e'], [250, 290, 100, '#fff', '#2f9e44'], [120, 340, 60, '#3b82c4', '#fff']];
  return `<svg viewBox="0 0 400 400" role="img" aria-label="Wrapped gifts under a tree">
    <rect width="400" height="400" fill="#14532d"/>
    <polygon points="200,30 300,170 260,170 330,260 70,260 140,170 100,170" fill="#2f9e44"/>
    <polygon points="200,30 215,52 238,52 220,66 227,88 200,74 173,88 180,66 162,52 185,52" fill="#f2b705"/>
    <rect x="185" y="260" width="30" height="40" fill="#6b3e1e"/>
    ${[[160,130,'#c8102e'],[240,150,'#f2b705'],[130,220,'#fff'],[270,230,'#c8102e'],[200,200,'#3b82c4'],[180,100,'#fff']].map(([x,y,c]) => `<circle cx="${x}" cy="${y}" r="9" fill="${c}"/>`).join('')}
    <rect y="360" width="400" height="40" fill="#fff"/>
    ${gifts.map(([x, y, s, c, r]) => `<rect x="${x}" y="${y + 60 - s * .6}" width="${s}" height="${s * .7}" fill="${c}" rx="4"/><rect x="${x + s / 2 - 6}" y="${y + 60 - s * .6}" width="12" height="${s * .7}" fill="${r}"/><path d="M${x + s / 2} ${y + 60 - s * .6}q-22-22-24 0zM${x + s / 2} ${y + 60 - s * .6}q22-22 24 0z" fill="${r}"/>`).join('')}
  </svg>`;
}

// ---------- profile ----------
function viewProfile(first) {
  let pick = me.avatar || 'santa';
  app.innerHTML = `<form id="pf" class="card" style="max-width:560px;margin:0 auto">
    <h2>${first ? 'Welcome! Who are you?' : 'Your profile'}</h2>
    <p class="hint">${me.kind === 'google' ? 'Signed in as ' + h(me.email) : `Your personal code is <b>${h(me.key)}</b>. Keep it to get back in on another phone or computer.`}</p>
    <label for="nm">Your name, as colleagues know you</label><input id="nm" value="${h(me.name)}" maxlength="40" required>
    <label>Pick your festive avatar</label>
    <div class="avpick">${Object.keys(AV).map(k => `<button type="button" data-av="${k}" aria-pressed="${k === pick}" aria-label="${k}">${avatar(k)}</button>`).join('')}</div>
    <label for="ph">Mobile number for reminders (optional)</label><input id="ph" type="tel" inputmode="tel" value="${h(me.phone)}" placeholder="98765 43210">
    <label for="nt">Send my reminders by</label>
    <select id="nt"><option value="sms">SMS</option><option value="whatsapp" ${me.notify === 'whatsapp' ? 'selected' : ''}>WhatsApp</option></select>
    <p class="err" id="err"></p><button>${first ? 'Continue' : 'Save'}</button></form>`;
  app.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { pick = b.dataset.av; app.querySelectorAll('[data-av]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    try { await api('PUT', '/api/me', { name: $('#nm').value, avatar: pick, notify: $('#nt').value, phone: $('#ph').value }); me = null; toast('Saved'); if (first) route(); else go('/'); }
    catch (x) { $('#err').textContent = x.message; }
  };
}

// ---------- home ----------
async function viewHome() {
  const groups = await api('GET', '/api/groups');
  const byCo = {};
  groups.forEach(g => (byCo[g.company || 'Other exchanges'] ||= []).push(g));
  app.innerHTML = `<div class="band"><div class="row">${avatar(me.avatar, 'lg')}<div><h1 style="font-size:34px">Hi ${h(me.name)}</h1><p class="hint" style="margin:0">${groups.length ? `You're in ${groups.length} exchange${groups.length > 1 ? 's' : ''}.` : (me.kind === 'google' ? 'Start an exchange for your team, or join one with a code.' : 'Join an exchange with a code from your organizer.')}</p></div></div>
    <div class="row">${me.kind === 'google' ? '<a class="btn" href="/new" data-link>Create an exchange</a>' : ''}<form id="jf" class="row"><input id="jc" placeholder="Invite code" style="width:150px" aria-label="Invite code"><button class="pine">Join</button></form></div></div>
    ${Object.entries(byCo).map(([co, list]) => `<p class="company">${h(co)}</p><div class="grid">${list.map(card).join('')}</div>`).join('')}`;
  $('#jf').onsubmit = e => { e.preventDefault(); const c = $('#jc').value.trim(); if (c) go('/join/' + encodeURIComponent(c.replace(/.*\/join\//, ''))); };
}
function card(g) {
  const d = daysTo(g.exchangeDate);
  const st = g.revealed ? '<span class="pill y">Revealed</span>' : g.drawn ? '<span class="pill g">Names drawn</span>' : '<span class="pill">Open to join</span>';
  return `<a class="card gcard" href="/g/${h(g.id)}" data-link><div class="row" style="justify-content:space-between">${st}${g.isOrganizer ? '<span class="pill">Organizer</span>' : ''}</div>
    <h3 style="margin-top:10px">${h(g.name)}</h3><p class="hint">${h(g.office || '')}${g.office ? ' · ' : ''}${g.memberCount} ${g.memberCount === 1 ? 'person' : 'people'} · budget ${h(g.currency)}${h(g.budget)}</p>
    <p style="margin:6px 0 0;font-weight:600">${fmtDay(g.exchangeDate)}${d != null && d >= 0 ? ` · in ${d} day${d === 1 ? '' : 's'}` : ''}</p></a>`;
}

// ---------- create / settings form ----------
function settingsForm(g = {}, past = []) {
  return `<div class="two"><div><label for="s-name">Exchange name</label><input id="s-name" value="${h(g.name || '')}" placeholder="Design team Secret Santa" required maxlength="60"></div>
    <div><label for="s-co">Company</label><input id="s-co" value="${h(g.company || '')}" placeholder="Acme Corp" maxlength="60"></div></div>
    <div class="two"><div><label for="s-off">Office, team or department</label><input id="s-off" value="${h(g.office || '')}" placeholder="Bengaluru, 4th floor" maxlength="60"></div>
    <div><label for="s-bud">Gift budget</label><div class="row" style="flex-wrap:nowrap"><input id="s-cur" value="${h(g.currency || '₹')}" style="width:64px" maxlength="4" aria-label="Currency"><input id="s-bud" type="number" min="0" value="${h(g.budget ?? 500)}"></div></div></div>
    <div class="two"><div><label for="s-dl">Last day to join</label><input id="s-dl" type="datetime-local" value="${h(toLocalInput(g.joinDeadline))}"></div>
    <div><label for="s-ex">Gift exchange day</label><input id="s-ex" type="date" value="${h(g.exchangeDate || '')}"></div></div>
    <label><input type="checkbox" id="s-ap" style="width:auto" ${g.requireApproval ? 'checked' : ''}> Organizer approves each person who joins</label>
    ${past.length ? `<label for="s-av">Avoid repeating pairs from</label><select id="s-av"><option value="">Don't check past exchanges</option>${past.map(p => `<option value="${h(p.id)}" ${g.avoidFrom === p.id ? 'selected' : ''}>${h(p.name)}</option>`).join('')}</select>` : ''}`;
}
const toLocalInput = v => { if (!v) return ''; const d = new Date(v); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const readSettings = () => ({ name: $('#s-name').value, company: $('#s-co').value, office: $('#s-off').value, currency: $('#s-cur').value, budget: $('#s-bud').value,
  joinDeadline: $('#s-dl').value ? new Date($('#s-dl').value).toISOString() : '', exchangeDate: $('#s-ex').value, requireApproval: $('#s-ap').checked, ...($('#s-av') ? { avoidFrom: $('#s-av').value } : {}) });
function viewCreate() {
  app.innerHTML = `<form id="cf" class="card" style="max-width:760px;margin:0 auto"><h2>Create an exchange</h2><p class="hint">You'll be the organizer. You get an invite link and QR code to share next.</p>
    ${settingsForm()}<p class="err" id="err"></p><button>Create and get invite link</button></form>`;
  $('#cf').onsubmit = async e => { e.preventDefault(); try { const r = await api('POST', '/api/groups', readSettings()); go('/g/' + r.id + '#organize'); } catch (x) { $('#err').textContent = x.message; } };
}

// ---------- join ----------
async function viewJoin(code) {
  let g; try { g = await api('GET', '/api/join/' + encodeURIComponent(code)); } catch (x) { app.innerHTML = `<div class="card"><h2>${h(x.message)}</h2><a href="/" data-link>Go home</a></div>`; return; }
  if (g.already) return go('/g/' + g.id);
  let pick = 'elf';
  app.innerHTML = `<div class="card" style="max-width:560px;margin:0 auto;text-align:center">${avatar(g.organizer.avatar, 'lg')}
    <p class="hint">${h(g.organizer.name)} invited you to</p><h1 style="font-size:36px">${h(g.name)}</h1>
    <p>${h(g.company || '')}${g.office ? ' · ' + h(g.office) : ''}</p>
    <p><b>Budget ${h(g.currency)}${h(g.budget)}</b> · exchange on ${fmtDay(g.exchangeDate)}<br><span class="hint">Join by ${fmtDT(g.joinDeadline)} · ${g.memberCount} joined so far</span></p>
    ${g.pending ? '<p><b>Your request is waiting for the organizer to approve it.</b></p>' : g.closed ? '<p><b>This exchange is closed to new people.</b></p>' :
      `<form id="jn" style="text-align:left">${g.loggedIn ? '' : `<label for="nm">Your name, as colleagues know you</label><input id="nm" maxlength="40" required autocomplete="name">
       <label>Pick your festive avatar</label><div class="avpick">${Object.keys(AV).map(k => `<button type="button" data-av="${k}" aria-pressed="${k === pick}" aria-label="${k}">${avatar(k)}</button>`).join('')}</div>`}
       <p class="err" id="err"></p><button style="width:100%">Join the exchange</button></form>`}</div>
    <div id="keybox"></div>`;
  app.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { pick = b.dataset.av; app.querySelectorAll('[data-av]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  const f = $('#jn'); if (f) f.onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await api('POST', '/api/join/' + encodeURIComponent(code), g.loggedIn ? {} : { name: $('#nm').value, avatar: pick });
      me = null;
      if (r.key) return showKey(r.key, r.pending ? null : r.id);
      if (r.pending) { toast('Request sent to the organizer'); viewJoin(code); } else { toast("You're in! Add your wishlist."); go('/g/' + r.id + '#wishlist'); }
    } catch (x) { $('#err').textContent = x.message; }
  };
}
function showKey(key, gid) {
  app.innerHTML = `<div class="card" style="max-width:520px;margin:0 auto;text-align:center"><h2>${gid ? "You're in! 🎄" : 'Request sent 🎄'}</h2>
    <p>${gid ? '' : 'The organizer will approve you soon. '}This is your personal code. Take a screenshot or write it down: you need it to get back in on another phone or computer.</p>
    <p class="code" style="font-size:40px">${h(key)}</p>
    <button id="ok">${gid ? 'Add my wishlist' : 'OK'}</button></div>`;
  $('#ok').onclick = () => gid ? go('/g/' + gid + '#wishlist') : go('/');
}

// ---------- group ----------
async function viewGroup(gid) {
  let g; try { g = await api('GET', '/api/groups/' + gid); } catch (x) { app.innerHTML = `<div class="card"><h2>${h(x.message)}</h2><a href="/" data-link>Go home</a></div>`; return; }
  const tabs = [['overview', 'Overview'], ...(g.giftee ? [['santa', 'My giftee']] : []), ['wishlist', g.giftee ? 'My wishlist & my Santa' : 'My wishlist'], ...(g.isOrganizer ? [['organize', 'Organizer']] : [])];
  let tab = location.hash.slice(1); if (!tabs.some(t => t[0] === tab)) tab = g.giftee ? 'santa' : 'overview';
  const d = daysTo(g.exchangeDate);
  app.innerHTML = `<section class="ghead"><div><p style="margin:0;opacity:.85">${h(g.company || '')}${g.office ? ' · ' + h(g.office) : ''}</p><h1>${h(g.name)}</h1>
    <div class="meta"><span>Budget <b>${h(g.currency)}${h(g.budget)}</b></span><span>Exchange <b>${fmtDay(g.exchangeDate)}</b></span><span>Join by <b>${fmtDT(g.joinDeadline)}</b></span><span>${g.memberCount} ${g.memberCount === 1 ? 'person' : 'people'}</span></div></div>
    ${d != null && d >= 0 ? `<div class="count"><b>${d}</b>day${d === 1 ? '' : 's'} to go</div>` : ''}</section>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div><div id="pane"></div>`;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { history.replaceState(null, '', '#' + b.dataset.tab); viewGroup(gid); });
  ({ overview: paneOverview, santa: paneSanta, wishlist: paneWishlist, organize: paneOrganize })[tab](g, $('#pane'));
}
const reload = g => viewGroup(g.id);

function paneOverview(g, el) {
  el.innerHTML = `${!g.drawn ? `<div class="card" style="margin-bottom:16px"><h3>Waiting for the draw</h3><p class="hint">${g.isOrganizer ? 'When everyone has joined, open the Organizer tab to draw names.' : `${h(g.organizer.name)} will draw names after the joining deadline. Meanwhile, fill in your wishlist so your Santa knows what you like.`}</p></div>` : ''}
    ${g.revealed ? `<div class="card" style="margin-bottom:16px"><h3>The big reveal 🎉</h3><p>Your Secret Santa was <b>${h(g.mySanta?.name)}</b>.</p><a class="btn gold" href="/g/${h(g.id)}/reveal" data-link>Watch the reveal</a>
      <ul class="list">${g.pairs.map(p => `<li><span class="row">${avatar(p.santa.avatar)}${h(p.santa.name)}</span><span>→</span><span class="row">${h(p.giftee.name)}${avatar(p.giftee.avatar)}</span></li>`).join('')}</ul></div>` : ''}
    <h3>Who's in</h3><div class="members">${g.members.map(m => `<div class="member">${avatar(m.avatar)}<div>${h(m.name)}${m.id === g.organizer.id ? '<small>Organizer</small>' : ''}</div></div>`).join('')}</div>
    ${!g.isOrganizer && !g.drawn ? `<p style="margin-top:24px"><button class="danger small" id="leave">Leave this exchange</button></p>` : ''}`;
  const lv = $('#leave'); if (lv) lv.onclick = async () => { if (lv.dataset.sure) { await api('DELETE', `/api/groups/${g.id}/members/${me.id}`); go('/'); } else { lv.dataset.sure = 1; lv.textContent = 'Tap again to leave'; } };
}

function wishView(w) {
  const parts = [['Wishlist', w.wishlist], ['Sizes', w.sizes], ['Favourite brands', w.brands], ['Food and diet', w.dietary]].filter(p => p[1]);
  return (parts.length ? parts.map(([l, v]) => `<label>${l}</label><div class="wish">${h(v)}</div>`).join('') : '<p class="hint">No wishlist yet. Ask them a question in the chat below!</p>')
    + (w.nogo ? `<label>Please avoid</label><div class="wish nogo">${h(w.nogo)}</div>` : '')
    + (w.address ? `<label>Send the gift to</label><div class="wish">${h(w.address)}</div>` : '<p class="hint">No delivery address given, so hand the gift over at the office.</p>');
}

function paneSanta(g, el) {
  const s = g.giftee; const st = g.giftStatus;
  el.innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
    <div class="card"><div class="giftee">${avatar(s.avatar, 'lg')}<div><p class="hint" style="margin:0">You are the Secret Santa for</p><h2 style="margin:0">${h(s.name)}</h2><p class="hint" style="margin:4px 0 0">Budget ${h(g.currency)}${h(g.budget)} · keep it secret!</p></div></div>
      ${wishView(s)}
      <label>Your gift</label><div class="row" role="group" aria-label="Gift status">${[['none', 'Not bought yet'], ['purchased', 'Bought'], ['delivered', 'Delivered']].map(([k, l]) => `<button class="small ${st === k ? '' : 'ghost'}" data-st="${k}">${l}</button>`).join('')}</div></div>
    <div class="card"><h3>Ask ${h(s.name)} anonymously</h3><p class="hint">They'll only see "Your Secret Santa". Drop hints or ask about sizes and favourites.</p>${chatBox()}</div></div>`;
  el.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => { await api('PUT', `/api/groups/${g.id}/gift`, { status: b.dataset.st }); toast('Gift status updated'); reload(g); });
  startChat(g, 'giftee', 'You', 'Santa (you)');
}

function paneWishlist(g, el) {
  const w = g.myWishlist;
  el.innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
    <form id="wf" class="card"><h3>Your wishlist</h3><p class="hint">Only your Secret Santa sees this.</p>
      <label for="w1">Things you'd love</label><textarea id="w1" maxlength="1500" placeholder="A good paperback thriller&#10;Plants for my desk&#10;Dark chocolate">${h(w.wishlist)}</textarea>
      <div class="two"><div><label for="w3">Sizes</label><input id="w3" maxlength="120" value="${h(w.sizes)}" placeholder="T-shirt M, shoe 9"></div><div><label for="w4">Brands you like</label><input id="w4" maxlength="160" value="${h(w.brands)}" placeholder="Muji, Lego"></div></div>
      <label for="w5">Food and diet</label><input id="w5" maxlength="160" value="${h(w.dietary)}" placeholder="Vegetarian, no nuts">
      <label for="w6">Delivery address (optional)</label><textarea id="w6" maxlength="400" style="min-height:70px" placeholder="Only if you work remotely or want the gift sent home. Include name, flat, street, city and PIN code.">${h(w.address)}</textarea>
      <p class="hint">Only your Secret Santa sees this, not the organizer or anyone else.</p>
      <label for="w2">Please avoid (allergies, "no mugs please")</label><textarea id="w2" maxlength="600" style="min-height:70px">${h(w.nogo)}</textarea>
      <p class="err" id="err"></p><button>Save wishlist</button></form>
    <div class="card"><h3>Chat with your Secret Santa</h3>${g.drawn ? `<p class="hint">You don't know who your Santa is, but you can answer their questions and drop hints here. ${g.incomingStatus === 'delivered' ? '<b>Your Santa says your gift is delivered! 🎁</b>' : ''}</p>${chatBox()}` : '<p class="hint">Opens once names are drawn.</p>'}</div></div>`;
  $('#wf').onsubmit = async e => { e.preventDefault(); try { await api('PUT', `/api/groups/${g.id}/wishlist`, { wishlist: $('#w1').value, nogo: $('#w2').value, sizes: $('#w3').value, brands: $('#w4').value, dietary: $('#w5').value, address: $('#w6').value }); toast('Wishlist saved'); } catch (x) { $('#err').textContent = x.message; } };
  if (g.drawn) startChat(g, 'santa');
}

const chatBox = () => `<div class="chat" id="chat" aria-live="polite"></div><form class="chatform" id="cf"><input id="ci" maxlength="1000" placeholder="Write a message" aria-label="Message"><button>Send</button></form>`;
function startChat(g, role) {
  const box = $('#chat'); let last = '';
  const load = async () => {
    try {
      const msgs = await api('GET', `/api/groups/${g.id}/chat/${role}`);
      const sig = msgs.map(m => m.id).join();
      if (sig === last) return; last = sig;
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      box.innerHTML = msgs.length ? msgs.map(m => `<div class="msg ${m.mine ? 'mine' : ''}">${h(m.text)}<time>${ago(m.at)}</time></div>`).join('') : '<p class="hint">No messages yet.</p>';
      if (atBottom || msgs.length <= 1) box.scrollTop = box.scrollHeight;
    } catch (e) { /* keep last */ }
  };
  load(); timers.push(setInterval(load, 4000));
  $('#cf').onsubmit = async e => { e.preventDefault(); const t = $('#ci').value.trim(); if (!t) return; try { await api('POST', `/api/groups/${g.id}/chat/${role}`, { text: t }); $('#ci').value = ''; last = ''; load(); } catch (x) { toast(x.message); } };
}

function paneOrganize(g, el) {
  const others = g.members;
  const track = g.tracking || [];
  const tally = k => track.filter(t => t.status === k).length;
  el.innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))">
    <div class="card"><h3>Invite people</h3><p class="hint">Share the link on your office chat, or print the QR code for the pantry.</p>
      <div class="row" style="align-items:flex-start"><div class="qr" id="qr"></div><div><p class="hint" style="margin:0">Invite code</p><p class="code">${h(g.code)}</p>
      <button class="small" id="copy">Copy invite link</button></div></div><p class="hint" style="overflow-wrap:anywhere">${h(g.inviteUrl)}</p>
      ${g.pending.length ? `<h3 style="margin-top:16px">Waiting for approval</h3><ul class="list">${g.pending.map(p => `<li><span class="row">${avatar(p.avatar)}${h(p.name)}</span><span class="row"><button class="small pine" data-ok="${h(p.id)}">Approve</button><button class="small ghost" data-no="${h(p.id)}">Decline</button></span></li>`).join('')}</ul>` : ''}</div>

    <div class="card"><h3>Draw names</h3>
      ${g.drawn ? `<p><span class="pill g">Drawn ${ago(g.drawnAt)}</span></p><p class="hint">Everyone has been told who to buy for. You can't see the pairs either, until the reveal.</p>
        <div class="row"><button class="gold" id="rev">${g.revealed ? 'Hide the reveal' : 'Reveal everyone'}</button><a class="btn ghost" href="/g/${h(g.id)}/reveal" data-link>Open reveal screen</a></div>
        <p style="margin-top:16px"><button class="danger small" id="reset">Undo the draw</button></p>`
      : `<p class="hint">${g.memberCount} ${g.memberCount === 1 ? 'person' : 'people'} so far. Nobody gets themselves, and excluded pairs never match.</p>
        ${g.draftReady ? `<p><b>A draw is ready.</b> Everyone has a match. Confirm to tell everyone, or draw again.</p><div class="row"><button class="pine" id="confirm">Confirm and notify everyone</button><button class="ghost" id="draw">Draw again</button></div>` : `<button id="draw" ${g.memberCount < 3 ? 'disabled' : ''}>Draw names</button>${g.memberCount < 3 ? '<p class="hint">You need at least 3 people.</p>' : ''}`}
        <h3 style="margin-top:20px">Never pair these people</h3><p class="hint">For example a manager and their direct report, or a couple.</p>
        <ul class="list">${g.exclusions.map((x, i) => `<li><span>${h(x.a.name)} ⇄ ${h(x.b.name)}</span><button class="small ghost" data-ex="${i}">Remove</button></li>`).join('') || ''}</ul>
        <div class="two"><select id="ea" aria-label="First person">${others.map(m => `<option value="${h(m.id)}">${h(m.name)}</option>`).join('')}</select><select id="eb" aria-label="Second person">${others.map((m, i) => `<option value="${h(m.id)}" ${i === 1 ? 'selected' : ''}>${h(m.name)}</option>`).join('')}</select></div>
        <p><button class="small ghost" id="addex">Add exclusion</button></p>
        <h3 style="margin-top:20px">People</h3><ul class="list">${others.filter(m => m.id !== me.id).map(m => `<li><span class="row">${avatar(m.avatar)}${h(m.name)}</span><button class="small ghost" data-rm="${h(m.id)}">Remove</button></li>`).join('')}</ul>`}
      <p class="err" id="err"></p></div>

    ${g.drawn ? `<div class="card"><h3>Gift tracker</h3><p class="hint">Who each gift is for, never who it's from.</p>
      <div class="row"><span class="pill">${tally('none')} not bought</span><span class="pill y">${tally('purchased')} bought</span><span class="pill g">${tally('delivered')} delivered</span></div>
      <ul class="list">${track.map(t => `<li><span>Gift for ${h(t.giftee.name)}${t.wishlistDone ? '' : ' <small class="hint">(no wishlist)</small>'}</span><span class="pill ${t.status === 'delivered' ? 'g' : t.status === 'purchased' ? 'y' : ''}">${({ none: 'Not bought', purchased: 'Bought', delivered: 'Delivered' })[t.status]}</span></li>`).join('')}</ul></div>` : ''}

    ${g.guests.length ? `<div class="card"><h3>Forgotten personal codes</h3><p class="hint">If someone lost their code, make a new one and send it to them privately. Their old code stops working.</p>
      <ul class="list">${g.members.filter(m => g.guests.includes(m.id)).map(m => `<li><span class="row">${avatar(m.avatar)}${h(m.name)}</span><span class="row"><b class="newkey" id="nk-${h(m.id)}"></b><button class="small ghost" data-nk="${h(m.id)}">New code</button></span></li>`).join('')}</ul></div>` : ''}

    <div class="card"><h3>Reminders</h3><p class="hint">Automatic reminders go out a day before the joining deadline and a day before the exchange, by each person's SMS or WhatsApp choice.</p>
      <label for="rt">Send a reminder now</label><input id="rt" maxlength="300" placeholder="🎄 Don't forget to fill in your wishlist!"><p><button class="small pine" id="remind" ${g.withPhone ? '' : 'disabled'}>Send to ${g.withPhone} with a mobile number</button></p><p class="hint">${g.memberCount - g.withPhone} of ${g.memberCount} haven't added a mobile number in their profile, so they won't get texts.</p>
      <h3 style="margin-top:16px">Recent messages${config.demo ? ' (demo: not actually sent)' : ''}</h3>
      <ul class="list outbox">${g.outbox.map(n => `<li>${h(n.text)}<br><small>${h(n.channel)} to ${h(n.to)} · ${ago(n.at)} · ${h(n.status)}</small></li>`).join('') || '<li class="hint">Nothing sent yet.</li>'}</ul></div>

    <form class="card" id="sf"><h3>Settings</h3>${settingsForm(g, g.pastGroups)}<p class="err" id="err2"></p><div class="row"><button>Save settings</button><button type="button" class="danger" id="del">Delete exchange</button></div></form></div>`;

  try { const q = qrcode(0, 'M'); q.addData(g.inviteUrl); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { $('#qr').hidden = true; }
  const err = $('#err');
  const act = fn => async (e) => { err.textContent = ''; try { await fn(e); reload(g); } catch (x) { err.textContent = x.message; } };
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(g.inviteUrl); toast('Invite link copied'); } catch { toast('Copy failed. Select the link below.'); } };
  el.querySelectorAll('[data-ok],[data-no]').forEach(b => b.onclick = act(() => api('POST', `/api/groups/${g.id}/pending/${b.dataset.ok || b.dataset.no}`, { approve: !!b.dataset.ok })));
  const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = act(fn); };
  on('#draw', async () => { const r = await api('POST', `/api/groups/${g.id}/draw`, {}); toast(r.note || 'Draw ready. Confirm to notify everyone.'); });
  on('#confirm', async () => { await api('POST', `/api/groups/${g.id}/confirm`, {}); toast('Names drawn! Everyone has been notified.'); });
  on('#rev', () => api('POST', `/api/groups/${g.id}/reveal`, { revealed: !g.revealed }));
  const rs = $('#reset'); if (rs) rs.onclick = e => { if (!rs.dataset.sure) { rs.dataset.sure = 1; rs.textContent = 'Tap again: this clears all matches and chats'; return; } act(() => api('POST', `/api/groups/${g.id}/reset`, {}))(e); };
  on('#addex', () => api('POST', `/api/groups/${g.id}/exclusions`, { a: $('#ea').value, b: $('#eb').value }));
  el.querySelectorAll('[data-ex]').forEach(b => b.onclick = act(() => api('DELETE', `/api/groups/${g.id}/exclusions/${b.dataset.ex}`)));
  el.querySelectorAll('[data-nk]').forEach(b => b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to replace'; return; }
    try { const r = await api('POST', `/api/groups/${g.id}/members/${b.dataset.nk}/newcode`); document.getElementById('nk-' + b.dataset.nk).textContent = r.key; b.remove(); } catch (x) { toast(x.message); }
  });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = act(() => api('DELETE', `/api/groups/${g.id}/members/${b.dataset.rm}`)));
  $('#remind').onclick = act(async () => { const r = await api('POST', `/api/groups/${g.id}/remind`, { text: $('#rt').value }); toast(`Reminder sent to ${r.sent} people`); });
  $('#sf').onsubmit = async e => { e.preventDefault(); try { await api('PUT', `/api/groups/${g.id}`, readSettings()); toast('Settings saved'); reload(g); } catch (x) { $('#err2').textContent = x.message; } };
  const del = $('#del'); del.onclick = async () => { if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Tap again to delete for everyone'; return; } await api('DELETE', `/api/groups/${g.id}`); go('/'); };
}

// ---------- reveal screen ----------
async function viewReveal(gid) {
  let g = await api('GET', '/api/groups/' + gid);
  document.body.classList.add('reveal-mode');
  if (!g.revealed) {
    app.innerHTML = `<div class="reveal"><h1>${h(g.name)}</h1><p>The reveal hasn't started yet.</p>${g.isOrganizer && g.drawn ? '<button class="gold" id="start">Start the big reveal</button>' : ''}<a href="/g/${h(gid)}" data-link style="color:#fff">Back</a></div>`;
    const s = $('#start'); if (s) s.onclick = async () => { await api('POST', `/api/groups/${gid}/reveal`, { revealed: true }); viewReveal(gid); };
    return;
  }
  const pairs = g.pairs.slice(); let i = 0, shown = false;
  const draw = () => {
    if (i >= pairs.length) { app.innerHTML = `<div class="reveal"><h1>Merry Christmas! 🎄</h1><p>All ${pairs.length} Secret Santas revealed.</p><div class="row"><button class="gold" id="again">Watch again</button><a class="btn ghost" style="color:#fff" href="/g/${h(gid)}" data-link>Back to the exchange</a></div></div>`; $('#again').onclick = () => { i = 0; shown = false; draw(); }; return; }
    const p = pairs[i];
    app.innerHTML = `<div class="reveal"><p class="progress">${i + 1} of ${pairs.length}</p><h1>Who was ${h(p.giftee.name)}'s Secret Santa?</h1>
      <div class="stage"><div class="who">${shown ? `<span class="pop">${avatar(p.santa.avatar)}</span>${h(p.santa.name)}` : '<div class="mystery">?</div>???'}<small>Secret Santa</small></div><div class="arrow">🎁→</div><div class="who">${avatar(p.giftee.avatar)}${h(p.giftee.name)}<small>Giftee</small></div></div>
      <div class="row"><button class="gold" id="nx">${shown ? (i + 1 < pairs.length ? 'Next' : 'Finish') : 'Reveal!'}</button><a class="btn ghost" style="color:#fff" href="/g/${h(gid)}" data-link>Exit</a></div><p class="progress">Tip: press the space bar to continue. Great on the meeting room TV.</p></div>`;
    $('#nx').onclick = step; $('#nx').focus();
  };
  const step = () => { if (!shown) shown = true; else { i++; shown = false; } draw(); };
  const key = e => { if (!document.body.classList.contains('reveal-mode')) return removeEventListener('keydown', key); if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); step(); } };
  addEventListener('keydown', key);
  draw();
}

api('GET', '/api/config').then(c => { config = c; }).catch(() => {}).finally(route);
}
