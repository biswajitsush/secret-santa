// Secret Santa for the office: zero-dependency Node.js server (Node 18+).
// Run: node server.js   then open http://localhost:3000
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const PUBLIC = path.join(__dirname, 'public');
const DEFAULT_CC = process.env.DEFAULT_COUNTRY_CODE || '91';
let BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const BASE_FIXED = !!process.env.BASE_URL;
const SMS = {
  sid: process.env.TWILIO_ACCOUNT_SID,
  token: process.env.TWILIO_AUTH_TOKEN,
  from: process.env.TWILIO_SMS_FROM,
  waFrom: process.env.TWILIO_WHATSAPP_FROM,
};
const LIVE_SMS = !!(SMS.sid && SMS.token && (SMS.from || SMS.waFrom));
const DEMO = !LIVE_SMS || process.env.DEMO_MODE === '1';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

// ---------- storage ----------
// With DATABASE_URL (free Postgres such as Neon or Supabase) data lives in the database.
// Without it, data is kept in data.json next to this file.
let db = { users: {}, otps: {}, sessions: {}, groups: {}, messages: [], notifications: [] };
const DATABASE_URL = process.env.DATABASE_URL;
let pool = null, saveTimer = null, saving = Promise.resolve(), loaded = false;
async function loadData() {
  if (DATABASE_URL) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false }, max: 3 });
    await pool.query('CREATE TABLE IF NOT EXISTS santa_store (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz DEFAULT now())');
    const r = await pool.query("SELECT value FROM santa_store WHERE key = 'main'");
    if (r.rows[0]) db = Object.assign(db, r.rows[0].value);
    console.log('   Storage: database');
  } else {
    try { db = Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) { /* first run */ }
    console.log('   Storage: ' + DATA_FILE);
  }
  loaded = true;
}
function save() {
  if (!loaded) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const json = JSON.stringify(db);
    if (pool) {
      saving = saving.then(() => pool.query("INSERT INTO santa_store (key, value, updated_at) VALUES ('main', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [json]))
        .catch(e => console.error('Save failed:', e.message));
    } else {
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, json);
      fs.renameSync(tmp, DATA_FILE);
    }
  }, 300);
}

const id = (n = 12) => crypto.randomBytes(n).toString('base64url');
const now = () => Date.now();
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const cleanMulti = (s, max = 2000) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max);

function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1).replace(/\+/g, '');
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.length === 10) d = DEFAULT_CC + d;
  else if (d.length === 11 && d.startsWith('0')) d = DEFAULT_CC + d.slice(1);
  return /^\d{8,15}$/.test(d) ? '+' + d : null;
}

// ---------- messaging (SMS / WhatsApp) ----------
async function sendMessage(phone, text, channel = 'sms', groupId = null) {
  const note = { id: id(6), to: phone, channel, text, at: now(), groupId, status: 'demo' };
  db.notifications.push(note);
  if (db.notifications.length > 5000) db.notifications.splice(0, 1000);
  save();
  if (!LIVE_SMS) { console.log(`[demo ${channel}] to ${phone}: ${text}`); return note; }
  const wa = channel === 'whatsapp' && SMS.waFrom;
  const body = new URLSearchParams({
    To: wa ? 'whatsapp:' + phone : phone,
    From: wa ? 'whatsapp:' + SMS.waFrom : (SMS.from || SMS.waFrom),
    Body: text,
  });
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${SMS.sid}/Messages.json`, {
      method: 'POST', body,
      headers: { Authorization: 'Basic ' + Buffer.from(SMS.sid + ':' + SMS.token).toString('base64') },
    });
    note.status = r.ok ? 'sent' : 'failed (' + r.status + ')';
  } catch (e) { note.status = 'failed (' + e.message + ')'; }
  save();
  return note;
}
const notifyUser = (u, text, groupId) => u.phone ? sendMessage(u.phone, text, u.notify === 'whatsapp' ? 'whatsapp' : 'sms', groupId) : null;

// ---------- helpers ----------
function send(res, code, obj, headers = {}) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers));
  res.end(JSON.stringify(obj));
}
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (code, msg) => { throw new HttpError(code, msg); };

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 64 * 1024) { reject(new HttpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new HttpError(400, 'Bad JSON')); } });
    req.on('error', reject);
  });
}
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function currentUser(req) {
  const t = cookies(req).sid; if (!t) return null;
  const s = db.sessions[hash(t)];
  if (!s || s.exp < now()) return null;
  return db.users[s.userId] || null;
}

// simple rate limiter
const hits = new Map();
function limit(key, max, windowMs) {
  const t = now(); const arr = (hits.get(key) || []).filter(x => x > t - windowMs);
  if (arr.length >= max) return false;
  arr.push(t); hits.set(key, arr); return true;
}

const pub = u => u && ({ id: u.id, name: u.name || 'New elf', avatar: u.avatar || 'santa' });
const deadlinePassed = g => g.joinDeadline && new Date(g.joinDeadline).getTime() < now();
function santaOf(g, uid) { if (!g.assignments) return null; for (const [s, r] of Object.entries(g.assignments)) if (r === uid) return s; return null; }
function getGroup(gid, user) {
  const g = db.groups[gid]; if (!g) fail(404, 'Group not found');
  if (!g.members[user.id]) fail(403, 'You are not in this group');
  return g;
}
const mustOrganize = (g, u) => { if (g.organizerId !== u.id) fail(403, 'Only the organizer can do this'); };

function groupSummary(g, me) {
  return {
    id: g.id, name: g.name, company: g.company, office: g.office, budget: g.budget, currency: g.currency,
    exchangeDate: g.exchangeDate, joinDeadline: g.joinDeadline, memberCount: Object.keys(g.members).length,
    drawn: !!g.assignments, revealed: !!g.revealed, isOrganizer: g.organizerId === me.id,
  };
}

function groupDetail(g, me) {
  const out = groupSummary(g, me);
  out.code = g.code;
  out.inviteUrl = `${BASE_URL}/join/${g.code}`;
  out.organizer = pub(db.users[g.organizerId]);
  out.members = Object.keys(g.members).map(uid => pub(db.users[uid]));
  const mine = g.members[me.id];
  out.myWishlist = wishOf(mine);
  out.requireApproval = !!g.requireApproval;
  out.avoidFrom = g.avoidFrom || null;
  out.draftReady = !!g.draft;
  if (g.assignments) {
    const gid = g.assignments[me.id];
    const gm = g.members[gid] || {};
    out.giftee = Object.assign(pub(db.users[gid]), wishOf(gm));
    out.giftStatus = (g.gifts || {})[me.id] || 'none';
    const mySanta = santaOf(g, me.id);
    out.incomingStatus = (g.gifts || {})[mySanta] === 'delivered' ? 'delivered' : 'waiting';
  }
  if (g.revealed && g.assignments) {
    out.pairs = Object.entries(g.assignments).map(([s, r]) => ({ santa: pub(db.users[s]), giftee: pub(db.users[r]) }));
    out.mySanta = pub(db.users[santaOf(g, me.id)]);
  }
  if (g.organizerId === me.id) {
    out.exclusions = g.exclusions.map(([a, b]) => ({ a: pub(db.users[a]), b: pub(db.users[b]) }));
    out.drawnAt = g.drawnAt || null;
    out.guests = Object.keys(g.members).filter(u => u !== me.id && db.users[u]?.kind !== 'google');
    out.withPhone = Object.keys(g.members).filter(u => db.users[u]?.phone).length;
    out.pending = Object.keys(g.pending || {}).map(uid => pub(db.users[uid]));
    if (g.assignments) out.tracking = Object.entries(g.assignments).map(([s, r]) => ({ giftee: pub(db.users[r]), status: (g.gifts || {})[s] || 'none', wishlistDone: !!(g.members[r].wishlist || '').trim() }));
    out.pastGroups = Object.values(db.groups).filter(x => x.id !== g.id && x.organizerId === me.id && x.assignments).map(x => ({ id: x.id, name: x.name }));
    out.reminders = g.remindersSent || {};
    out.outbox = db.notifications.filter(n => n.groupId === g.id).slice(-30).reverse()
      .map(n => ({ to: maskPhone(n.to), channel: n.channel, text: n.text, at: n.at, status: n.status }));
  }
  return out;
}
const sameName = (g, name, uid) => Object.keys(g.members).concat(Object.keys(g.pending || {})).some(id => id !== uid && (db.users[id]?.name || '').trim().toLowerCase() === String(name).trim().toLowerCase());
const wishOf = m => ({ wishlist: m.wishlist || '', nogo: m.nogo || '', sizes: m.sizes || '', brands: m.brands || '', dietary: m.dietary || '', address: m.address || '' });
const maskPhone = p => String(p).slice(0, 3) + '•••••' + String(p).slice(-3);

// derangement with exclusions; randomized backtracking
function draw(memberIds, exclusions) {
  const banned = new Set();
  exclusions.forEach(([a, b]) => { banned.add(a + '>' + b); banned.add(b + '>' + a); });
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (let attempt = 0; attempt < 50; attempt++) {
    const santas = shuffle(memberIds.slice());
    const used = new Set(); const result = {}; let steps = 0;
    const solve = i => {
      if (++steps > 200000) return false;
      if (i === santas.length) return true;
      const s = santas[i];
      for (const r of shuffle(memberIds.slice())) {
        if (r === s || used.has(r) || banned.has(s + '>' + r)) continue;
        used.add(r); result[s] = r;
        if (solve(i + 1)) return true;
        used.delete(r); delete result[s];
      }
      return false;
    };
    if (solve(0)) return result;
  }
  return null;
}

// ---------- reminders scheduler ----------
const DAY = 86400000;
function fmtDate(d) { return new Date(d + (d.length === 10 ? 'T00:00' : '')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
function runReminders() {
  if (!loaded) return;
  const t = now();
  for (const [k, v] of Object.entries(db.sessions)) if (v.exp < t) delete db.sessions[k];
  for (const [k, v] of Object.entries(db.otps)) if (v.exp < t) delete db.otps[k];
  for (const g of Object.values(db.groups)) {
    g.remindersSent = g.remindersSent || {};
    const members = Object.keys(g.members).map(u => db.users[u]).filter(Boolean);
    if (g.joinDeadline && !g.assignments && !g.remindersSent.deadline) {
      const dl = new Date(g.joinDeadline).getTime();
      if (dl - t < DAY && dl > t) {
        g.remindersSent.deadline = t;
        members.forEach(u => notifyUser(u, `🎅 ${g.name}: joining closes ${fmtDate(g.joinDeadline)}. Add your wishlist now: ${BASE_URL}/g/${g.id}`, g.id));
        const org = db.users[g.organizerId];
        if (org) notifyUser(org, `🎅 ${g.name}: ${members.length} people have joined. Run the draw after the deadline: ${BASE_URL}/g/${g.id}`, g.id);
      }
    }
    if (g.exchangeDate && g.assignments && !g.remindersSent.exchange) {
      const ex = new Date(g.exchangeDate + 'T09:00').getTime();
      if (ex - t < DAY && ex > t - DAY / 2) {
        g.remindersSent.exchange = t;
        members.forEach(u => notifyUser(u, `🎁 ${g.name}: gift exchange is ${fmtDate(g.exchangeDate)}! Budget ${g.currency}${g.budget}. Don't forget your gift. ${BASE_URL}/g/${g.id}`, g.id));
      }
    }
  }
  save();
}
setInterval(runReminders, 10 * 60 * 1000).unref();
setTimeout(runReminders, 5000).unref();

// ---------- routes ----------
const routes = [];
const route = (method, pattern, auth, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '([^/]+)') + '$'), auth, fn });

route('GET', '/api/config', false, () => ({ demo: DEMO, googleClientId: GOOGLE_CLIENT_ID, defaultCountryCode: DEFAULT_CC }));

function startSession(res, user) {
  const token = id(24);
  db.sessions[hash(token)] = { userId: user.id, exp: now() + 60 * DAY };
  save();
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 86400}${BASE_URL.startsWith('https') ? '; Secure' : ''}`);
}
function googleUser(email, name, sub) {
  email = String(email).toLowerCase();
  let user = Object.values(db.users).find(u => u.email === email);
  if (!user) { user = { id: id(9), kind: 'google', email, sub, name: clean(name, 40), avatar: 'santa', notify: 'sms', createdAt: now() }; db.users[user.id] = user; }
  user.kind = 'google';
  return user;
}
// Organizer sign-in with Google (Google Identity Services ID token)
route('POST', '/api/auth/google', false, async ({ body, res, ip }) => {
  if (!GOOGLE_CLIENT_ID) fail(400, 'Google sign-in is not set up yet');
  if (!limit('g:' + ip, 30, 60 * 60000)) fail(429, 'Too many tries. Wait a few minutes.');
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(body.credential || '')));
  const t = await r.json().catch(() => ({}));
  if (!r.ok || t.aud !== GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss) || String(t.email_verified) !== 'true' || Number(t.exp) * 1000 < now())
    fail(401, 'Google sign-in failed. Please try again.');
  const user = googleUser(t.email, t.name || t.given_name || '', t.sub);
  startSession(res, user);
  return { ok: true };
});
// Used only while GOOGLE_CLIENT_ID is not set, so the app can be tried.
route('POST', '/api/auth/demo', false, ({ body, res }) => {
  if (GOOGLE_CLIENT_ID) fail(400, 'Please sign in with Google');
  const email = clean(body.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Enter a valid email address');
  startSession(res, googleUser(email, '', null));
  return { ok: true };
});
// Participants come back on another device with their personal code
route('POST', '/api/auth/key', false, ({ body, res, ip }) => {
  if (!limit('key:' + ip, 20, 60 * 60000)) fail(429, 'Too many tries. Wait a few minutes.');
  const key = clean(body.key, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const user = key && Object.values(db.users).find(u => u.key === key);
  if (!user) fail(400, 'That personal code is not right');
  startSession(res, user);
  return { ok: true };
});

route('POST', '/api/auth/logout', false, ({ req, res }) => {
  const t = cookies(req).sid; if (t) { delete db.sessions[hash(t)]; save(); }
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  return { ok: true };
});

route('GET', '/api/me', true, ({ user }) => ({ id: user.id, kind: user.kind || 'guest', email: user.email || '', key: user.key || '', phone: user.phone || '', name: user.name, avatar: user.avatar, notify: user.notify }));
route('PUT', '/api/me', true, ({ user, body }) => {
  if (body.name !== undefined) { const n = clean(body.name, 40); if (!n) fail(400, 'Please enter your name');
    const clash = Object.values(db.groups).find(g => g.members[user.id] && sameName(g, n, user.id));
    if (clash) fail(400, `Someone in ${clash.name} is already called ${n}. Add your surname or initial.`);
    user.name = n; }
  if (body.avatar) user.avatar = clean(body.avatar, 20);
  if (body.notify) user.notify = body.notify === 'whatsapp' ? 'whatsapp' : 'sms';
  if (body.phone !== undefined) { if (!String(body.phone).trim()) user.phone = ''; else { const p = normPhone(body.phone); if (!p) fail(400, 'Enter a valid mobile number, or leave it empty'); user.phone = p; } }
  save(); return { ok: true };
});

route('GET', '/api/groups', true, ({ user }) => Object.values(db.groups).filter(g => g.members[user.id]).map(g => groupSummary(g, user)));

function applySettings(g, b) {
  if (b.name !== undefined) { g.name = clean(b.name, 60); if (!g.name) fail(400, 'Give the exchange a name'); }
  if (b.company !== undefined) g.company = clean(b.company, 60);
  if (b.office !== undefined) g.office = clean(b.office, 60);
  if (b.budget !== undefined) { const n = Number(b.budget); if (!(n >= 0 && n < 1e7)) fail(400, 'Budget must be a number'); g.budget = Math.round(n); }
  if (b.currency !== undefined) g.currency = clean(b.currency, 4) || '₹';
  if (b.exchangeDate !== undefined) { if (b.exchangeDate && !/^\d{4}-\d{2}-\d{2}$/.test(b.exchangeDate)) fail(400, 'Bad exchange date'); g.exchangeDate = b.exchangeDate; g.remindersSent && delete g.remindersSent.exchange; }
  if (b.joinDeadline !== undefined) { if (b.joinDeadline && isNaN(new Date(b.joinDeadline))) fail(400, 'Bad deadline'); g.joinDeadline = b.joinDeadline; g.remindersSent && delete g.remindersSent.deadline; }
  if (b.requireApproval !== undefined) g.requireApproval = !!b.requireApproval;
  if (b.avoidFrom !== undefined) g.avoidFrom = b.avoidFrom && db.groups[b.avoidFrom] ? b.avoidFrom : null;
  if (g.exchangeDate && g.joinDeadline && new Date(g.joinDeadline) > new Date(g.exchangeDate + 'T23:59')) fail(400, 'The joining deadline must be before the exchange day');
}

route('POST', '/api/groups', true, ({ user, body }) => {
  if (user.kind !== 'google') fail(403, 'Organizers sign in with Google to create an exchange');
  if (!user.name) fail(400, 'Set your name first');
  const g = { id: id(8), code: id(5).replace(/[-_]/g, 'x').toUpperCase(), organizerId: user.id, createdAt: now(),
    members: { [user.id]: { joinedAt: now(), wishlist: '', nogo: '' } }, exclusions: [], assignments: null, revealed: false, remindersSent: {} };
  applySettings(g, Object.assign({ currency: '₹', budget: 500 }, body));
  db.groups[g.id] = g; save();
  return { id: g.id };
});

route('GET', '/api/groups/:id', true, ({ user, params }) => groupDetail(getGroup(params[0], user), user));
route('PUT', '/api/groups/:id', true, ({ user, params, body }) => { const g = getGroup(params[0], user); mustOrganize(g, user); applySettings(g, body); save(); return { ok: true }; });
route('DELETE', '/api/groups/:id', true, ({ user, params }) => { const g = getGroup(params[0], user); mustOrganize(g, user); delete db.groups[g.id]; db.messages = db.messages.filter(m => m.groupId !== g.id); save(); return { ok: true }; });

route('GET', '/api/join/:code', false, ({ user, params }) => {
  const g = Object.values(db.groups).find(x => x.code === String(params[0]).toUpperCase());
  if (!g) fail(404, 'No exchange with that code');
  const me = user || { id: '' };
  return Object.assign(groupSummary(g, me), { organizer: pub(db.users[g.organizerId]), loggedIn: !!user, already: !!g.members[me.id], pending: !!(g.pending || {})[me.id], closed: !!g.assignments || deadlinePassed(g) });
});
route('POST', '/api/join/:code', false, ({ user, params, body, res, ip }) => {
  const g = Object.values(db.groups).find(x => x.code === String(params[0]).toUpperCase());
  if (!g) fail(404, 'No exchange with that code');
  if (g.assignments) fail(400, 'Names have already been drawn for this exchange');
  if (deadlinePassed(g)) fail(400, 'The joining deadline has passed');
  let newKey = null;
  if (!user) {
    if (!limit('join:' + ip, 30, 60 * 60000)) fail(429, 'Too many tries. Wait a few minutes.');
    const name = clean(body.name, 40); if (!name) fail(400, 'Please enter your name');
    if (sameName(g, name, '')) fail(400, `Someone called ${name} has already joined. Add your surname or initial, like "${name} K".`);
    let key; do { key = crypto.randomBytes(6).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); } while (key.length < 6 || Object.values(db.users).some(u => u.key === key));
    user = { id: id(9), kind: 'guest', name, avatar: clean(body.avatar, 20) || 'elf', key, notify: 'sms', createdAt: now() };
    db.users[user.id] = user; newKey = key;
    startSession(res, user);
  }
  if (!user.name) fail(400, 'Set your name first');
  if (g.members[user.id]) return { id: g.id };
  if (sameName(g, user.name, user.id)) { fail(400, `Someone called ${user.name} has already joined. Add your surname or initial, like "${user.name} K".`); }
  if (g.assignments) fail(400, 'Names have already been drawn for this exchange');
  if (deadlinePassed(g)) fail(400, 'The joining deadline has passed');
  if (Object.keys(g.members).length >= 500) fail(400, 'This exchange is full');
  if (g.requireApproval && user.id !== g.organizerId) {
    g.pending = g.pending || {};
    if (!g.pending[user.id]) {
      g.pending[user.id] = now(); save();
      const org = db.users[g.organizerId];
      if (org) notifyUser(org, `🎅 ${user.name} asked to join ${g.name}. Approve them in the app: ${BASE_URL}/g/${g.id}`, g.id);
    }
    return { pending: true, key: newKey };
  }
  g.members[user.id] = { joinedAt: now(), wishlist: '', nogo: '' }; g.draft = null; save();
  return { id: g.id, key: newKey };
});

route('PUT', '/api/groups/:id/wishlist', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); const m = g.members[user.id];
  m.wishlist = cleanMulti(body.wishlist, 1500); m.nogo = cleanMulti(body.nogo, 600);
  m.sizes = clean(body.sizes, 120); m.brands = clean(body.brands, 160); m.dietary = clean(body.dietary, 160); m.address = cleanMulti(body.address, 400); save();
  return { ok: true };
});

route('DELETE', '/api/groups/:id/members/:uid', true, ({ user, params }) => {
  const g = getGroup(params[0], user); const uid = params[1];
  if (uid !== user.id) mustOrganize(g, user);
  if (uid === g.organizerId) fail(400, 'The organizer cannot leave. Delete the exchange instead.');
  if (g.assignments) fail(400, 'Names are already drawn. Reset the draw first.');
  delete g.members[uid]; g.draft = null; g.exclusions = g.exclusions.filter(([a, b]) => a !== uid && b !== uid); save();
  return { ok: true };
});

route('POST', '/api/groups/:id/pending/:uid', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user); const uid = params[1];
  if (!(g.pending || {})[uid]) fail(404, 'No such request');
  delete g.pending[uid];
  const u = db.users[uid];
  if (body.approve) {
    if (g.assignments) fail(400, 'Names are already drawn');
    g.members[uid] = { joinedAt: now(), wishlist: '', nogo: '' }; g.draft = null;
    if (u) notifyUser(u, `🎄 You're in! ${g.name} approved you. Add your wishlist: ${BASE_URL}/g/${g.id}`, g.id);
  }
  save(); return { ok: true };
});
route('PUT', '/api/groups/:id/gift', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); if (!g.assignments) fail(400, 'Names are not drawn yet');
  const st = ['none', 'purchased', 'delivered'].includes(body.status) ? body.status : 'none';
  g.gifts = g.gifts || {}; g.gifts[user.id] = st; save(); return { ok: true };
});

route('POST', '/api/groups/:id/members/:uid/newcode', true, ({ user, params }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  const u = g.members[params[1]] && db.users[params[1]];
  if (!u) fail(404, 'Person not found');
  if (u.kind === 'google') fail(400, 'This person signs in with Google');
  let key; do { key = crypto.randomBytes(6).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); } while (key.length < 6 || Object.values(db.users).some(x => x.key === key));
  u.key = key;
  for (const [k, v] of Object.entries(db.sessions)) if (v.userId === u.id) delete db.sessions[k];
  save(); return { key };
});

route('POST', '/api/groups/:id/exclusions', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  const { a, b } = body;
  if (!g.members[a] || !g.members[b] || a === b) fail(400, 'Pick two different people');
  if (g.exclusions.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) fail(400, 'That pair is already excluded');
  g.exclusions.push([a, b]); save(); return { ok: true };
});
route('DELETE', '/api/groups/:id/exclusions/:idx', true, ({ user, params }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  g.exclusions.splice(Number(params[1]), 1); save(); return { ok: true };
});

route('POST', '/api/groups/:id/draw', true, async ({ user, params, body }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  if (g.assignments && !body.redo) fail(400, 'Names are already drawn');
  const ids = Object.keys(g.members);
  if (ids.length < 3) fail(400, 'You need at least 3 people for a Secret Santa');
  const bans = g.exclusions.slice();
  const prev = g.avoidFrom && db.groups[g.avoidFrom];
  if (prev && prev.assignments) Object.entries(prev.assignments).forEach(([s, r]) => { if (g.members[s] && g.members[r]) bans.push([s, r]); });
  let a = draw(ids, bans);
  let note = '';
  if (!a && prev) { a = draw(ids, g.exclusions); note = 'Some pairs from last time had to repeat.'; }
  if (!a) fail(400, 'No fair draw is possible with these exclusions. Remove a few and try again.');
  g.draft = a; g.draftNote = note; save();
  return { ok: true, people: ids.length, note };
});
route('POST', '/api/groups/:id/confirm', true, ({ user, params }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  if (!g.draft) fail(400, 'Draw names first');
  const ids = Object.keys(g.members);
  if (ids.some(u => !g.draft[u])) { g.draft = null; save(); fail(400, 'People changed since the draw. Draw again.'); }
  g.assignments = g.draft; g.draft = null; g.drawnAt = now(); g.revealed = false; g.gifts = {};
  db.messages = db.messages.filter(m => m.groupId !== g.id);
  save();
  ids.forEach(uid => { const u = db.users[uid]; if (u) notifyUser(u, `🎅 Names are drawn for ${g.name}! Open the app to see who you're buying for: ${BASE_URL}/g/${g.id}`, g.id); });
  return { ok: true };
});
route('POST', '/api/groups/:id/reset', true, ({ user, params }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  g.assignments = null; g.draft = null; g.gifts = {}; g.drawnAt = null; g.revealed = false; db.messages = db.messages.filter(m => m.groupId !== g.id); save();
  return { ok: true };
});
route('POST', '/api/groups/:id/reveal', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  if (!g.assignments) fail(400, 'Draw names first');
  g.revealed = body.revealed !== false; save(); return { ok: true };
});
route('POST', '/api/groups/:id/remind', true, async ({ user, params, body }) => {
  const g = getGroup(params[0], user); mustOrganize(g, user);
  if (!limit('remind:' + g.id, 5, 60 * 60000)) fail(429, 'You can send 5 reminders an hour');
  const text = clean(body.text, 300) || `🎄 Reminder from ${g.name}: open the Secret Santa app.`;
  const uids = Object.keys(g.members);
  for (const uid of uids) { const u = db.users[uid]; if (u) await notifyUser(u, `${text} ${BASE_URL}/g/${g.id}`, g.id); }
  return { ok: true, sent: uids.length };
});

// anonymous chat. role "giftee" = I'm the Santa writing to my giftee. role "santa" = I'm writing to my Santa.
function thread(g, user, role) {
  if (!g.assignments) fail(400, 'Chat opens after names are drawn');
  if (role === 'giftee') return { santaId: user.id, me: 'santa' };
  if (role === 'santa') return { santaId: santaOf(g, user.id), me: 'giftee' };
  fail(400, 'Bad chat');
}
route('GET', '/api/groups/:id/chat/:role', true, ({ user, params }) => {
  const g = getGroup(params[0], user); const t = thread(g, user, params[1]);
  return db.messages.filter(m => m.groupId === g.id && m.santaId === t.santaId)
    .map(m => ({ id: m.id, mine: m.from === t.me, text: m.text, at: m.at }));
});
route('POST', '/api/groups/:id/chat/:role', true, ({ user, params, body }) => {
  const g = getGroup(params[0], user); const t = thread(g, user, params[1]);
  const text = cleanMulti(body.text, 1000); if (!text) fail(400, 'Write a message');
  if (!limit('chat:' + user.id, 30, 60000)) fail(429, 'Slow down a little');
  db.messages.push({ id: id(6), groupId: g.id, santaId: t.santaId, from: t.me, text, at: now() });
  save(); return { ok: true };
});

// ---------- static ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (!BASE_FIXED && req.headers.host && !/^localhost|^127\./.test(req.headers.host)) BASE_URL = (req.headers['x-forwarded-proto'] || 'https').split(',')[0] + '://' + req.headers.host;
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  try {
    const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
    if (!r) fail(404, 'Not found');
    const params = url.pathname.match(r.re).slice(1).map(decodeURIComponent);
    const user = currentUser(req);
    if (r.auth && !user) fail(401, 'Please log in');
    if (req.method !== 'GET' && req.headers['content-type'] && !req.headers['content-type'].includes('application/json')) fail(415, 'JSON only');
    const body = req.method === 'GET' ? {} : await readBody(req);
    const ip = req.socket.remoteAddress;
    const out = await r.fn({ req, res, user, body, params, ip, url });
    send(res, 200, out);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    send(res, e.code || 500, { error: e instanceof HttpError ? e.message : 'Something went wrong' });
  }
});

if (require.main === module) {
  loadData().catch(e => { console.error('Could not load data:', e.message); process.exit(1); }).then(() => server.listen(PORT, () => {
    console.log(`🎅 Secret Santa running at ${BASE_URL}`);
    console.log(GOOGLE_CLIENT_ID ? '   Organizers sign in with Google.' : '   Google sign-in not set up: organizers sign in with just an email (demo).');
    console.log(DEMO ? '   Texts are logged, not sent.' : '   Reminders go out through Twilio.');
  }));
}
module.exports = { draw, normPhone, server };
