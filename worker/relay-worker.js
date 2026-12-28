/* Menu Hauler website and relay: the Cloudflare Worker "menurunner" (free plan), at https://menuhauler.com
   (also menurunner.ochudson05.workers.dev, which the claude.ai copy's relay setting uses).

   It serves the tools as a website (the files in public/, built by scripts/build_apps.py) and the API they use there:
     /login, /auth/start, /auth/verify, /auth/logout   sign-in with a 6-digit code emailed to an allowed address
     /api/me                  who is signed in, and what they may do
     /api/account             your own account for the settings panel: details, display name, sign out everywhere
     /api/seen                which tool a person opened (for the admin page)
     /api/admin/*             the admin page (/admin): people, permissions, activity; owner and admins only
     /api/intake/*            customer intake links for a venue (signed in); /api/public/intake/<token> is the form's own API
     /intake/<token>          the customer intake form (public/intake.html), open to anyone with the link
     /api/db/list|get|set|update|delete   the shared venue records (D1 database "oolio-tools", table docs)
     /api/report              "Report a bug / error": saved, emailed to the owner; /api/report/inbox|seen is the owner's bell
     /api/guides/list|get|img|create|upload|save|delete   help guides from the Guide Recorder extension (D1 tables guides,
                              guide_imgs); shared ones show on venue links (/api/public/intake/<token>/guide-img)
     /planner, /api/planner/list|get|save|delete   the POS Page Planner and its saved plans (D1 table planner_plans);
                              everyone signed in
     /knowledge, /api/kg/list|index|push|rebuild   the knowledge graph of the owner's Obsidian vault (D1 table kg_notes):
                              everyone signed in can read it;
                              only the PLANNER accounts upload vault notes. Venue notes are written here from Setup Tracker.
     /api/fc                  Firecrawl scrape / search with the team's key, capped per month
     /api/fetch?url=...       downloads a web page, PDF, menu feed or picture for the page (free; the browser can't)
   and the original relay endpoints, which the claude.ai version still uses:
     /ping  /place?q=  /page?url=  /search?q=

   Who can use it: everything except /login, /auth/*, /legal/* and /.well-known/* needs a signed-in session
   (cookie mh_session, 30 days; D1 table sessions). Codes go only to the owner, people added on /admin (D1 table users,
   unless blocked), ALLOWED_EMAILS, or emails in the allowed domains (set on /admin, else ALLOWED_DOMAINS). The relay endpoints also accept the old ?t=RELAY_TOKEN.
   wrangler.toml sets run_worker_first, so the page files themselves are behind the sign-in too.

   Deploying: Cloudflare deploys this automatically when it's pushed to the main branch on GitHub (Workers Builds,
   settings in wrangler.toml), so don't edit it in the dashboard.
   Set in Cloudflare (menurunner → Settings → Variables and Secrets):
     RESEND_KEY      secret  Resend API key (re_...), sends the sign-in codes
     AUTH_SECRET     secret  any long random text; scrambles stored codes and sessions
     ALLOWED_DOMAINS text (optional)  email domains that may sign in, comma-separated, default "oolio.com"
     ALLOWED_EMAILS  text (optional)  extra single addresses, comma-separated (the owner's is built in)
     MAIL_FROM       text (optional)  sender, default "Menu Hauler <login@menuhauler.com>" (verify the domain in Resend)
     GOOGLE_KEY      secret  Google Maps Platform key (Places API (New))
     RELAY_TOKEN     secret  password for the old relay endpoints
     PUSH_KEY        secret (optional, 24+ characters)  lets Claude's skills push a venue's preview pack to its customer link
                     (/api/push/*, Authorization: Bearer <key>). Without it pushing is simply off. Keep the same key in the
                     MENUHAULER_PUSH_KEY environment variable on the computer that runs the skills.
     FIRECRAWL_KEY   secret  Firecrawl API key (fc-...)
     ABR_GUID        secret  ABN Lookup GUID, shared by the team
     FIRECRAWL_MONTHLY_CAP  text (optional)  Firecrawl credits the site may use per month, default 500
     ANTHROPIC_API_KEY secret (optional)  Claude API key (sk-ant-...). Without it Claude is simply off on the website.
     ANTHROPIC_WORKSPACE_ID text (optional)  the Claude Console workspace to bill ("wrkspc_..."). Needed only when the key
                     isn't scoped to a workspace (the API then answers "must include the anthropic-workspace-id header").
     CLAUDE_OFF      text (optional)  "1" turns Claude off for everyone, whatever /admin says (an emergency stop)
     SERVER_URL      text (optional)  the Menu Hauler server's address through its Cloudflare Tunnel, e.g. https://server.menuhauler.com
                     (server/README.md: any Linux VM with Docker; Google Cloud for now)
     SERVER_KEY      secret (optional) the key that server's gateway expects (MH_KEY in server/.env). Both set = the menu
                     scraper (/api/server/scrape) and OCR second opinion (/api/server/ocr) are on, and the small local
                     model too if the server runs it (LOCAL_MODEL_ON = "1").
     LOCAL_MODEL_ON  text (optional)  "1" when the server runs the local model (the "local-model" profile in server/)
     LOCAL_MODEL     text (optional)  the local model's name on that server, default "qwen3:4b" (LOCAL_MODEL in server/.env)
     GEMINI_KEY      secret (optional) a Gemini API key (Google AI Studio or Google Cloud). Set = /admin offers Gemini for small jobs
                     and for the converter's check against the original photos. With only this key (no ANTHROPIC_API_KEY),
                     every AI request goes to Gemini.
     GEMINI_MODEL    text (optional)  which Gemini model, default "gemini-2.5-flash-lite"

   Claude on the website (/api/claude) is off until the owner turns it on at /admin, and then only for people the
   owner has ticked one by one. Every call is checked against per-minute, per-day and monthly limits, a site-wide
   monthly spending cap, and size limits; the model and its settings are chosen here, never by the page.
*/
// the Setup Tracker checklist (generated by scripts/build_apps.py from src/tools/setup-tracker.html), for the venue notes in the knowledge graph
import { KG_STEPS } from './kg-steps.js';
const FIELDS = [
  'id', 'displayName', 'formattedAddress', 'nationalPhoneNumber', 'websiteUri', 'googleMapsUri', 'location',
  'rating', 'userRatingCount', 'priceLevel', 'businessStatus', 'primaryTypeDisplayName', 'editorialSummary',
  'regularOpeningHours.weekdayDescriptions', 'reviews',
  'dineIn', 'takeout', 'delivery', 'curbsidePickup', 'reservable', 'servesBreakfast', 'servesBrunch', 'servesLunch',
  'servesDinner', 'servesCoffee', 'servesBeer', 'servesWine', 'servesCocktails', 'servesDessert',
  'servesVegetarianFood', 'outdoorSeating', 'liveMusic', 'goodForGroups', 'menuForChildren', 'allowsDogs',
].map(f => 'places.' + f).join(',');
// bump on every change, so /ping shows which version Cloudflare is running
const VERSION = '2026-12-18.8';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const HEAD = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const API_HEAD = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });
const api = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: API_HEAD });
const RELAY = new Set(['/ping', '/place', '/page', '/search']);

/* ---------- sign-in: a 6-digit code by email, then a 30-day session cookie ---------- */
const OWNER = 'ochudson05@gmail.com';
// the owner's two accounts: the only ones that sync the knowledge graph with the Obsidian vault
const PLANNER = [OWNER, 'oscar.hudson@oolio.com'];
// the POS Page Planner (/planner and /api/planner/*): everyone signed in (opened to all on 2026-11-20)
const canPlan = user => !!user;
// the knowledge graph (/knowledge, /api/kg/*): everyone signed in can read it (opened to all on 2026-11-20).
// Only the PLANNER accounts sync it with the Obsidian vault.
const canKnow = user => !!user;
const canSyncKg = user => !!user && PLANNER.includes(user.email);
const CODE_MIN = 10, SESSION_DAYS = 30, MAX_TRIES = 5, MAX_SENDS_PER_HOUR = 5;
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hmac(env, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET || 'menu-hauler'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
let TABLES = false;
async function tables(env) {
  if (TABLES) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS login_codes (email TEXT PRIMARY KEY, code_hash TEXT, expires INTEGER, tries INTEGER, sends INTEGER, window_start INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL)'),
    // people and what they may do (managed on /admin); tools is a JSON list of tool keys, NULL = every tool
    env.DB.prepare("CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'member', status TEXT NOT NULL DEFAULT 'active', tools TEXT, can_edit INTEGER NOT NULL DEFAULT 1, firecrawl INTEGER NOT NULL DEFAULT 1, note TEXT, added_by TEXT, added_at INTEGER, last_seen INTEGER, last_tool TEXT)"),
    // sign-ins, tools opened and admin changes, kept ACTIVITY_DAYS
    env.DB.prepare('CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, email TEXT NOT NULL, what TEXT NOT NULL, detail TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS activity_at ON activity (at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)'),
  ]);
  // columns added after the table was first made (fails harmlessly once the column exists)
  await env.DB.prepare('ALTER TABLE users ADD COLUMN name TEXT').run().catch(() => {});
  // Claude: off for everyone until the owner ticks them; claude_cap is their own monthly limit in US$ (NULL = the default)
  await env.DB.prepare('ALTER TABLE users ADD COLUMN claude INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await env.DB.prepare('ALTER TABLE users ADD COLUMN claude_cap REAL').run().catch(() => {});
  // the knowledge graph: off for everyone but the PLANNER accounts until the owner ticks them
  await env.DB.prepare('ALTER TABLE users ADD COLUMN knowledge INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  // one row per Claude call; cost is in millionths of a US$, written as the worst case before the call and corrected after
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS claude_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, email TEXT NOT NULL, tool TEXT, model TEXT, in_tokens INTEGER, out_tokens INTEGER, cost INTEGER NOT NULL, state TEXT NOT NULL, note TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS claude_calls_at ON claude_calls (at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS claude_calls_email ON claude_calls (email, at)'),
    // Claude's answers by a hash of exactly what was asked, so reading the same file again costs nothing (kept CLAUDE_CACHE_DAYS)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS claude_cache (key TEXT PRIMARY KEY, at INTEGER NOT NULL, model TEXT, text TEXT NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS claude_cache_at ON claude_cache (at)'),
  ]);
  TABLES = true;
}
const list = v => String(v || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);

/* ---------- people and permissions ---------- */
// role: owner (the built-in OWNER, can't be changed) > admin (uses /admin) > member. status: active | blocked.
const TOOLS = ['venues', 'converter', 'photos', 'venue', 'setup', 'training', 'hypercare', 'team', 'word', 'guides'];
const ACTIVITY_DAYS = 180;
// email domains that may sign in without being added one by one: set on /admin, else ALLOWED_DOMAINS, else oolio.com
async function domainsOf(env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'domains'").first();
  return list(r ? r.value : (env.ALLOWED_DOMAINS || 'oolio.com'));
}
const userOf = (email, r) => {
  const owner = email === OWNER;
  let tools = null; try { tools = r && r.tools ? JSON.parse(r.tools).filter(t => TOOLS.includes(t)) : null; } catch (e) { }
  return {
    email, name: (r && r.name) || nameOf(email), role: owner ? 'owner' : (r && r.role === 'admin' ? 'admin' : 'member'), status: owner ? 'active' : (r && r.status === 'blocked' ? 'blocked' : 'active'),
    tools: owner ? null : tools, canEdit: owner || !r || r.can_edit !== 0, firecrawl: owner || !r || r.firecrawl !== 0,
    // Claude is opt-in per person (the owner is always ticked, but still bound by the limits)
    claude: owner || !!(r && r.claude === 1), claudeCap: r && r.claude_cap != null ? +r.claude_cap : null,
    knowledge: PLANNER.includes(email) || !!(r && r.knowledge === 1),
  };
};
// may this email sign in? Added people (not blocked), the owner, ALLOWED_EMAILS, or an allowed domain
async function access(env, email) {
  if (email === OWNER) return { ok: true };
  const r = await env.DB.prepare('SELECT status FROM users WHERE email = ?1').bind(email).first();
  if (r) return r.status === 'blocked' ? { ok: false, blocked: true } : { ok: true };
  if (list(env.ALLOWED_EMAILS).includes(email) || (await domainsOf(env)).some(d => email.endsWith('@' + d))) return { ok: true };
  return { ok: false };
}
const log = (env, email, what, detail) => env.DB.prepare('INSERT INTO activity (at, email, what, detail) VALUES (?1, ?2, ?3, ?4)').bind(Date.now(), email, what, detail == null ? null : String(detail).slice(0, 500));
const cookieOf = (req, name) => { const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)')); return m ? m[1] : ''; };
async function sessionUser(req, env) {
  const t = cookieOf(req, 'mh_session');
  if (!/^[a-f0-9]{64}$/.test(t)) return null;
  await tables(env);
  const r = await env.DB.prepare('SELECT s.email, s.expires, u.email AS known, u.name, u.role, u.status, u.tools, u.can_edit, u.firecrawl, u.claude, u.claude_cap, u.knowledge, u.last_seen FROM sessions s LEFT JOIN users u ON u.email = s.email WHERE s.token_hash = ?1')
    .bind(await hmac(env, 's:' + t)).first();
  if (!r || r.expires < Date.now()) return null;
  const user = userOf(r.email, r.known ? r : null);
  if (user.status === 'blocked') return null;
  // people signed in before the users table existed get a row now; "last seen" is saved at most every 5 minutes
  const now = Date.now();
  if (!r.known) await env.DB.prepare("INSERT OR IGNORE INTO users (email, role, added_by, added_at, last_seen) VALUES (?1, ?2, 'signed in', ?3, ?3)").bind(r.email, user.role, now).run();
  else if (!r.last_seen || now - r.last_seen > 300e3) await env.DB.prepare('UPDATE users SET last_seen = ?2 WHERE email = ?1').bind(r.email, now).run();
  return user;
}
// a page may only send people back to a path on this site
const safeNext = n => (typeof n === 'string' && /^\/(?!\/)[^\s\\]*$/.test(n) ? n : '/');
async function authStart(req, env) {
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return api({ error: 'Enter a valid email address.' }, 400);
  await tables(env);
  const ok = await access(env, email);
  if (!ok.ok) return api({ error: ok.blocked ? 'This email’s access to Menu Hauler has been turned off. Ask the owner if you need it back.' : 'That email can’t sign in to Menu Hauler. Use your work email, or ask the owner to add it.' }, 403);
  if (!env.RESEND_KEY) return api({ error: 'Sign-in emails aren’t set up yet (RESEND_KEY is missing).' }, 503);
  const now = Date.now(), row = await env.DB.prepare('SELECT sends, window_start FROM login_codes WHERE email = ?1').bind(email).first();
  const fresh = !row || now - row.window_start > 3600e3, sends = fresh ? 0 : row.sends;
  if (sends >= MAX_SENDS_PER_HOUR) return api({ error: 'Too many codes asked for. Try again in an hour.' }, 429);
  const n = new Uint32Array(1); crypto.getRandomValues(n);
  const code = String(n[0] % 1000000).padStart(6, '0');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM || 'Menu Hauler <login@menuhauler.com>', to: [email],
      subject: 'Your Menu Hauler sign-in code: ' + code,
      text: 'Your Menu Hauler sign-in code is ' + code + '.\n\nIt works for ' + CODE_MIN + ' minutes. If you didn’t ask for it, ignore this email.\n\nMenu Hauler · https://menuhauler.com',
      html: '<p>Your Menu Hauler sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">' + code + '</p><p>It works for ' + CODE_MIN + ' minutes. If you didn’t ask for it, ignore this email.</p><p style="color:#777">Menu Hauler · <a href="https://menuhauler.com">menuhauler.com</a></p>',
    }),
  });
  if (!r.ok) { const j = await r.json().catch(() => ({})); return api({ error: 'The code couldn’t be emailed (' + (j.message || 'error ' + r.status) + ').' }, 502); }
  await env.DB.prepare('INSERT INTO login_codes (email, code_hash, expires, tries, sends, window_start) VALUES (?1, ?2, ?3, 0, ?4, ?5) ON CONFLICT(email) DO UPDATE SET code_hash = ?2, expires = ?3, tries = 0, sends = ?4, window_start = ?5')
    .bind(email, await hmac(env, 'c:' + email + ':' + code), now + CODE_MIN * 60e3, sends + 1, fresh ? now : row.window_start).run();
  return api({ ok: true });
}
async function authVerify(req, env, u) {
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').replace(/\D/g, '');
  await tables(env);
  const row = await env.DB.prepare('SELECT code_hash, expires, tries FROM login_codes WHERE email = ?1').bind(email).first();
  if (!row || !row.code_hash || row.expires < Date.now()) return api({ error: 'That code has expired. Ask for a new one.' }, 400);
  if (row.tries >= MAX_TRIES) return api({ error: 'Too many wrong codes. Ask for a new one.' }, 429);
  if (code.length !== 6 || (await hmac(env, 'c:' + email + ':' + code)) !== row.code_hash) {
    await env.DB.prepare('UPDATE login_codes SET tries = tries + 1 WHERE email = ?1').bind(email).run();
    return api({ error: 'That code isn’t right. Check the email and try again.' }, 400);
  }
  // access may have been turned off since the code was sent
  if (!(await access(env, email)).ok) return api({ error: 'This email’s access to Menu Hauler has been turned off. Ask the owner if you need it back.' }, 403);
  const t = hex(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('UPDATE login_codes SET code_hash = NULL WHERE email = ?1').bind(email),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?1').bind(now),
    env.DB.prepare('DELETE FROM activity WHERE at < ?1').bind(now - ACTIVITY_DAYS * 864e5),
    env.DB.prepare('INSERT INTO sessions (token_hash, email, expires, created) VALUES (?1, ?2, ?3, ?4)').bind(await hmac(env, 's:' + t), email, now + SESSION_DAYS * 864e5, now),
    env.DB.prepare("INSERT INTO users (email, role, added_by, added_at, last_seen) VALUES (?1, ?2, 'signed in', ?3, ?3) ON CONFLICT(email) DO UPDATE SET last_seen = ?3")
      .bind(email, email === OWNER ? 'owner' : 'member', now),
    log(env, email, 'sign-in'),
  ]);
  const h = new Headers(API_HEAD);
  h.append('Set-Cookie', 'mh_session=' + t + '; Path=/; Max-Age=' + SESSION_DAYS * 86400 + '; HttpOnly; Secure; SameSite=Lax');
  return new Response(JSON.stringify({ ok: true, next: safeNext(b.next) }), { headers: h });
}
async function authLogout(req, env, u) {
  const t = cookieOf(req, 'mh_session');
  if (/^[a-f0-9]{64}$/.test(t)) { await tables(env); await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await hmac(env, 's:' + t)).run(); }
  return new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': 'mh_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax', 'Cache-Control': 'no-store' } });
}
// pages anyone can open: the sign-in itself, the policies and security.txt
const PUBLIC = path => path === '/login' || path === '/login.html' || path === '/intake' || path === '/intake.html' || path.startsWith('/intake/') || path.startsWith('/preview/') || path.startsWith('/kit/') || path.startsWith('/legal') || path.startsWith('/.well-known/') || path === '/favicon.ico' || path === '/robots.txt';
const nameOf = email => email.split('@')[0].split(/[._-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

/* ---------- shared records (D1) ---------- */
// collection paths alternate collection/document: "orgs", "orgs/<id>/menus"
const COLL = /^[A-Za-z0-9_\-.~:@+]{1,200}(\/[A-Za-z0-9_\-.~:@+]{1,200}\/[A-Za-z0-9_\-.~:@+]{1,200})*$/;
const ID = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(a, b) { const o = Object.assign({}, a); for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o; }
async function db(path, req, env, user, q) {
  const DB = env.DB;
  if (path === 'list') {
    const coll = q.get('coll') || '', since = +q.get('since') || 0, order = q.get('order') || '', dir = q.get('dir') === 'desc' ? 'DESC' : 'ASC', limit = Math.min(1000, +q.get('limit') || 1000);
    if (!COLL.test(coll)) return api({ error: 'Bad collection.' }, 400);
    const field = /^[A-Za-z0-9_]{1,40}$/.test(order) ? order : '';
    const sql = 'SELECT id, data, updated_at FROM docs WHERE coll = ?1' + (since ? ' AND updated_at > ?2' : '') +
      (field ? " ORDER BY json_extract(data, '$." + field + "') " + dir : ' ORDER BY id') + ' LIMIT ' + limit;
    const rows = (await (since ? DB.prepare(sql).bind(coll, since) : DB.prepare(sql).bind(coll)).all()).results || [];
    // the ids that exist now, so a page that polls with "since" can tell what was deleted
    const ids = since ? ((await DB.prepare('SELECT id FROM docs WHERE coll = ?1').bind(coll).all()).results || []).map(r => r.id) : null;
    const now = ((await DB.prepare('SELECT MAX(updated_at) AS m FROM docs WHERE coll = ?1').bind(coll).first()) || {}).m || since;
    return api({ docs: rows.map(r => ({ id: r.id, data: JSON.parse(r.data), at: r.updated_at })), ids, now });
  }
  if (path === 'get') {
    const coll = q.get('coll') || '', id = q.get('id') || '';
    if (!COLL.test(coll) || !ID.test(id)) return api({ error: 'Bad path.' }, 400);
    const r = await DB.prepare('SELECT data FROM docs WHERE coll = ?1 AND id = ?2').bind(coll, id).first();
    return api({ data: r ? JSON.parse(r.data) : null });
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (!user.canEdit) return api({ error: 'Your access is view-only, so you can’t change venues. Ask an admin if you need to.', code: 'not_granted_edit' }, 403);
  const b = await req.json().catch(() => null);
  if (!b || !COLL.test(b.coll || '') || !ID.test(b.id || '')) return api({ error: 'Bad path.' }, 400);
  if (path === 'delete') { await DB.prepare('DELETE FROM docs WHERE coll = ?1 AND id = ?2').bind(b.coll, b.id).run(); await kgAfterSave(env, b.coll); return api({ ok: true }); }
  if (!isObj(b.data)) return api({ error: 'The record must be an object.' }, 400);
  let data = b.data;
  if (path === 'update') {
    const r = await DB.prepare('SELECT data FROM docs WHERE coll = ?1 AND id = ?2').bind(b.coll, b.id).first();
    if (!r) return api({ error: 'That record doesn’t exist.', code: 'invalid_argument' }, 400);
    data = merge(JSON.parse(r.data), b.data);
  } else if (path !== 'set') return api({ error: 'Unknown action.' }, 404);
  const json = JSON.stringify(data);
  if (json.length > 900000) return api({ error: 'The record is too big.', code: 'invalid_argument' }, 400);
  await DB.prepare('INSERT INTO docs (coll, id, data, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(coll, id) DO UPDATE SET data = ?3, updated_at = ?4, updated_by = ?5')
    .bind(b.coll, b.id, json, Date.now(), user.email).run();
  await kgAfterSave(env, b.coll);
  return api({ ok: true });
}

/* ---------- your own account (the settings panel, for everyone) ---------- */
async function account(path, req, env, user) {
  const DB = env.DB, now = Date.now();
  if (path === '' && req.method === 'GET') {
    const r = (await DB.prepare('SELECT added_at, added_by, last_seen FROM users WHERE email = ?1').bind(user.email).first()) || {};
    const live = ((await DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE email = ?1 AND expires > ?2').bind(user.email, now).first()) || {}).n || 0;
    const ins = (await DB.prepare("SELECT at FROM activity WHERE email = ?1 AND what = 'sign-in' ORDER BY at DESC LIMIT 2").bind(user.email).all()).results || [];
    const count = ((await DB.prepare("SELECT COUNT(*) AS n FROM activity WHERE email = ?1 AND what = 'sign-in'").bind(user.email).first()) || {}).n || 0;
    return api(Object.assign({}, user, { admin: isAdmin(user), version: VERSION, addedAt: r.added_at || null, addedBy: r.added_by || '', lastSeen: r.last_seen || null,
      devices: live, signIns: count, lastSignIn: ins[0] ? ins[0].at : null, previousSignIn: ins[1] ? ins[1].at : null, sessionDays: SESSION_DAYS }));
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (path === '') {
    const b = await req.json().catch(() => ({}));
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    await DB.prepare("INSERT INTO users (email, role, name, added_by, added_at) VALUES (?1, ?2, ?3, 'signed in', ?4) ON CONFLICT(email) DO UPDATE SET name = ?3")
      .bind(user.email, user.role, name || null, now).run();
    return api({ ok: true, name: name || nameOf(user.email) });
  }
  if (path === '/signout-all') {
    await DB.batch([DB.prepare('DELETE FROM sessions WHERE email = ?1').bind(user.email), log(env, user.email, 'sign-out', 'every device')]);
    return api({ ok: true });
  }
  return api({ error: 'Unknown address.' }, 404);
}

/* ---------- the admin page's API (/admin): owner and admins only ---------- */
const isAdmin = user => user.role === 'owner' || user.role === 'admin';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function admin(path, req, env, user, q) {
  const DB = env.DB, now = Date.now();
  if (path === 'overview') {
    const rows = (await DB.prepare(
      "SELECT u.*, (SELECT COUNT(*) FROM sessions s WHERE s.email = u.email AND s.expires > ?1) AS live, " +
      "(SELECT COUNT(*) FROM activity a WHERE a.email = u.email AND a.what = 'sign-in') AS sign_ins FROM users u ORDER BY COALESCE(u.last_seen, 0) DESC").bind(now).all()).results || [];
    if (!rows.some(r => r.email === OWNER)) rows.unshift({ email: OWNER, live: 0, sign_ins: 0 });
    const users = rows.map(r => Object.assign(userOf(r.email, r.role ? r : null), {
      note: r.note || '', addedBy: r.added_by || '', addedAt: r.added_at || null, lastSeen: r.last_seen || null, lastTool: r.last_tool || '', live: r.live || 0, signIns: r.sign_ins || 0,
    }));
    const set = await DB.prepare("SELECT value FROM settings WHERE key = 'domains'").first();
    const month = new Date().toISOString().slice(0, 7);
    const fc = ((await DB.prepare("SELECT amount FROM usage WHERE month = ?1 AND kind = 'firecrawl'").bind(month).first().catch(() => null)) || {}).amount || 0;
    // Claude: settings, whether the key is there, and this month's spend per person
    const cs = await claudeSettings(env), spend = {};
    ((await DB.prepare("SELECT email, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost FROM claude_calls WHERE at >= ?1 GROUP BY email").bind(monthStart()).all()).results || [])
      .forEach(r => { spend[r.email] = { calls: r.calls, usd: r.cost / 1e6 }; });
    const cached = ((await DB.prepare("SELECT COUNT(*) AS n FROM claude_calls WHERE at >= ?1 AND state = 'cached'").bind(monthStart()).first()) || {}).n || 0;
    const claudeInfo = { settings: cs, hard: CLAUDE_HARD, models: Object.entries(CLAUDE_PRICES).map(([id, p]) => ({ id, inUsd: p[0], outUsd: p[1] })), efforts: CLAUDE_EFFORTS,
      keySet: !!env.ANTHROPIC_API_KEY, geminiKey: !!env.GEMINI_KEY, stopped: env.CLAUDE_OFF === '1', spend, monthUsd: Object.values(spend).reduce((a, x) => a + x.usd, 0),
      localOn: localOn(env), gemini: env.GEMINI_KEY ? geminiModel(env) : null, cachedThisMonth: cached };
    return api({ me: user, owner: OWNER, users, tools: TOOLS, domains: await domainsOf(env), domainsFrom: set ? 'admin' : (env.ALLOWED_DOMAINS ? 'cloudflare' : 'default'),
      extraEmails: list(env.ALLOWED_EMAILS), activityDays: ACTIVITY_DAYS, firecrawl: { used: fc, cap: +env.FIRECRAWL_MONTHLY_CAP || 500 }, claude: claudeInfo });
  }
  // this month's AI spend per tool, and Firecrawl credits used (the Team tab's metrics)
  if (path === 'spend') {
    const month = new Date().toISOString().slice(0, 7);
    const tools = ((await DB.prepare("SELECT tool, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost, SUM(CASE WHEN state = 'cached' THEN 1 ELSE 0 END) AS cached FROM claude_calls WHERE at >= ?1 GROUP BY tool ORDER BY cost DESC").bind(monthStart()).all().catch(() => ({ results: [] }))).results || []);
    const fc = ((await DB.prepare("SELECT amount FROM usage WHERE month = ?1 AND kind = 'firecrawl'").bind(month).first().catch(() => null)) || {}).amount || 0;
    return api({ month, tools: tools.map(t => ({ tool: t.tool || '', calls: t.calls, usd: t.cost / 1e6 })), claudeUsd: tools.reduce((a, t) => a + t.cost / 1e6, 0),
      calls: tools.reduce((a, t) => a + t.calls, 0), cached: tools.reduce((a, t) => a + (t.cached || 0), 0), firecrawl: { used: fc, cap: +env.FIRECRAWL_MONTHLY_CAP || 500 } });
  }
  if (path === 'claude-calls') {
    const items = (await DB.prepare('SELECT at, email, tool, model, in_tokens, out_tokens, cost, state, note FROM claude_calls ORDER BY at DESC LIMIT 100').all()).results || [];
    return api({ items: items.map(i => Object.assign(i, { usd: i.cost / 1e6 })) });
  }
  if (path === 'activity') {
    const email = (q.get('email') || '').toLowerCase(), limit = Math.min(500, +q.get('limit') || 150);
    const st = email ? DB.prepare('SELECT at, email, what, detail FROM activity WHERE email = ?1 ORDER BY at DESC LIMIT ' + limit).bind(email)
      : DB.prepare('SELECT at, email, what, detail FROM activity ORDER BY at DESC LIMIT ' + limit);
    return api({ items: (await st.all()).results || [] });
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  const b = await req.json().catch(() => ({}));
  if (path === 'settings') {
    if (user.role !== 'owner') return api({ error: 'Only the owner can change which email domains may sign in.' }, 403);
    const domains = list(b.domains).filter(d => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
    await DB.batch([DB.prepare("INSERT INTO settings (key, value) VALUES ('domains', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(domains.join(',')),
      log(env, user.email, 'admin', 'Allowed domains set to: ' + (domains.join(', ') || 'none (only people added by hand)'))]);
    return api({ ok: true, domains });
  }
  // Claude settings and who may use Claude: the owner only
  if (path === 'claude-settings') {
    if (user.role !== 'owner') return api({ error: 'Only the owner can change the Claude settings.' }, 403);
    const cur = await claudeSettings(env), has = k => b[k] !== undefined;
    const next = {
      enabled: has('enabled') ? b.enabled === true : cur.enabled, model: has('model') && CLAUDE_PRICES[b.model] ? b.model : cur.model,
      lightModel: has('lightModel') && (CLAUDE_PRICES[b.lightModel] || b.lightModel === LOCAL_MODEL || b.lightModel === GEMINI) ? b.lightModel : cur.lightModel,
      checkModel: has('checkModel') && (CLAUDE_PRICES[b.checkModel] || b.checkModel === GEMINI) ? b.checkModel : cur.checkModel,
      photoReader: has('photoReader') && PHOTO_READERS.includes(b.photoReader) ? b.photoReader : cur.photoReader,
      effort: has('effort') && CLAUDE_EFFORTS.includes(b.effort) ? b.effort : cur.effort,
      siteMonthUsd: has('siteMonthUsd') ? b.siteMonthUsd : cur.siteMonthUsd, userMonthUsd: has('userMonthUsd') ? b.userMonthUsd : cur.userMonthUsd,
      userDayCalls: has('userDayCalls') ? b.userDayCalls : cur.userDayCalls, userMinuteCalls: has('userMinuteCalls') ? b.userMinuteCalls : cur.userMinuteCalls,
    };
    await DB.prepare("INSERT INTO settings (key, value) VALUES ('claude', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(JSON.stringify(next)).run();
    const s = await claudeSettings(env);   // read back, clamped to the ceilings
    await log(env, user.email, 'admin', 'Claude ' + (s.enabled ? 'on' : 'off') + ': ' + s.model + ' (small jobs: ' + s.lightModel + ', checks: ' + s.checkModel + ', photos read by ' + (s.photoReader === 'ai' ? 'AI' : 'OCR') + '), effort ' + s.effort + ', site US$' + s.siteMonthUsd + '/month, US$' + s.userMonthUsd +
      '/person/month, ' + s.userDayCalls + ' calls/person/day, ' + s.userMinuteCalls + '/minute').run();
    return api({ ok: true, settings: s });
  }
  const email = String(b.email || '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) return api({ error: 'Enter a valid email address.' }, 400);
  // who may read the knowledge graph (the owner's Obsidian vault): the owner only
  if (path === 'knowledge-user') {
    if (user.role !== 'owner') return api({ error: 'Only the owner can choose who sees the knowledge graph.' }, 403);
    if (PLANNER.includes(email)) return api({ error: 'This account always has the knowledge graph.' }, 400);
    const on = b.knowledge === true ? 1 : 0;
    const r = await DB.prepare('UPDATE users SET knowledge = ?2 WHERE email = ?1').bind(email, on).run();
    if (!r.meta || !r.meta.changes) return api({ error: 'Add the person first, then give them the knowledge graph.' }, 404);
    await log(env, user.email, 'admin', (on ? 'Knowledge graph on for ' : 'Knowledge graph off for ') + email).run();
    return api({ ok: true });
  }
  if (path === 'claude-user') {
    if (user.role !== 'owner') return api({ error: 'Only the owner can choose who uses Claude.' }, 403);
    if (email === OWNER) return api({ error: 'The owner always has Claude; change the limits instead.' }, 400);
    const on = b.claude === true ? 1 : 0, cap = b.cap === null || b.cap === '' || b.cap === undefined ? null : num0(b.cap, null, 0, CLAUDE_HARD.userMonthUsd);
    const r = await DB.prepare('UPDATE users SET claude = ?2, claude_cap = ?3 WHERE email = ?1').bind(email, on, cap).run();
    if (!r.meta || !r.meta.changes) return api({ error: 'Add the person first, then switch Claude on for them.' }, 404);
    await log(env, user.email, 'admin', (on ? 'Claude on for ' : 'Claude off for ') + email + (on ? ' (limit ' + (cap == null ? 'default' : 'US$' + cap) + '/month)' : '')).run();
    return api({ ok: true });
  }
  if (email === OWNER) return api({ error: 'The owner’s access can’t be changed.' }, 403);
  if (email === user.email) return api({ error: 'You can’t change your own access. Ask the owner.' }, 403);
  const cur = await DB.prepare('SELECT * FROM users WHERE email = ?1').bind(email).first();
  // admins manage members; only the owner manages admins or makes someone an admin
  if (user.role !== 'owner' && ((cur && cur.role === 'admin') || b.role === 'admin')) return api({ error: 'Only the owner can add, change or remove admins.' }, 403);
  if (path === 'user') {
    // anything left out keeps its current value
    const has = k => b[k] !== undefined, c = cur || {};
    const role = (has('role') ? b.role : c.role) === 'admin' ? 'admin' : 'member', status = (has('status') ? b.status : c.status) === 'blocked' ? 'blocked' : 'active';
    const tools = has('tools') ? (Array.isArray(b.tools) ? JSON.stringify(TOOLS.filter(t => b.tools.includes(t))) : null) : (c.tools || null);
    const canEdit = has('canEdit') ? (b.canEdit === false ? 0 : 1) : (c.can_edit === 0 ? 0 : 1), fc = has('firecrawl') ? (b.firecrawl === false ? 0 : 1) : (c.firecrawl === 0 ? 0 : 1);
    const note = (has('note') ? String(b.note || '') : (c.note || '')).slice(0, 300);
    const what = !cur ? 'Added ' + email : (status === 'blocked' ? 'Blocked ' : 'Updated ') + email;
    const detail = what + ' (' + [role, status, tools ? 'tools: ' + (JSON.parse(tools).join(', ') || 'none') : 'all tools', canEdit ? 'can edit venues' : 'view only', fc ? 'Firecrawl on' : 'Firecrawl off'].join(', ') + ')';
    const st = [DB.prepare("INSERT INTO users (email, role, status, tools, can_edit, firecrawl, note, added_by, added_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) " +
      'ON CONFLICT(email) DO UPDATE SET role = ?2, status = ?3, tools = ?4, can_edit = ?5, firecrawl = ?6, note = ?7').bind(email, role, status, tools, canEdit, fc, note, user.email, now),
      log(env, user.email, 'admin', detail)];
    if (status === 'blocked') st.push(DB.prepare('DELETE FROM sessions WHERE email = ?1').bind(email));
    await DB.batch(st);
    return api({ ok: true });
  }
  if (path === 'signout') {
    await DB.batch([DB.prepare('DELETE FROM sessions WHERE email = ?1').bind(email), log(env, user.email, 'admin', 'Signed out ' + email + ' on every device')]);
    return api({ ok: true });
  }
  if (path === 'remove') {
    await DB.batch([DB.prepare('DELETE FROM users WHERE email = ?1').bind(email), DB.prepare('DELETE FROM sessions WHERE email = ?1').bind(email), log(env, user.email, 'admin', 'Removed ' + email)]);
    return api({ ok: true });
  }
  return api({ error: 'Unknown address.' }, 404);
}
// the launcher reports which tool is opened; one entry per person and tool every 30 minutes at most
async function seen(req, env, user) {
  const b = await req.json().catch(() => ({})), tool = TOOLS.includes(b.tool) ? b.tool : '';
  if (!tool) return api({ ok: true });
  const now = Date.now(), last = await env.DB.prepare("SELECT at FROM activity WHERE email = ?1 AND what = 'open' AND detail = ?2 ORDER BY at DESC LIMIT 1").bind(user.email, tool).first();
  const st = [env.DB.prepare('UPDATE users SET last_tool = ?2, last_seen = ?3 WHERE email = ?1').bind(user.email, tool, now)];
  if (!last || now - last.at > 1800e3) st.push(log(env, user.email, 'open', tool));
  await env.DB.batch(st);
  return api({ ok: true });
}

/* ---------- Firecrawl with the team key, capped per month ---------- */
async function firecrawl(req, env) {
  if (!env.FIRECRAWL_KEY) return api({ error: 'Firecrawl isn’t set up on the website yet.', code: 'server_not_connected' }, 503);
  const b = await req.json().catch(() => ({})), input = b.input || {}, tool = b.tool;
  if (input.alexandria) return api({ error: 'This Firecrawl data source isn’t available on the website.', code: 'tool_error' }, 400);
  const month = new Date().toISOString().slice(0, 7), cap = +env.FIRECRAWL_MONTHLY_CAP || 500;
  const used = ((await env.DB.prepare("SELECT amount FROM usage WHERE month = ?1 AND kind = 'firecrawl'").bind(month).first()) || {}).amount || 0;
  if (used >= cap) return api({ error: 'The website’s Firecrawl allowance for this month (' + cap + ' credits) is used up.', code: 'rate_limited' }, 429);
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  let url, body;
  if (tool === 'firecrawl_scrape') { url = 'https://api.firecrawl.dev/v2/scrape'; body = pick(input, ['url', 'formats', 'onlyMainContent', 'waitFor', 'maxAge', 'parsers', 'location', 'mobile']); }
  else if (tool === 'firecrawl_search') { url = 'https://api.firecrawl.dev/v2/search'; body = pick(input, ['query', 'limit', 'sources', 'location', 'tbs', 'categories']); }
  else return api({ error: 'Unknown Firecrawl tool.' }, 400);
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + env.FIRECRAWL_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  const cost = +(j.creditsUsed || (j.data && j.data.metadata && j.data.metadata.creditsUsed) || (tool === 'firecrawl_search' ? 2 : 1));
  if (r.ok) await env.DB.prepare("INSERT INTO usage (month, kind, amount) VALUES (?1, 'firecrawl', ?2) ON CONFLICT(month, kind) DO UPDATE SET amount = amount + ?2").bind(month, cost).run();
  if (!r.ok) return api({ error: 'Firecrawl: ' + (j.error || ('error ' + r.status)), code: r.status === 429 ? 'rate_limited' : 'tool_error' }, 502);
  return api({ payload: j, used: used + cost, cap });
}

/* ---------- Claude with the team's Anthropic key: off until the owner turns it on ----------
   The page sends a prompt and up to a few pictures; everything else (model, effort, output length) is decided here.
   Before each call the worst-case cost is written down, so the limits hold even when several calls run at once.
   Three models, all chosen on /admin: "model" reads menus, pictures and documents; "lightModel" does the small jobs a
   page marks task: "light" (review summaries, staff lists, the converter's list check); "checkModel" does task: "check",
   the converter's comparison of what OCR read against the original photos (it only flags differences).
   "photoReader" says who reads menu photos in the converter: "ocr" (the server's OCR, then checkModel can check it)
   or "ai" (the reading model). Either key is enough: with only GEMINI_KEY, every request goes to Gemini. lightModel can be "local", the small
   model on the Menu Hauler server, which costs nothing and hands over to Haiku when it can't answer, or "gemini"
   (GEMINI_KEY), Google's model, which is priced and limited exactly like Claude and also hands over to Haiku if it fails.
   Answers are saved by a hash of exactly what was asked (claude_cache), so the same file read twice is paid for once.
   A page may send fixed reference text as "context": it goes first, marked for Anthropic's prompt cache. */
const CLAUDE_PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] }; // US$ per million tokens: in, out
const CLAUDE_PRICE_MAX = [10, 50];            // for any model not listed (a fallback model), assume the dearest
const LOCAL_MODEL = 'local', LOCAL_FALLBACK = 'claude-haiku-5-5';
// Gemini (paid tier, so Google doesn't train on what's sent): US$ per million tokens, in and out (thinking counts as out)
const GEMINI = 'gemini', GEMINI_DEFAULT = 'gemini-2.5-flash-lite';
const GEMINI_PRICES = { 'gemini-2.5-flash-lite': [0.10, 0.40], 'gemini-3.1-flash-lite': [0.25, 1.50], 'gemini-3.5-flash-lite': [0.30, 2.50] };
const geminiModel = env => String(env.GEMINI_MODEL || GEMINI_DEFAULT).trim();
const localOn = env => serverOn(env) && env.LOCAL_MODEL_ON === '1';
const CLAUDE_CACHE_DAYS = 30;
const SHELF_MODEL = 'claude-sonnet-5-5'; // reads fridge / shelf photos (owner's choice, 2026-11-17)
const PHOTO_READERS = ['ocr', 'ai'];
const CLAUDE_DEFAULTS = { enabled: false, model: 'claude-opus-5-5', lightModel: 'claude-haiku-5-5', checkModel: 'claude-sonnet-5-5', photoReader: 'ocr', effort: 'medium', siteMonthUsd: 10, userMonthUsd: 2, userDayCalls: 25, userMinuteCalls: 4 };
// ceilings the admin page can't go past
const CLAUDE_HARD = { maxTokens: 16000, maxPromptChars: 200000, maxImages: 4, maxImageBytes: 5e6, siteMonthUsd: 200, userMonthUsd: 50, userDayCalls: 200, userMinuteCalls: 10 };
const CLAUDE_EFFORTS = ['low', 'medium', 'high'];
const CLAUDE_IMG = /^image\/(jpeg|png|webp|gif)$/;
const num0 = (v, d, lo, hi) => { const n = +v; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
async function claudeSettings(env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'claude'").first();
  let s = {}; try { s = r ? JSON.parse(r.value) || {} : {}; } catch (e) { }
  const d = CLAUDE_DEFAULTS, h = CLAUDE_HARD;
  return {
    enabled: s.enabled === true, model: CLAUDE_PRICES[s.model] ? s.model : d.model, effort: CLAUDE_EFFORTS.includes(s.effort) ? s.effort : d.effort,
    lightModel: CLAUDE_PRICES[s.lightModel] || (s.lightModel === LOCAL_MODEL && localOn(env)) || (s.lightModel === GEMINI && env.GEMINI_KEY) ? s.lightModel : d.lightModel,
    checkModel: CLAUDE_PRICES[s.checkModel] || (s.checkModel === GEMINI && env.GEMINI_KEY) ? s.checkModel : d.checkModel,
    photoReader: PHOTO_READERS.includes(s.photoReader) ? s.photoReader : d.photoReader,
    siteMonthUsd: num0(s.siteMonthUsd, d.siteMonthUsd, 0, h.siteMonthUsd), userMonthUsd: num0(s.userMonthUsd, d.userMonthUsd, 0, h.userMonthUsd),
    userDayCalls: Math.round(num0(s.userDayCalls, d.userDayCalls, 0, h.userDayCalls)), userMinuteCalls: Math.round(num0(s.userMinuteCalls, d.userMinuteCalls, 1, h.userMinuteCalls)),
  };
}
// can this person use Claude right now? (limits are checked per call)
function claudeState(env, s, user) {
  if (!env.ANTHROPIC_API_KEY && !env.GEMINI_KEY) return { ok: false, why: 'AI isn’t set up on the website (no API key).' };
  if (env.CLAUDE_OFF === '1') return { ok: false, why: 'Claude has been switched off for the website in Cloudflare.' };
  if (!s.enabled) return { ok: false, why: 'Claude is turned off for the website. The owner can turn it on at /admin.' };
  if (!user.claude) return { ok: false, why: 'Claude isn’t switched on for your account. Ask the owner if you need it.' };
  return { ok: true };
}
const monthStart = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
const priceOf = m => CLAUDE_PRICES[m] || GEMINI_PRICES[m] || CLAUDE_PRICE_MAX;
// US$ in millionths for some tokens; Haiku 5.5 costs more past 100K input tokens.
// Prompt-cache writes cost 1.25× the input price and cache reads 0.1×.
function costOf(model, inTok, outTok, cacheWrite = 0, cacheRead = 0) {
  if (model === LOCAL_MODEL) return 0;
  let [pi, po] = priceOf(model);
  if (model === 'claude-haiku-5-5' && inTok + cacheWrite + cacheRead > 100000) { pi = 0.5; po = 2.5; }
  return Math.ceil(inTok * pi + cacheWrite * pi * 1.25 + cacheRead * pi * 0.1 + outTok * po);
}
// one hash for everything that decides the answer; each piece is hashed on its own so big pictures aren't copied together
async function askKey(parts) {
  const hs = [];
  for (const p of parts) hs.push(hex(await crypto.subtle.digest('SHA-256', enc.encode(p))));
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(hs.join('|'))));
}
// the small model on the Menu Hauler server (Ollama behind the gateway); text only. Returns the answer's text, or null.
async function askLocal(env, context, prompt) {
  try {
    const r = await fetch(env.SERVER_URL.replace(/\/+$/, '') + '/ai/api/chat', {
      method: 'POST', signal: AbortSignal.timeout(120e3), headers: { 'Content-Type': 'application/json', 'X-MH-Key': env.SERVER_KEY },
      body: JSON.stringify({ model: env.LOCAL_MODEL || 'qwen3:4b', stream: false, think: false, format: 'json', options: { temperature: 0, num_ctx: 16384 },
        messages: [...(context ? [{ role: 'system', content: context }] : []), { role: 'user', content: prompt }] }),
    });
    if (!r.ok) return null;
    const j = await r.json(), t = j && j.message && j.message.content;
    return typeof t === 'string' && t.trim() ? t : null;
  } catch (e) { return null; }
}
// Gemini (Google's Generative Language API) for small jobs; pictures allowed. Small jobs ask for JSON, as with the local model.
// Returns { text, inT, outT, cached, cut } on an answer, { refused } when Google blocks it, or { error } when it fails.
async function askGemini(env, model, context, prompt, imgs) {
  const parts = imgs.map(i => ({ inline_data: { mime_type: i.type, data: i.data } }));
  parts.push({ text: prompt });
  const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, maxOutputTokens: CLAUDE_HARD.maxTokens, responseMimeType: 'application/json' } };
  if (context) body.systemInstruction = { parts: [{ text: context }] };
  let r, j;
  try {
    r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST', signal: AbortSignal.timeout(120e3), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, body: JSON.stringify(body) });
    j = await r.json().catch(() => ({}));
  } catch (e) { return { error: 'network: ' + (e && e.message) }; }
  if (!r.ok) return { error: r.status + ' ' + ((j.error && j.error.message) || '').slice(0, 150) };
  const u = j.usageMetadata || {}, cached = u.cachedContentTokenCount || 0;
  const inT = Math.max(0, (u.promptTokenCount || 0) - cached), outT = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  const c = (j.candidates || [])[0], why = (j.promptFeedback && j.promptFeedback.blockReason) || (c && /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(c.finishReason || '') && c.finishReason);
  if (why) return { refused: 'Gemini: ' + why, inT, outT, cached };
  const text = c && c.content ? (c.content.parts || []).filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('') : '';
  if (!text.trim()) return { error: 'empty answer (' + ((c && c.finishReason) || 'no candidates') + ')' };
  return { text, inT, outT, cached, cut: c.finishReason === 'MAX_TOKENS' };
}
const usd = micro => Math.round(micro / 1e4) / 100;
async function claude(req, env, user) {
  const s = await claudeSettings(env), st = claudeState(env, s, user);
  if (!st.ok) return api({ error: st.why, code: 'sampling_disabled' }, 403);
  if (+(req.headers.get('Content-Length') || 0) > 30e6) return api({ error: 'That’s too much to send to Claude at once.', code: 'image_rejected' }, 413);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.prompt !== 'string' || !b.prompt.trim()) return api({ error: 'Nothing to send to Claude.', code: 'invalid_argument' }, 400);
  const context = typeof b.context === 'string' ? b.context : '';
  if (b.prompt.length + context.length > CLAUDE_HARD.maxPromptChars) return api({ error: 'The text is too long for Claude here (' + CLAUDE_HARD.maxPromptChars + ' characters at most). Split the menu into parts.', code: 'invalid_argument' }, 413);
  const imgs = Array.isArray(b.images) ? b.images : [];
  if (imgs.length > CLAUDE_HARD.maxImages) return api({ error: 'Claude takes at most ' + CLAUDE_HARD.maxImages + ' pictures at a time here.', code: 'image_rejected' }, 413);
  for (const i of imgs) {
    if (!i || !CLAUDE_IMG.test(i.type) || typeof i.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(i.data)) return api({ error: 'Claude takes JPG, PNG, WebP or GIF pictures.', code: 'image_rejected' }, 400);
    if (i.data.length * 0.75 > CLAUDE_HARD.maxImageBytes) return api({ error: 'A picture is too big for Claude (5 MB at most).', code: 'image_rejected' }, 413);
  }
  const tool = TOOLS.includes(b.tool) ? b.tool : '', now = Date.now(), DB = env.DB;
  // small jobs go to the light model, at low effort; checks to the check model, at medium effort; the local model can't see pictures
  // task "shelf": the converter's fridge / shelf photos (products on shelves, prices on tags), always Sonnet at medium effort
  const light = b.task === 'light', check = b.task === 'check', shelf = b.task === 'shelf', anth = !!env.ANTHROPIC_API_KEY;
  // with only a Gemini key, Gemini answers whatever Claude model was chosen
  const viaKey = m => anth || !CLAUDE_PRICES[m] ? m : geminiModel(env);
  let model = light ? s.lightModel : check ? s.checkModel : shelf ? SHELF_MODEL : s.model;
  const effort = light ? 'low' : check || shelf ? 'medium' : s.effort;
  if (model === LOCAL_MODEL && (imgs.length || !localOn(env))) model = LOCAL_FALLBACK;
  if (model === GEMINI) model = env.GEMINI_KEY ? geminiModel(env) : LOCAL_FALLBACK;
  model = viaKey(model);

  // the same question asked before (by anyone, within CLAUDE_CACHE_DAYS) is answered from the saved reading, free
  const key = await askKey([light ? 'light:' + model : check ? 'check:' + model : shelf ? 'shelf:' + model : model, effort, context, b.prompt, ...imgs.map(i => i.type + ':' + i.data)]);
  if (b.fresh !== true) {
    const hit = await DB.prepare('SELECT text, model FROM claude_cache WHERE key = ?1 AND at > ?2').bind(key, now - CLAUDE_CACHE_DAYS * 864e5).first();
    if (hit) {
      await DB.prepare("INSERT INTO claude_calls (at, email, tool, model, in_tokens, out_tokens, cost, state, note) VALUES (?1, ?2, ?3, ?4, 0, 0, 0, 'cached', 'answered from a saved reading')")
        .bind(now, user.email, tool, hit.model).run();
      return api({ text: hit.text, model: hit.model, truncated: false, costUsd: 0, cached: true });
    }
  }
  const remember = (text, m) => text.length < 900000
    ? DB.prepare('INSERT INTO claude_cache (key, at, model, text) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key) DO UPDATE SET at = ?2, model = ?3, text = ?4').bind(key, Date.now(), m, text).run()
    : null;

  // the local model first, when it's chosen for small jobs; if it can't answer, Haiku does (and is charged as usual)
  if (model === LOCAL_MODEL) {
    const text = await askLocal(env, context, b.prompt);
    if (text) {
      await DB.prepare("INSERT INTO claude_calls (at, email, tool, model, in_tokens, out_tokens, cost, state, note) VALUES (?1, ?2, ?3, ?4, 0, 0, 0, 'ok', 'Menu Hauler server')")
        .bind(now, user.email, tool, LOCAL_MODEL).run();
      await remember(text, LOCAL_MODEL);
      return api({ text, model: LOCAL_MODEL, truncated: false, costUsd: 0 });
    }
    model = viaKey(LOCAL_FALLBACK);
  }
  const gemini = model.startsWith('gemini');

  // the worst this call could cost: about 1 token per 3 characters, ~1,600 per picture, and the longest allowed answer
  // (for Gemini, the dearer of it and Haiku, which answers instead if Gemini fails and there is a Claude key)
  const tokIn = Math.ceil((b.prompt.length + context.length * 1.25) / 3) + imgs.length * 1600;
  const worst = Math.max(costOf(model, tokIn, CLAUDE_HARD.maxTokens), gemini && anth ? costOf(LOCAL_FALLBACK, tokIn, CLAUDE_HARD.maxTokens) : 0);
  // free answers (saved readings, the local model) don't count towards the per-minute and per-day limits
  const [minute, day, mine, site] = await DB.batch([
    DB.prepare("SELECT COUNT(*) AS n FROM claude_calls WHERE email = ?1 AND at > ?2 AND state != 'cached' AND model != 'local'").bind(user.email, now - 60e3),
    DB.prepare("SELECT COUNT(*) AS n FROM claude_calls WHERE email = ?1 AND at > ?2 AND state != 'cached' AND model != 'local'").bind(user.email, now - 864e5),
    DB.prepare('SELECT COALESCE(SUM(cost), 0) AS c FROM claude_calls WHERE email = ?1 AND at >= ?2').bind(user.email, monthStart()),
    DB.prepare('SELECT COALESCE(SUM(cost), 0) AS c FROM claude_calls WHERE at >= ?1').bind(monthStart()),
  ]);
  const n = x => (x.results && x.results[0]) || {}, myCap = (user.claudeCap != null ? user.claudeCap : s.userMonthUsd) * 1e6;
  if (n(minute).n >= s.userMinuteCalls) return api({ error: 'Too many Claude requests in a minute. Wait a moment and try again.', code: 'rate_limited' }, 429);
  if (n(day).n >= s.userDayCalls) return api({ error: 'You’ve reached today’s Claude limit (' + s.userDayCalls + ' requests in 24 hours).', code: 'rate_limited' }, 429);
  if (n(mine).c + worst > myCap) return api({ error: 'You’ve reached your Claude spending limit for this month (US$' + usd(myCap).toFixed(2) + ').', code: 'rate_limited' }, 429);
  if (n(site).c + worst > s.siteMonthUsd * 1e6) return api({ error: 'The website’s Claude budget for this month is used up.', code: 'rate_limited' }, 429);
  // hold the worst-case cost while the call runs; the insert re-checks both budgets itself, so two calls at once can't both slip under
  const held = await DB.prepare("INSERT INTO claude_calls (at, email, tool, model, cost, state) SELECT ?1, ?2, ?3, ?4, ?5, 'running' " +
    'WHERE (SELECT COALESCE(SUM(cost), 0) FROM claude_calls WHERE email = ?2 AND at >= ?6) + ?5 <= ?7 AND (SELECT COALESCE(SUM(cost), 0) FROM claude_calls WHERE at >= ?6) + ?5 <= ?8 RETURNING id')
    .bind(now, user.email, tool, model, worst, monthStart(), myCap, s.siteMonthUsd * 1e6).first();
  if (!held) return api({ error: 'The Claude budget for this month is used up.', code: 'rate_limited' }, 429);
  const settle = (cost, state, m, inT, outT, note) => DB.prepare('UPDATE claude_calls SET cost = ?2, state = ?3, model = ?4, in_tokens = ?5, out_tokens = ?6, note = ?7 WHERE id = ?1')
    .bind(held.id, cost, state, m, inT || 0, outT || 0, note ? String(note).slice(0, 300) : null).run();
  // Gemini for small jobs, when the owner picked it; if it fails, Haiku answers under the same hold
  let gemNote = '';
  if (gemini) {
    const g = await askGemini(env, model, context, b.prompt, imgs);
    if (g.text != null || g.refused) {
      const cost = costOf(model, g.inT, g.outT, 0, g.cached);
      if (g.refused) { await settle(cost, 'refused', model, g.inT + g.cached, g.outT, g.refused); return api({ error: 'Gemini declined to read this.', code: 'refused' }, 422); }
      await settle(cost, 'ok', model, g.inT + g.cached, g.outT, g.cut ? 'answer cut off at the length limit' : g.cached ? g.cached + ' tokens from Gemini’s cache' : null);
      if (!g.cut && g.text) await remember(g.text, model);
      return api({ text: g.text, model, truncated: g.cut, costUsd: cost / 1e6 });
    }
    if (!anth) { await settle(0, 'failed', model, 0, 0, 'Gemini failed: ' + g.error); return api({ error: 'The AI couldn’t answer (' + String(g.error).slice(0, 120) + '). Try again in a minute.', code: 'unavailable' }, 502); }
    gemNote = 'Gemini failed (' + g.error + '), Haiku answered. ';
    model = LOCAL_FALLBACK;
  }
  const content = imgs.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } }));
  content.push({ type: 'text', text: b.prompt });
  const body = { model, max_tokens: CLAUDE_HARD.maxTokens, output_config: { effort }, messages: [{ role: 'user', content }] };
  // fixed reference text goes first and is marked for the prompt cache (too-short text simply isn't cached)
  if (context) body.system = [{ type: 'text', text: context, cache_control: { type: 'ephemeral' } }];
  const headers = { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21' };
  // a key that isn't scoped to one workspace must say which workspace to bill (ANTHROPIC_WORKSPACE_ID, "wrkspc_...")
  if (env.ANTHROPIC_WORKSPACE_ID) headers['anthropic-workspace-id'] = String(env.ANTHROPIC_WORKSPACE_ID).trim();
  // if Claude declines a request on safety grounds, the API retries it on a suitable model (Opus and Sonnet only)
  if (model !== 'claude-haiku-5-5') { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  let r, j;
  try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) }); j = await r.json().catch(() => ({})); }
  catch (e) { await settle(0, 'failed', model, 0, 0, gemNote + 'network: ' + (e && e.message)); return api({ error: 'Claude couldn’t be reached. Try again in a minute.', code: 'unavailable' }, 502); }
  if (!r.ok) {
    const m = (j.error && j.error.message) || ('error ' + r.status);
    await settle(0, 'failed', model, 0, 0, gemNote + r.status + ' ' + m);
    if (r.status === 429 || r.status === 529) return api({ error: 'Claude is busy right now. Try again in a minute.', code: 'rate_limited' }, 429);
    if (r.status === 400 && /image/i.test(m)) return api({ error: 'Claude couldn’t use that picture. Try a JPG or PNG.', code: 'image_rejected' }, 400);
    if (r.status === 401 || r.status === 403) return api({ error: 'The website’s Claude key was refused. Tell the owner.', code: 'unavailable' }, 502);
    return api({ error: 'Claude couldn’t answer (' + m + ').', code: 'unavailable' }, 502);
  }
  const u = j.usage || {}, plain = u.input_tokens || 0, cw = u.cache_creation_input_tokens || 0, cr = u.cache_read_input_tokens || 0, outT = u.output_tokens || 0;
  const inT = plain + cw + cr;
  // price at the dearer of the model asked for and the model that answered (a fallback may have run)
  const used = j.model || model, cost = Math.max(costOf(model, plain, outT, cw, cr), costOf(used, plain, outT, cw, cr));
  if (j.stop_reason === 'refusal') { await settle(cost, 'refused', used, inT, outT, j.stop_details && j.stop_details.category); return api({ error: 'Claude declined to read this.', code: 'refused' }, 422); }
  const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const cut = j.stop_reason === 'max_tokens';
  await settle(cost, 'ok', used, inT, outT, (gemNote + (cut ? 'answer cut off at the length limit' : cr ? cr + ' tokens from the prompt cache' : '')) || null);
  if (!cut && text) await remember(text, used);
  // keep the call log as long as the activity log, and saved readings CLAUDE_CACHE_DAYS
  if (Math.random() < 0.05) await DB.batch([DB.prepare('DELETE FROM claude_calls WHERE at < ?1').bind(now - ACTIVITY_DAYS * 864e5),
    DB.prepare('DELETE FROM claude_cache WHERE at < ?1').bind(now - CLAUDE_CACHE_DAYS * 864e5)]);
  return api({ text, model: used, truncated: cut, costUsd: cost / 1e6 });
}

/* ---------- customer intake: a link the team sends a venue, so the owner can give us what setup needs ----------
   Staff (signed in, able to edit) make one link per venue: /intake/<token>. Anyone with the link can fill in the form
   and upload files until it expires (INTAKE_DAYS) or is turned off. Files are kept in D1 in pieces, because the free
   plan has no file storage set up. Tables: intake (one row per link), intake_files, intake_chunks, and intake_seen
   (when each team member last looked at a link's answers, so the site can say which sent-in forms are new to them). */
const INTAKE_DAYS = 30, INBOX_DAYS = 60, FILE_MAX = 15e6, TOKEN_MAX_BYTES = 60e6, TOKEN_MAX_FILES = 40, CHUNK = 900000;
const INTAKE_TYPES = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif)|text\/(csv|plain)|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|application\/vnd\.ms-excel)$/;
const FILE_KINDS = ['menu', 'logo', 'photo', 'layout', 'staff', 'other'];
let ITABLES = false;
async function intakeTables(env) {
  if (ITABLES) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS intake (token TEXT PRIMARY KEY, venue TEXT NOT NULL, venue_name TEXT, created_by TEXT, created_at INTEGER, expires INTEGER, revoked INTEGER NOT NULL DEFAULT 0, submitted_at INTEGER, submits INTEGER NOT NULL DEFAULT 0, data TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS intake_venue ON intake (venue)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS intake_files (id TEXT PRIMARY KEY, token TEXT NOT NULL, name TEXT, type TEXT, size INTEGER, kind TEXT, at INTEGER, chunks INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS intake_files_token ON intake_files (token)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS intake_chunks (file_id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB, PRIMARY KEY (file_id, n))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS intake_seen (email TEXT NOT NULL, token TEXT NOT NULL, seen_at INTEGER, PRIMARY KEY (email, token))'),
  ]);
  // the venue portal (added 2026-11-20): what the team has published for the venue to see, and the venue's sign-offs
  // revisions (2026-11-26): page layouts the venue edited and sent back from the portal, newest last
  // kds_revisions (2026-12-07): KDS routings the venue edited and sent back, newest last
  for (const col of ['portal TEXT', 'approvals TEXT', 'approved_at INTEGER', 'revisions TEXT', 'kds_revisions TEXT', 'menu_revisions TEXT'])
    await env.DB.prepare('ALTER TABLE intake ADD COLUMN ' + col).run().catch(() => {});
  ITABLES = true;
}
/* ---------- the venue portal: the intake link, extended ----------
   Staff publish a snapshot of the venue (stage, go-live, progress, the menu to approve, optionally the page plan) to the
   link; the venue sees it at /intake/<token> and signs off the menu, the page plan and go-live with a name and a note,
   or asks for changes. A sign-off records which published version it was for (ver), so a later publish shows as
   "changed since you approved". Up to 40 sign-offs are kept per link, newest last. */
const PORTAL_MAX = 900000, SIGNOFFS = ['menu', 'plan', 'kds', 'golive'];
/* ---------- customer links (2026-12-18): the team chooses what a venue's link shows, and the venue can edit the menu ----------
   portal.blocks = which blocks the venue sees, in order (no blocks = everything, as before). Other optional parts:
   needs [{id,t}] (what we need from the venue), dates {install,training,golive}, help {name,phone,email} (the contact card),
   preview {ver,at,brand,menu,layout,secs} (the pack the till and online store previews are drawn from).
   The venue sends menu edits as a revision (menu_revisions): [{k: product name, name, desc, price, sizes: {label: price}, hide}]. */
const BLOCKS = ['welcome', 'progress', 'needs', 'form_biz', 'form_contact', 'form_menu', 'form_look', 'form_staff', 'form_more', 'preview_till', 'preview_store', 'editor', 'layout', 'kds', 'signoffs', 'guides', 'contact'];
const EDIT_MAX = 600;
const cStr = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const cNum = v => { v = Math.round(+v * 100) / 100; return Number.isFinite(v) && v >= 0 && v <= 9999.99 ? v : null; };
const cHex = (v, d) => /^#[0-9a-f]{6}$/i.test(v || '') ? String(v).toLowerCase() : d;
const cleanBlocks = a => Array.isArray(a) ? [...new Set(a.map(String).filter(x => BLOCKS.includes(x)))] : null;
const cleanNeeds = a => (Array.isArray(a) ? a : []).slice(0, 30).filter(x => x && typeof x === 'object' && cStr(x.t, 200)).map((x, i) => ({ id: cStr(x.id, 24) || 'n' + i, t: cStr(x.t, 200) }));
const cleanDates = d => ({ install: cStr(d && d.install, 40), training: cStr(d && d.training, 40), golive: cStr(d && d.golive, 40) });
const cleanHelp = h => ({ name: cStr(h && h.name, 80), phone: cStr(h && h.phone, 40), email: cStr(h && h.email, 120) });
const cImg = (v, max) => typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= max ? v : '';
// the till pages of a preview pack (also the venue's re-arranged copy): tiles are product buttons, links to other pages, back and arrow cells.
// `known` (a Set of product names), when given, empties any product tile whose product is not in the menu.
function cleanPackPages(pages, known) {
  if (!Array.isArray(pages)) return null;
  return pages.slice(0, 20).filter(g => g && typeof g === 'object').map(g => ({
    id: cStr(g.id, 24) || 'p', name: cStr(g.name, 80) || 'Page', parent: g.parent ? cStr(g.parent, 24) : null, c: cHex(g.c, '#673ab6'),
    cells: (Array.isArray(g.cells) ? g.cells : []).slice(0, 216).map(c => {
      if (!c || typeof c !== 'object') return null;
      if (c.t === 'a') return { t: 'a' };
      if (c.t === 'b') return { t: 'b' };
      if (c.t === 'l') return { t: 'l', to: cStr(c.to, 24), n: cStr(c.n, 80), c: cHex(c.c, '#009688') };
      if (c.t === 'i') { const pn = cStr(c.p, 120); if (known && !known.has(pn)) return null; return { t: 'i', p: pn, n: cStr(c.n, 80), c: cHex(c.c, '#673ab6') }; }
      return null; }) }));
}
// the online menu sections of a pack (also the venue's re-arranged copy): [{name, items: [product names]}]. With `known`, items that are not products are dropped.
function cleanPackSecs(secs, known) {
  if (!Array.isArray(secs)) return null;
  const out = secs.slice(0, 20).filter(s => s && typeof s === 'object' && cStr(s.name, 80)).map(s => {
    const seen = new Set();
    return { name: cStr(s.name, 80), items: (Array.isArray(s.items) ? s.items : []).slice(0, 300).map(i => cStr(i, 120)).filter(i => i && (!known || known.has(i)) && !seen.has(i) && seen.add(i)) };
  });
  return out.length ? out : null;
}
function cleanPreview(p) {
  if (!p || typeof p !== 'object' || !p.menu || !Array.isArray(p.menu.products)) return null;
  const b = p.brand || {};
  const brand = { name: cStr(b.name, 80), address: cStr(b.address, 160), primary: cHex(b.primary, '#673ab6'), contrast: b.contrast === 'black' ? 'black' : 'white', logo: cImg(b.logo, 120000), banner: cImg(b.banner, 200000) };
  const groups = (Array.isArray(p.menu.groups) ? p.menu.groups : []).slice(0, 60).filter(g => g && typeof g === 'object').map(g => ({
    name: cStr(g.name, 80), req: !!g.req, max: Math.max(0, Math.min(99, Math.round(+g.max) || 0)),
    mods: (Array.isArray(g.mods) ? g.mods : []).slice(0, 80).filter(m => m && typeof m === 'object').map(m => ({ n: cStr(m.n, 100), p: cNum(m.p) || 0 })) }));
  const products = p.menu.products.slice(0, 600).filter(x => x && typeof x === 'object' && cStr(x.name, 120)).map(x => ({
    name: cStr(x.name, 120), cat: cStr(x.cat, 80), desc: cStr(x.desc, 600), price: cNum(x.price) || 0, hide: !!x.hide,
    sizes: (Array.isArray(x.sizes) ? x.sizes : []).slice(0, 12).filter(s => s && typeof s === 'object').map(s => ({ n: cStr(s.n, 60), p: cNum(s.p) || 0 })),
    mg: (Array.isArray(x.mg) ? x.mg : []).slice(0, 12).map(i => Math.round(+i)).filter(i => i >= 0 && i < groups.length) }));
  const lay = cleanPackPages(p.layout && p.layout.pages);
  const secs = (Array.isArray(p.secs) ? p.secs : []).slice(0, 20).filter(s => s && typeof s === 'object' && cStr(s.name, 80)).map(s => ({ name: cStr(s.name, 80), items: (Array.isArray(s.items) ? s.items : []).slice(0, 300).map(i => cStr(i, 120)).filter(Boolean) }));
  // meta = where the pack came from ('claude' when pushed by the skills); only the team sees it
  return { brand, menu: { products, groups }, layout: lay ? { pages: lay } : null, secs, meta: { source: cStr(p.meta && p.meta.source, 40), note: cStr(p.meta && p.meta.note, 300) } };
}
// the venue's menu edits, rebuilt field by field
function cleanEdits(a) {
  const out = [];
  for (const e of (Array.isArray(a) ? a : []).slice(0, EDIT_MAX)) {
    if (!e || typeof e !== 'object') continue;
    const k = cStr(e.k, 120); if (!k) continue;
    const o = { k };
    if (e.name != null && cStr(e.name, 100)) o.name = cStr(e.name, 100);
    if (e.desc != null) o.desc = cStr(e.desc, 400);
    if (e.price != null && cNum(e.price) != null) o.price = cNum(e.price);
    if (e.sizes && typeof e.sizes === 'object' && !Array.isArray(e.sizes)) { const s = {}; for (const [l, v] of Object.entries(e.sizes).slice(0, 12)) if (cStr(l, 60) && cNum(v) != null) s[cStr(l, 60)] = cNum(v); if (Object.keys(s).length) o.sizes = s; }
    if (e.hide === true) o.hide = true;
    if (Object.keys(o).length > 1) out.push(o);
  }
  return out;
}
// what a venue may see when the team ticked only some blocks: everything not ticked is removed before it leaves the server
function filterPortal(P) {
  if (!P || !Array.isArray(P.blocks)) return P;
  const has = (...ids) => ids.some(i => P.blocks.includes(i)), out = Object.assign({}, P);
  if (!has('layout')) delete out.plan;
  if (!has('kds')) delete out.kds;
  if (!has('signoffs')) { delete out.menu; delete out.golive; }
  if (!has('preview_till', 'preview_store', 'editor')) delete out.preview;
  if (!has('progress')) { for (const k of ['stage', 'stages', 'stageName', 'progress', 'steps']) delete out[k]; }
  if (!has('welcome')) { delete out.dates; delete out.goliveDate; delete out.training; }
  if (!has('needs')) delete out.needs;
  if (!has('contact')) delete out.help;
  return out;
}
const applyEditsTo = (pre, edits) => {
  const pm = pre.menu.products, byK = new Map(pm.map(p => [p.name, p]));
  for (const e of edits) {
    const p = byK.get(e.k); if (!p) continue;
    if (e.hide) p.hide = true;
    if (e.desc != null) p.desc = e.desc;
    if (e.price != null) p.price = e.price;
    if (e.sizes) for (const s of p.sizes) if (e.sizes[s.n] != null) s.p = e.sizes[s.n];
    if (e.name && e.name !== p.name) {
      const old = p.name; p.name = e.name; byK.delete(old); byK.set(e.name, p);
      for (const s of pre.secs || []) s.items = s.items.map(i => i === old ? e.name : i);
      for (const g of (pre.layout && pre.layout.pages) || []) for (const c of g.cells) if (c && c.t === 'i' && c.p === old) { c.p = e.name; c.n = e.name.toUpperCase().slice(0, 80); }
    }
  }
};
const jsonOr = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TOKEN = /^[A-Za-z0-9_-]{24}$/;
const filesOf = async (env, token) => ((await env.DB.prepare('SELECT id, name, type, size, kind, at FROM intake_files WHERE token = ?1 ORDER BY at').bind(token).all()).results || []);
async function dropFile(env, id) { await env.DB.batch([env.DB.prepare('DELETE FROM intake_chunks WHERE file_id = ?1').bind(id), env.DB.prepare('DELETE FROM intake_files WHERE id = ?1').bind(id)]); }
/* a POS page layout, as the Page Planner sends it and the venue edits it on the portal:
   {cols, rows, slots, pages: [{id, name, parent, cells: [null | {t:'i', id, n, p, c} | {t:'l', to, c} | {t:'b'}]}]}
   n = button name, p = price line, c = colour (#rrggbb), id = the planner's product key, to = the page a link opens.
   Everything is re-built from known fields with lengths capped, so nothing else the browser sends is stored. */
const REV_MAX = 10, REV_BYTES = 250000;
function cleanLayout(L) {
  if (!L || typeof L !== 'object' || !Array.isArray(L.pages)) return null;
  const num = (v, lo, hi, d) => { v = Math.round(+v); return v >= lo && v <= hi ? v : d; };
  const str = (v, n) => String(v == null ? '' : v).slice(0, n), hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? String(v).toLowerCase() : '';
  const cols = num(L.cols, 2, 10, 5), rows = num(L.rows, 1, 10, 5), max = cols * rows;
  const pages = L.pages.slice(0, 80).map(p => ({ id: str(p && p.id, 24) || 'p', name: str(p && p.name, 80) || 'Page', parent: p && p.parent ? str(p.parent, 24) : null,
    cells: (Array.isArray(p && p.cells) ? p.cells : []).slice(0, max).map(c => {
      if (!c || typeof c !== 'object') return null;
      if (c.t === 'b') return { t: 'b' };
      if (c.t === 'l') return { t: 'l', to: str(c.to, 24), c: hex(c.c) };
      if (c.t === 'i') return { t: 'i', id: str(c.id, 160), n: str(c.n, 80), p: str(c.p, 40), c: hex(c.c) };
      return null;
    }) }));
  return pages.length ? { cols, rows, slots: num(L.slots, 1, 20, 8), pages } : null;
}
/* KDS routing, as the KDS routing tool sends it and the venue edits it on the portal:
   {screens: [{id, name, loc, type: Prep|Expo, pp: [printer profile]}], items: [{k, n, cat, c, pp: [printer profile]}]}
   k = the product's key in the import, c = how many products a row stands for (a whole category when no import was uploaded). */
function cleanKds(K) {
  if (!K || typeof K !== 'object' || !Array.isArray(K.screens) || !Array.isArray(K.items)) return null;
  const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const pps = a => [...new Set((Array.isArray(a) ? a : []).slice(0, 20).map(x => str(x, 60)).filter(Boolean))];
  const screens = K.screens.slice(0, 30).filter(x => x && typeof x === 'object').map((x, i) => ({ id: str(x.id, 24) || 's' + i, name: str(x.name, 80) || 'KDS', loc: str(x.loc, 80), type: x.type === 'Expo' ? 'Expo' : 'Prep', pp: pps(x.pp) }));
  const items = K.items.slice(0, 1500).filter(x => x && typeof x === 'object' && str(x.n, 120)).map(x => ({ k: str(x.k, 160) || str(x.n, 120).toLowerCase(), n: str(x.n, 120), cat: str(x.cat, 80), c: Math.max(1, Math.min(9999, Math.round(+x.c) || 1)), pp: pps(x.pp) }));
  return screens.length ? { screens, items } : null;
}
const linkOf = (u, token) => new URL('/intake/' + token, u).href;
const liveLink = r => r && !r.revoked && r.expires > Date.now();

// a new link for a venue; any earlier link for it stops working
async function makeLink(env, venue, name, email, now, u) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(18)));
  await env.DB.batch([env.DB.prepare('UPDATE intake SET revoked = 1 WHERE venue = ?1 AND revoked = 0').bind(venue),
    env.DB.prepare('INSERT INTO intake (token, venue, venue_name, created_by, created_at, expires) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(token, venue, name, email, now, now + INTAKE_DAYS * 864e5),
    log(env, email, 'admin', 'Made a customer intake link for ' + (name || venue))]);
  return { ok: true, url: linkOf(u, token), token, expires: now + INTAKE_DAYS * 864e5 };
}
/* ---------- pushes from Claude (2026-12-18) ----------
   The skills build a venue's preview pack (menu, till layout, online sections) and push it here with PUSH_KEY instead of a
   sign-in, so the Customer links page is pre-filled and nobody has to drop CSVs in. Only these routes, and nothing that
   reads answers or files: venues (find the venue id by name), status, ensure (a live link, or a new one when there is none:
   it never replaces a live link), preview, config. Everything is cleaned by the same code as the signed-in routes. */
const PUSH_USER = { email: 'claude@push.menuhauler', name: 'Claude (push key)', canEdit: true, tools: null, role: 'member' };
async function sameKey(a, b) {
  const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode('push-compare'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const x = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(String(a)))), y = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(String(b))));
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0;
}
async function pushApi(route, req, env, u, p) {
  const key = env.PUSH_KEY || '';
  if (key.length < 24) return api({ error: 'Pushing from Claude is not set up. Add the PUSH_KEY secret in Cloudflare (at least 24 characters).' }, 503);
  if (!(await sameKey((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''), key))) return api({ error: 'Wrong or missing push key.' }, 401);
  if (+(req.headers.get('Content-Length') || 0) > 1500000) return api({ error: 'That is too big to push.' }, 413);
  await intakeTables(env);
  const now = Date.now();
  if (route === 'venues') {
    const needle = (p.get('name') || '').toLowerCase().slice(0, 100);
    const rows = (await env.DB.prepare("SELECT id, data FROM docs WHERE coll = 'orgs'").all()).results || [];
    const venues = rows.map(r => { const d = jsonOr(r.data, {}) || {}; return { id: r.id, name: String(d.name || 'Untitled') }; })
      .filter(v => !needle || v.name.toLowerCase().includes(needle)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 50);
    return api({ venues });
  }
  if (route === 'status') return intakeStaff('status', req, env, PUSH_USER, p, u);
  if (!['ensure', 'preview', 'config'].includes(route)) return api({ error: 'Unknown address.' }, 404);
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (route === 'ensure') {
    const b = await req.json().catch(() => ({})), venue = String(b.venue || '').slice(0, 200), name = String(b.venueName || '').slice(0, 200);
    if (!venue) return api({ error: 'No venue.' }, 400);
    const r = await env.DB.prepare('SELECT token, expires, revoked FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (r && liveLink(r)) return api({ ok: true, existing: true, token: r.token, url: linkOf(u, r.token), expires: r.expires });
    return api(Object.assign(await makeLink(env, venue, name, PUSH_USER.email, now, u), { existing: false }));
  }
  return intakeStaff(route, req, env, PUSH_USER, p, u);
}

// the team's side (signed in)
async function intakeStaff(path, req, env, user, q, u) {
  await intakeTables(env);
  const DB = env.DB, now = Date.now();
  if (path === 'status') {
    const venue = q.get('venue') || '';
    const r = await DB.prepare('SELECT * FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r) return api({ link: null });
    let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch (e) { }
    const seen = await DB.prepare('SELECT seen_at FROM intake_seen WHERE email = ?1 AND token = ?2').bind(user.email, r.token).first();
    return api({ link: { token: r.token, url: linkOf(u, r.token), createdAt: r.created_at, createdBy: r.created_by, expires: r.expires, live: liveLink(r), revoked: !!r.revoked,
      submittedAt: r.submitted_at, submits: r.submits, seenAt: seen ? seen.seen_at : null, data, files: await filesOf(env, r.token),
      portal: jsonOr(r.portal, null), approvals: jsonOr(r.approvals, {}), approvedAt: r.approved_at || null, revisions: jsonOr(r.revisions, []), kdsRevisions: jsonOr(r.kds_revisions, []), menuRevisions: jsonOr(r.menu_revisions, []) } });
  }
  // every venue's sent-in form from the last INBOX_DAYS, newest first, and whether this person has looked at it since
  // it was last sent. The site's bell and the Setup Tracker use it; only people with the Setup Tracker get any.
  if (path === 'inbox') {
    if (user.tools && !user.tools.includes('setup')) return api({ items: [] });
    // a sign-off on the portal counts as a sending too (approved_at)
    const rows = (await DB.prepare('SELECT i.token, i.venue, i.venue_name, i.created_by, MAX(COALESCE(i.submitted_at, 0), COALESCE(i.approved_at, 0)) AS sent_at, i.approved_at, i.approvals, i.submits, i.revoked, i.expires, s.seen_at, ' +
      '(SELECT COUNT(*) FROM intake_files f WHERE f.token = i.token) AS files FROM intake i LEFT JOIN intake_seen s ON s.token = i.token AND s.email = ?1 ' +
      'WHERE i.submitted_at > ?2 OR i.approved_at > ?2 ORDER BY sent_at DESC LIMIT 200').bind(user.email, now - INBOX_DAYS * 864e5).all()).results || [];
    // one row per venue: its newest link
    const by = new Map(); rows.forEach(r => { if (!by.has(r.venue)) by.set(r.venue, r); });
    // what the latest sending was, so the bell can word it: 'form' (the intake form), 'changes' (the venue sent changes back: the menu
    // editor, a page plan or KDS routing) or 'signoff' (approved a part, or asked for changes in words); `what` is the part, `summary` the
    // plain-English line of what changed (the part of the note after the venue's own words)
    const latest = r => {
      if (!(r.approved_at && r.approved_at === r.sent_at)) return { kind: 'form', what: '', decision: '', summary: '' };
      const ap = jsonOr(r.approvals, {}) || {}, h = Array.isArray(ap.history) ? ap.history : [], l = h[h.length - 1];
      if (!l) return { kind: 'signoff', what: '', decision: '', summary: '' };
      return { kind: l.rev ? 'changes' : 'signoff', what: String(l.what || ''), decision: String(l.decision || ''), summary: l.rev ? String(l.note || '').split(' — ').pop().slice(0, 200) : '' };
    };
    return api({ now, items: [...by.values()].map(r => Object.assign({ token: r.token, venue: r.venue, venueName: r.venue_name || '', createdBy: r.created_by, submittedAt: r.sent_at, signedOff: r.approved_at === r.sent_at,
      submits: r.submits, files: r.files, live: liveLink(r), seenAt: r.seen_at || null, unseen: !r.seen_at || r.seen_at < r.sent_at }, latest(r))) });
  }
  // this person has looked at the answers ({token}), or at all of them ({all: true}); view-only people can do this too
  if (path === 'seen') {
    if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
    const b = await req.json().catch(() => ({}));
    const tokens = b.all ? ((await DB.prepare('SELECT token FROM intake WHERE submitted_at > ?1 OR approved_at > ?1').bind(now - INBOX_DAYS * 864e5).all()).results || []).map(r => r.token)
      : [String(b.token || '')].filter(t => TOKEN.test(t));
    if (tokens.length) await DB.batch(tokens.map(t => DB.prepare('INSERT INTO intake_seen (email, token, seen_at) VALUES (?1, ?2, ?3) ON CONFLICT(email, token) DO UPDATE SET seen_at = ?3').bind(user.email, t, now)));
    return api({ ok: true, seen: tokens.length });
  }
  if (path === 'file') {
    const id = q.get('id') || '';
    const f = await DB.prepare('SELECT * FROM intake_files WHERE id = ?1').bind(id).first();
    if (!f) return api({ error: 'That file is no longer there.' }, 404);
    const parts = (await DB.prepare('SELECT data FROM intake_chunks WHERE file_id = ?1 ORDER BY n').bind(id).all()).results || [];
    const bufs = parts.map(p => p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : new Uint8Array(p.data || []));
    const out = new Uint8Array(bufs.reduce((s, b) => s + b.length, 0)); let o = 0; bufs.forEach(b => { out.set(b, o); o += b.length; });
    return new Response(out, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + String(f.name || 'file').replace(/["\\\r\n]/g, '') + '"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (!user.canEdit) return api({ error: 'Your access is view-only, so you can’t make intake links.' }, 403);
  const b = await req.json().catch(() => ({}));
  if (path === 'create') {
    const venue = String(b.venue || '').slice(0, 200), name = String(b.venueName || '').slice(0, 200);
    if (!venue) return api({ error: 'No venue.' }, 400);
    return api(await makeLink(env, venue, name, user.email, now, u));
  }
  if (path === 'revoke') {
    await DB.prepare('UPDATE intake SET revoked = 1 WHERE token = ?1').bind(String(b.token || '')).run();
    return api({ ok: true });
  }
  if (path === 'extend') {
    await DB.prepare('UPDATE intake SET expires = ?2, revoked = 0 WHERE token = ?1').bind(String(b.token || ''), now + INTAKE_DAYS * 864e5).run();
    return api({ ok: true });
  }
  // the Page Planner sends a venue's POS pages to its newest live link:
  // {venue, pages: [[page name, [button, ...]], ...], layout} (layout: the full POS look, see cleanLayout; older planners send none)
  if (path === 'plan') {
    const venue = String(b.venue || '').slice(0, 200), pages = Array.isArray(b.pages) ? b.pages.slice(0, 80) : [];
    if (!venue || !pages.length) return api({ error: 'Pick a venue and build the pages first.' }, 400);
    const r = await DB.prepare('SELECT token, portal, revoked, expires FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r || !liveLink(r)) return api({ error: 'This venue has no live portal link. Make one in the Setup Tracker (Intake link) first.' }, 409);
    const clean = pages.map(x => [String((x && x[0]) || 'Page').slice(0, 80), (Array.isArray(x && x[1]) ? x[1] : []).slice(0, 120).map(y => String(y).slice(0, 80))]);
    const layout = cleanLayout(b.layout), body = layout ? { pages: clean, layout } : { pages: clean };
    const old = jsonOr(r.portal, {}) || {}, sig = JSON.stringify(body), was = old.plan || {};
    const p = Object.assign({}, old, { plan: { title: 'Your POS pages', body, ver: was.sig === sig ? (was.ver || 1) : (was.ver || 0) + 1, sig, at: now } });
    if (!p.at) p.at = now;
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'That plan is too big to send.' }, 413);
    await DB.prepare('UPDATE intake SET portal = ?2 WHERE token = ?1').bind(r.token, json).run();
    return api({ ok: true, ver: p.plan.ver });
  }
  // the KDS routing tool sends a venue's screens and what shows on each to its newest live link: {venue, kds} (see cleanKds)
  if (path === 'kds') {
    const venue = String(b.venue || '').slice(0, 200), body = cleanKds(b.kds);
    if (!venue || !body) return api({ error: 'Pick a venue and add at least one KDS screen first.' }, 400);
    const r = await DB.prepare('SELECT token, portal, revoked, expires FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r || !liveLink(r)) return api({ error: 'This venue has no live portal link. Make one in the Setup Tracker (Intake link) first.' }, 409);
    const old = jsonOr(r.portal, {}) || {}, sig = JSON.stringify(body), was = old.kds || {};
    const p = Object.assign({}, old, { kds: { title: 'Your kitchen screens', body, ver: was.sig === sig ? (was.ver || 1) : (was.ver || 0) + 1, sig, at: now } });
    if (!p.at) p.at = now;
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'That routing is too big to send.' }, 413);
    await DB.prepare('UPDATE intake SET portal = ?2 WHERE token = ?1').bind(r.token, json).run();
    return api({ ok: true, ver: p.kds.ver });
  }
  // customer links: which blocks a venue's link shows, and the lists and cards inside them: {venue, blocks, needs, dates, help}
  if (path === 'config') {
    const venue = String(b.venue || '').slice(0, 200), blocks = cleanBlocks(b.blocks);
    if (!venue) return api({ error: 'Pick a venue first.' }, 400);
    if (blocks && !blocks.length) return api({ error: 'Tick at least one block for the venue to see.' }, 400);
    const r = await DB.prepare('SELECT token, portal, revoked, expires FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r || !liveLink(r)) return api({ error: 'This venue has no live link. Make one first.' }, 409);
    const p = Object.assign({}, jsonOr(r.portal, {}) || {});
    if (blocks) p.blocks = blocks;
    if (b.needs !== undefined) p.needs = cleanNeeds(b.needs);
    if (b.dates !== undefined) p.dates = cleanDates(b.dates);
    if (b.help !== undefined) p.help = cleanHelp(b.help);
    if (!p.at) p.at = now;
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'That is too much to send.' }, 413);
    await DB.batch([DB.prepare('UPDATE intake SET portal = ?2 WHERE token = ?1').bind(r.token, json), log(env, user.email, 'admin', 'Changed what the link shows for ' + venue)]);
    return api({ ok: true, blocks: p.blocks || null });
  }
  // the pack the previews are drawn from: {venue, preview}
  if (path === 'preview') {
    const venue = String(b.venue || '').slice(0, 200), body = cleanPreview(b.preview);
    if (!venue || !body) return api({ error: 'Build the preview pack first (menu and groups).' }, 400);
    const r = await DB.prepare('SELECT token, portal, revoked, expires FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r || !liveLink(r)) return api({ error: 'This venue has no live link. Make one first.' }, 409);
    const old = jsonOr(r.portal, {}) || {}, was = old.preview || {}, { meta, ...core } = body, sig = JSON.stringify(core);
    const p = Object.assign({}, old, { preview: Object.assign({}, core, { meta: Object.assign({}, meta, { by: user.name || user.email }), ver: was.sig === sig ? (was.ver || 1) : (was.ver || 0) + 1, sig, at: now }) });
    if (!p.at) p.at = now;
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'That pack is too big (' + Math.round(json.length / 1000) + ' KB, limit ' + PORTAL_MAX / 1000 + ' KB). Use smaller logo and banner pictures.' }, 413);
    await DB.prepare('UPDATE intake SET portal = ?2 WHERE token = ?1').bind(r.token, json).run();
    return api({ ok: true, ver: p.preview.ver, bytes: json.length });
  }
  // the team accepts one of the venue's menu revisions into the preview: {venue, index}
  if (path === 'apply-edits') {
    const venue = String(b.venue || '').slice(0, 200), at = Math.round(+b.index);
    const r = await DB.prepare('SELECT token, portal, menu_revisions, revoked, expires FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r) return api({ error: 'No link for this venue.' }, 409);
    const revs = jsonOr(r.menu_revisions, []) || [], rev = revs[at], p = jsonOr(r.portal, null);
    if (!rev) return api({ error: 'That change is no longer there.' }, 404);
    if (rev.dismissed) return api({ error: 'That change was dismissed. Restore it first if you want to apply it.' }, 409);
    if (!p || !p.preview) return api({ error: 'There is no preview pack to change.' }, 409);
    // the re-arranged till goes in first, in the names the venue saw, so a rename in the same revision carries onto its tiles
    if (rev.layout) { const pages = cleanPackPages(rev.layout, new Set(p.preview.menu.products.map(x => x.name))); if (pages) p.preview.layout = { pages }; }
    if (rev.secs) { const secs = cleanPackSecs(rev.secs, new Set(p.preview.menu.products.map(x => x.name))); if (secs) p.preview.secs = secs; }
    applyEditsTo(p.preview, rev.edits || []);
    p.preview.ver = (p.preview.ver || 1) + 1; p.preview.at = now; p.preview.sig = JSON.stringify(p.preview.menu);
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'The preview is too big to change.' }, 413);
    revs[at] = Object.assign({}, rev, { applied: now, appliedBy: user.name || user.email });
    await DB.batch([DB.prepare('UPDATE intake SET portal = ?2, menu_revisions = ?3 WHERE token = ?1').bind(r.token, json, JSON.stringify(revs)), log(env, user.email, 'admin', 'Applied a menu change from the venue to the preview for ' + venue)]);
    return api({ ok: true, ver: p.preview.ver });
  }
  // the team sets aside one of the venue's menu revisions (a test, a mistake): {venue, index, undo?}. It is kept as a record, marked
  // dismissed, so it stops showing as new, the venue's editor stops restoring it, and it can no longer be applied. When it is the
  // revision behind the menu's "asked for changes", that sign-off goes back to waiting (the history keeps the entry).
  if (path === 'dismiss-edits') {
    const venue = String(b.venue || '').slice(0, 200), at = Math.round(+b.index);
    const r = await DB.prepare('SELECT token, approvals, menu_revisions FROM intake WHERE venue = ?1 ORDER BY created_at DESC LIMIT 1').bind(venue).first();
    if (!r) return api({ error: 'No link for this venue.' }, 409);
    const revs = jsonOr(r.menu_revisions, []) || [], rev = revs[at], ap = jsonOr(r.approvals, {}) || {};
    if (!rev) return api({ error: 'That change is no longer there.' }, 404);
    if (b.undo) { delete rev.dismissed; delete rev.dismissedBy; }
    else { rev.dismissed = now; rev.dismissedBy = user.name || user.email; if (ap.menu && ap.menu.rev && ap.menu.at === rev.at) delete ap.menu; }
    await DB.batch([DB.prepare('UPDATE intake SET approvals = ?2, menu_revisions = ?3 WHERE token = ?1').bind(r.token, JSON.stringify(ap), JSON.stringify(revs)),
      log(env, user.email, 'admin', (b.undo ? 'Restored' : 'Dismissed') + ' a menu change from the venue for ' + venue)]);
    return api({ ok: true, dismissed: !b.undo });
  }
  // publish what the venue sees on its portal: {token, portal: {stage, stages, golive, training, progress, menu, plan, contact}}
  if (path === 'publish') {
    const token = String(b.token || '');
    if (!TOKEN.test(token)) return api({ error: 'No link.' }, 400);
    if (!b.portal || typeof b.portal !== 'object' || Array.isArray(b.portal)) return api({ error: 'Nothing to publish.' }, 400);
    const r = await DB.prepare('SELECT portal FROM intake WHERE token = ?1').bind(token).first();
    if (!r) return api({ error: 'That link doesn’t exist any more.' }, 404);
    const old = jsonOr(r.portal, {}) || {}, p = Object.assign({}, b.portal, { at: now, by: user.name || user.email });
    // the page plan comes from the Page Planner (intake/plan), so publishing from the tracker keeps it
    if (!p.plan && old.plan) p.plan = old.plan;
    if (!p.kds && old.kds) p.kds = old.kds;// and the KDS routing comes from the KDS routing tool (intake/kds)
    // the Customer links page owns these, so publishing from the Setup Tracker must not wipe them
    for (const k of ['blocks', 'needs', 'dates', 'help', 'preview']) if (p[k] === undefined && old[k] !== undefined) p[k] = old[k];
    // each part keeps a version number that goes up when its content changes, so sign-offs can tell they're out of date
    for (const k of SIGNOFFS) {
      const sig = JSON.stringify((p[k] && p[k].body) || null), was = old[k] || {};
      if (p[k]) p[k] = Object.assign({}, p[k], { ver: was.sig === sig ? (was.ver || 1) : (was.ver || 0) + 1, sig });
    }
    const json = JSON.stringify(p);
    if (json.length > PORTAL_MAX) return api({ error: 'That’s too much to publish (' + Math.round(json.length / 1000) + ' KB, limit ' + PORTAL_MAX / 1000 + ' KB). Publish the menu without the page plan.' }, 413);
    await DB.prepare('UPDATE intake SET portal = ?2 WHERE token = ?1').bind(token, json).run();
    return api({ ok: true, portal: p });
  }
  // one link ({token}), or every link and file for a venue ({venue}) when the venue is deleted
  if (path === 'delete') {
    const tokens = b.venue ? ((await DB.prepare('SELECT token FROM intake WHERE venue = ?1').bind(String(b.venue)).all()).results || []).map(r => r.token) : [String(b.token || '')];
    for (const token of tokens) {
      for (const f of await filesOf(env, token)) await dropFile(env, f.id);
      await DB.batch([DB.prepare('DELETE FROM intake WHERE token = ?1').bind(token), DB.prepare('DELETE FROM intake_seen WHERE token = ?1').bind(token)]);
    }
    return api({ ok: true, deleted: tokens.length });
  }
  return api({ error: 'Unknown address.' }, 404);
}

// the venue sends back its own KDS routing: {what: 'kds', name, note, kds}. Kept (newest REV_MAX) and logged as
// "asked for changes" on the KDS part, like a page layout revision.
async function reviseKds(b, r, token, env, now) {
  const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 100), note = String(b.note || '').slice(0, 2000), kds = cleanKds(b.kds);
  if (!name) return api({ error: 'Type your name to send your changes.' }, 400);
  if (!kds) return api({ error: 'Your changes couldn’t be read. Try again.' }, 400);
  const portal = jsonOr(r.portal, null);
  if (!portal || !portal.kds) return api({ error: 'There’s no kitchen screen routing here to change yet.' }, 409);
  const ap = jsonOr(r.approvals, {}) || {}, hist = Array.isArray(ap.history) ? ap.history : [];
  if (hist.length >= 200) return api({ error: 'This link has had too many sign-offs. Ask your Oolio contact for a new one.' }, 429);
  const ver = portal.kds.ver || 1, rev = { name, note, at: now, ver, kds };
  const revs = (jsonOr(r.kds_revisions, []) || []).concat([rev]).slice(-REV_MAX);
  while (revs.length > 1 && JSON.stringify(revs).length > REV_BYTES) revs.shift();
  if (JSON.stringify(revs).length > REV_BYTES) return api({ error: 'That routing is too big to send.' }, 413);
  const entry = { what: 'kds', decision: 'changes', name, note: note.trim() || 'Sent back changed kitchen screens.', at: now, ver, rev: true };
  ap.kds = entry; ap.history = hist.concat([entry]).slice(-40);
  await env.DB.prepare('UPDATE intake SET approvals = ?2, approved_at = ?3, kds_revisions = ?4 WHERE token = ?1').bind(token, JSON.stringify(ap), now, JSON.stringify(revs)).run();
  return api({ ok: true, approvals: ap, revision: rev });
}

// the venue sends back menu edits from the editor: {what: 'menu', name, note, edits}. Kept (newest REV_MAX) and logged as
// "asked for changes" on the menu part, so the team's bell and the Customer links page show it.
// a short plain-English summary of what a venue's re-arranged till and online menu change against the current preview, for the bell and the sign-off history
function packChangeText(pre, lay, secs) {
  const out = [], list = a => a.filter(Boolean).join(', ');
  if (lay) {
    const flat = ps => { const m = new Map(), all = []; for (const g of ps || []) g.cells.forEach((c, i) => { if (c && c.t === 'i') { m.set(g.id + ':' + i, c); all.push(c.p); } }); return { m, all }; };
    const a = flat(pre.layout && pre.layout.pages), b = flat(lay), sa = new Set(a.all), sb = new Set(b.all);
    let moved = 0, col = 0;
    for (const [k, c] of b.m) { const o = a.m.get(k); if (!o || o.p !== c.p) { if (sa.has(c.p)) moved++; } else if (String(o.c).toLowerCase() !== String(c.c).toLowerCase()) col++; }
    const add = [...sb].filter(x => !sa.has(x)).length, rem = [...sa].filter(x => !sb.has(x)).length;
    const t = list([moved && moved + ' moved', col && col + ' recoloured', add && add + ' put on', rem && rem + ' taken off']);
    out.push('a new till layout' + (t ? ' (' + t + ')' : ''));
  }
  if (secs) {
    const flat = a => { const m = new Map(); for (const x of a || []) for (const i of x.items) m.set(i, x.name); return m; };
    const a = flat(pre.secs), b = flat(secs), na = new Set((pre.secs || []).map(x => x.name));
    let moved = 0; for (const [i, n] of b) if (a.has(i) && a.get(i) !== n) moved++;
    const add = [...b.keys()].filter(i => !a.has(i)).length, rem = [...a.keys()].filter(i => !b.has(i)).length, ns = secs.filter(x => !na.has(x.name)).length;
    let t = list([moved && moved + ' in another section', add && add + ' put on', rem && rem + ' taken off', ns && ns + ' new section' + (ns === 1 ? '' : 's')]);
    if (!t && JSON.stringify(pre.secs || []) !== JSON.stringify(secs)) t = 'items or sections in a new order';
    out.push('a new online menu' + (t ? ' (' + t + ')' : ''));
  }
  return out;
}
async function reviseMenu(b, r, token, env, now) {
  const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 100), note = String(b.note || '').slice(0, 2000), edits = cleanEdits(b.edits);
  if (!name) return api({ error: 'Type your name to send your changes.' }, 400);
  const portal = jsonOr(r.portal, null);
  if (!portal || !portal.preview) return api({ error: 'There’s no menu here to change yet.' }, 409);
  // the till re-arranged (drag and drop): the whole set of pages, with any tile for a product that is not on the menu emptied
  const lay = cleanPackPages(b.layout && b.layout.pages, new Set(portal.preview.menu.products.map(x => x.name)));
  const secs = cleanPackSecs(b.secs, new Set(portal.preview.menu.products.map(x => x.name)));
  if (!edits.length && !lay && !secs) return api({ error: 'Change something in the menu first.' }, 400);
  if (Array.isArray(portal.blocks) && !portal.blocks.includes('editor')) return api({ error: 'The menu editor is not turned on for this link.' }, 403);
  const ap = jsonOr(r.approvals, {}) || {}, hist = Array.isArray(ap.history) ? ap.history : [];
  if (hist.length >= 200) return api({ error: 'This link has had too many sign-offs. Ask your Oolio contact for a new one.' }, 429);
  const ver = portal.preview.ver || 1, rev = { name, note, at: now, ver, edits };
  if (lay) rev.layout = lay;
  if (secs) rev.secs = secs;
  const revs = (jsonOr(r.menu_revisions, []) || []).concat([rev]).slice(-REV_MAX);
  while (revs.length > 1 && JSON.stringify(revs).length > REV_BYTES) revs.shift();
  if (JSON.stringify(revs).length > REV_BYTES) return api({ error: 'Those changes are too big to send. Send fewer at a time.' }, 413);
  // what changed is always in the note (the bell and the history show only this), after the venue's own words when they wrote some
  const sent = 'Sent back ' + [edits.length ? edits.length + ' menu change' + (edits.length === 1 ? '' : 's') : ''].concat(packChangeText(portal.preview, lay, secs)).filter(Boolean).join(', ') + '.';
  const entry = { what: 'menu', decision: 'changes', name, note: (note.trim() ? note.trim().slice(0, 600) + ' — ' : '') + sent, at: now, ver: (portal.menu && portal.menu.ver) || 1, rev: true };
  ap.menu = entry; ap.history = hist.concat([entry]).slice(-40);
  await env.DB.prepare('UPDATE intake SET approvals = ?2, approved_at = ?3, menu_revisions = ?4 WHERE token = ?1').bind(token, JSON.stringify(ap), now, JSON.stringify(revs)).run();
  return api({ ok: true, approvals: ap, revision: rev });
}

// the customer's side (no sign-in; the link is the key)
async function intakePublic(rest, req, env) {
  await intakeTables(env);
  const DB = env.DB, now = Date.now(), [token, action] = rest.split('/');
  if (!TOKEN.test(token || '')) return api({ error: 'This link isn’t right. Check you copied all of it.' }, 404);
  const r = await DB.prepare('SELECT * FROM intake WHERE token = ?1').bind(token).first();
  if (!r) return api({ error: 'This link isn’t right. Check you copied all of it.' }, 404);
  if (!liveLink(r)) return api({ error: 'This link has ' + (r.revoked ? 'been turned off' : 'expired') + '. Ask your Oolio contact for a new one.', code: 'expired' }, 410);
  // only this site's own page may send answers or files
  const origin = req.headers.get('Origin');
  if (req.method === 'POST' && origin && new URL(origin).host !== new URL(req.url).host) return api({ error: 'Not allowed from another site.' }, 403);
  if (!action && req.method === 'GET') {
    let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch (e) { }
    let portal = jsonOr(r.portal, null);
    if (portal) { delete portal.by; for (const k of SIGNOFFS) if (portal[k]) delete portal[k].sig; if (portal.preview) { delete portal.preview.sig; delete portal.preview.meta; } portal = filterPortal(portal); }
    const blocks = portal && Array.isArray(portal.blocks) ? portal.blocks : null, has = id => !blocks || blocks.includes(id);
    // the venue's own newest revision of the page layout, so their edits are still there when they come back
    const revs = jsonOr(r.revisions, []) || [], last = revs[revs.length - 1] || null, krevs = jsonOr(r.kds_revisions, []) || [], mrevs = jsonOr(r.menu_revisions, []) || [];
    return api({ kdsRevision: has('kds') ? krevs[krevs.length - 1] || null : null, menuRevision: has('editor') ? mrevs.filter(x => !x.dismissed).slice(-1)[0] || null : null, venue: r.venue_name || '', expires: r.expires, submittedAt: r.submitted_at, data, files: await filesOf(env, token), limits: { file: FILE_MAX, total: TOKEN_MAX_BYTES, files: TOKEN_MAX_FILES },
      portal, approvals: jsonOr(r.approvals, {}), revision: has('layout') ? last : null, guides: has('guides') ? await guidesForVenue(env, r.venue) : [] });
  }
  // a picture in one of the guides this venue can see (Guides tab, "Venues can see this")
  if (action === 'guide-img' && req.method === 'GET') {
    await guideTables(env);
    const im = await DB.prepare('SELECT i.type, i.data FROM guide_imgs i JOIN guides g ON g.id = i.guide WHERE i.id = ?2 AND ' + VENUE_GUIDES).bind(r.venue, new URL(req.url).searchParams.get('id') || '').first();
    return im ? guideImg(im) : api({ error: 'That picture is no longer there.' }, 404);
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (!action) {
    const text = await req.text();
    if (text.length > 100000) return api({ error: 'That’s too much text. Shorten the longest answers.' }, 413);
    let data; try { data = JSON.parse(text).data; } catch (e) { return api({ error: 'The answers couldn’t be read. Try again.' }, 400); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return api({ error: 'The answers couldn’t be read. Try again.' }, 400);
    if (r.submits >= 50) return api({ error: 'This form has been sent too many times. Ask your Oolio contact for a new link.' }, 429);
    await DB.prepare('UPDATE intake SET data = ?2, submitted_at = ?3, submits = submits + 1 WHERE token = ?1').bind(token, JSON.stringify(data), now).run();
    return api({ ok: true, submittedAt: now });
  }
  if (action === 'file') {
    const q = new URL(req.url).searchParams, name = String(q.get('name') || 'file').replace(/[\\/\r\n"]/g, '').slice(0, 150) || 'file';
    const kind = FILE_KINDS.includes(q.get('kind')) ? q.get('kind') : 'other', type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!INTAKE_TYPES.test(type)) return api({ error: 'That kind of file can’t be uploaded. Use PDF, a photo, a spreadsheet, a Word document or a text file.' }, 415);
    const len = +(req.headers.get('Content-Length') || 0);
    if (len > FILE_MAX) return api({ error: 'That file is bigger than ' + Math.round(FILE_MAX / 1e6) + ' MB.' }, 413);
    const have = await filesOf(env, token), used = have.reduce((s, f) => s + (f.size || 0), 0);
    if (have.length >= TOKEN_MAX_FILES) return api({ error: 'That’s the most files this form takes. Remove one to add another.' }, 413);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (!buf.length) return api({ error: 'That file is empty.' }, 400);
    if (buf.length > FILE_MAX) return api({ error: 'That file is bigger than ' + Math.round(FILE_MAX / 1e6) + ' MB.' }, 413);
    if (used + buf.length > TOKEN_MAX_BYTES) return api({ error: 'The files on this form add up to more than ' + Math.round(TOKEN_MAX_BYTES / 1e6) + ' MB. Remove one to add this.' }, 413);
    // one piece per statement (each under D1's 2 MB row limit); the file row goes in last, so a failed upload leaves no file
    const id = b64url(crypto.getRandomValues(new Uint8Array(12))), n = Math.ceil(buf.length / CHUNK);
    try {
      for (let i = 0; i < n; i++) await DB.prepare('INSERT INTO intake_chunks (file_id, n, data) VALUES (?1, ?2, ?3)').bind(id, i, buf.slice(i * CHUNK, (i + 1) * CHUNK).buffer).run();
      await DB.prepare('INSERT INTO intake_files (id, token, name, type, size, kind, at, chunks) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(id, token, name, type, buf.length, kind, now, n).run();
    } catch (e) { await DB.prepare('DELETE FROM intake_chunks WHERE file_id = ?1').bind(id).run().catch(() => {}); throw e; }
    return api({ ok: true, file: { id, name, type, size: buf.length, kind, at: now } });
  }
  if (action === 'remove') {
    const b = await req.json().catch(() => ({}));
    const f = await DB.prepare('SELECT id FROM intake_files WHERE id = ?1 AND token = ?2').bind(String(b.id || ''), token).first();
    if (f) await dropFile(env, f.id);
    return api({ ok: true });
  }
  // a sign-off: {what: menu|plan|golive, decision: approve|changes, name, note, ver}
  if (action === 'approve') {
    const b = await req.json().catch(() => ({}));
    const what = SIGNOFFS.includes(b.what) ? b.what : '', decision = b.decision === 'changes' ? 'changes' : b.decision === 'approve' ? 'approve' : '';
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 100), note = String(b.note || '').slice(0, 2000);
    if (!what || !decision) return api({ error: 'That sign-off couldn’t be read. Try again.' }, 400);
    if (!name) return api({ error: 'Type your name to sign off.' }, 400);
    if (decision === 'changes' && !note.trim()) return api({ error: 'Say what needs changing.' }, 400);
    const portal = jsonOr(r.portal, null);
    if (!portal || !portal[what]) return api({ error: 'There’s nothing to sign off here yet.' }, 409);
    const ap = jsonOr(r.approvals, {}) || {}, hist = Array.isArray(ap.history) ? ap.history : [];
    if (hist.length >= 200) return api({ error: 'This link has had too many sign-offs. Ask your Oolio contact for a new one.' }, 429);
    const entry = { what, decision, name, note, at: now, ver: portal[what].ver || 1 };
    ap[what] = entry; ap.history = hist.concat([entry]).slice(-40);
    await DB.prepare('UPDATE intake SET approvals = ?2, approved_at = ?3 WHERE token = ?1').bind(token, JSON.stringify(ap), now).run();
    return api({ ok: true, approvals: ap });
  }
  // the venue sends back its own version of the page layout: {name, note, layout, ver}. Kept as a revision (newest
  // REV_MAX) and logged as "asked for changes" on the plan, so the team's bell and the Setup Tracker show it.
  if (action === 'revise') {
    const b = await req.json().catch(() => ({}));
    if (b.what === 'kds') return reviseKds(b, r, token, env, now);
    if (b.what === 'menu') return reviseMenu(b, r, token, env, now);
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 100), note = String(b.note || '').slice(0, 2000), layout = cleanLayout(b.layout);
    if (!name) return api({ error: 'Type your name to send your changes.' }, 400);
    if (!layout) return api({ error: 'Your changes couldn’t be read. Try again.' }, 400);
    const portal = jsonOr(r.portal, null);
    if (!portal || !portal.plan) return api({ error: 'There’s no page layout here to change yet.' }, 409);
    const ap = jsonOr(r.approvals, {}) || {}, hist = Array.isArray(ap.history) ? ap.history : [];
    if (hist.length >= 200) return api({ error: 'This link has had too many sign-offs. Ask your Oolio contact for a new one.' }, 429);
    const ver = portal.plan.ver || 1, rev = { name, note, at: now, ver, layout };
    const revs = (jsonOr(r.revisions, []) || []).concat([rev]).slice(-REV_MAX);
    while (revs.length > 1 && JSON.stringify(revs).length > REV_BYTES) revs.shift();
    if (JSON.stringify(revs).length > REV_BYTES) return api({ error: 'That layout is too big to send.' }, 413);
    const entry = { what: 'plan', decision: 'changes', name, note: note.trim() || 'Sent back an edited page layout.', at: now, ver, rev: true };
    ap.plan = entry; ap.history = hist.concat([entry]).slice(-40);
    await DB.prepare('UPDATE intake SET approvals = ?2, approved_at = ?3, revisions = ?4 WHERE token = ?1').bind(token, JSON.stringify(ap), now, JSON.stringify(revs)).run();
    return api({ ok: true, approvals: ap, revision: rev });
  }
  return api({ error: 'Unknown address.' }, 404);
}

/* ---------- Guides: step-by-step help guides made with the Guide Recorder Chrome extension ----------
   The extension exports a guide as one web page with the pictures inside it. The Guides tab reads that page in the
   browser, shrinks each picture and sends the guide here in parts: create (an empty draft), one picture per request,
   then save (the steps, which turns the draft into a guide). Tables:
     guides      one row per guide. steps = JSON [{t: step text with **bold**, img: picture id or null}];
                 venues = JSON list of venue ids it's attached to; tags = JSON list of Setup Tracker / Training Session
                 step ids it belongs to; shared = 1: the venues it's attached to see it on their venue link
                 (/intake/<token>), and everyone = 1 as well: every venue's link shows it; kg = 1: its text is kept in the
                 knowledge graph as Menu Hauler/Guides/<title>.md; ready = 0 while it's still being uploaded.
     guide_imgs  one picture per row, each under D1's 2 MB row limit.
   Everyone signed in can read guides (they show on Setup Tracker and Training Session steps); adding and changing them
   needs the Guides tool (set on /admin) and edit access. */
const GUIDE_IMG_MAX = 1.8e6, GUIDE_IMGS = 200, GUIDE_BYTES = 60e6, GUIDE_IMG_TYPES = /^image\/(webp|jpeg|png)$/, GUIDE_DIR = 'Menu Hauler/Guides/';
const GID = /^[A-Za-z0-9_-]{16}$/;
let GTABLES = false;
async function guideTables(env) {
  if (GTABLES) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS guides (id TEXT PRIMARY KEY, title TEXT NOT NULL, intro TEXT, steps TEXT NOT NULL, venues TEXT NOT NULL DEFAULT \'[]\', tags TEXT NOT NULL DEFAULT \'[]\', shared INTEGER NOT NULL DEFAULT 0, everyone INTEGER NOT NULL DEFAULT 0, kg INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at INTEGER, updated_by TEXT, updated_at INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS guide_imgs (id TEXT PRIMARY KEY, guide TEXT NOT NULL, type TEXT, size INTEGER, at INTEGER, data BLOB)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS guide_imgs_guide ON guide_imgs (guide)'),
  ]);
  GTABLES = true;
}
const gNewId = () => b64url(crypto.getRandomValues(new Uint8Array(12)));
const gList = (a, n, len) => [...new Set((Array.isArray(a) ? a : []).map(x => String(x == null ? '' : x).trim().slice(0, len)).filter(Boolean))].slice(0, n);
function guideOut(r, full) {
  const steps = jsonOr(r.steps, []) || [];
  const o = { id: r.id, title: r.title, intro: r.intro || '', venues: jsonOr(r.venues, []), tags: jsonOr(r.tags, []), shared: !!r.shared, everyone: !!r.everyone, kg: !!r.kg,
    createdBy: r.created_by, createdAt: r.created_at, updatedBy: r.updated_by, updatedAt: r.updated_at, count: steps.length, cover: (steps.find(s => s && s.img) || {}).img || null };
  if (full) o.steps = steps;
  return o;
}
const guideImg = r => new Response(r.data instanceof ArrayBuffer ? r.data : new Uint8Array(r.data || []),
  { headers: { 'Content-Type': GUIDE_IMG_TYPES.test(r.type || '') ? r.type : 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
// keep (or drop) the guide's copy in the knowledge graph; a site note with ref guide:<id>, so the vault sync never overwrites it
async function guideKg(env, g, u, user) {
  await kgTables(env);
  const DB = env.DB, ref = 'guide:' + g.id;
  await DB.prepare("DELETE FROM kg_notes WHERE ref = ?1 AND src = 'site'").bind(ref).run();
  if (!g.kg || !g.ready) return;
  const name = String(g.title || '').replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Guide';
  let path = GUIDE_DIR + name + '.md';
  const taken = await DB.prepare('SELECT ref FROM kg_notes WHERE path = ?1').bind(path).first();
  if (taken) path = GUIDE_DIR + name + ' (' + g.id.slice(0, 6) + ').md';
  const steps = jsonOr(g.steps, []) || [];
  const md = kgNorm('---\ntype: guide\nsource: Menu Hauler\nupdated: ' + new Date(g.updated_at || Date.now()).toISOString().slice(0, 10) + '\n---\n# ' + g.title + '\n\n' +
    (g.intro ? g.intro.trim() + '\n\n' : '') + steps.map((s, i) => (i + 1) + '. ' + String(s.t || '').replace(/\s*\n+\s*/g, ' ').trim()).join('\n') +
    '\n\nWith pictures: ' + new URL('/#guides', u).href + '\n');
  await DB.prepare("INSERT INTO kg_notes (path, md, hash, src, ref, updated_at, updated_by) VALUES (?1, ?2, ?3, 'site', ?4, ?5, ?6) ON CONFLICT(path) DO NOTHING")
    .bind(path, md, await kgHash(md), ref, Date.now(), user.email).run();
}
async function guides(path, req, env, user, q, u) {
  await guideTables(env);
  const DB = env.DB, now = Date.now(), may = (!user.tools || user.tools.includes('guides')) && user.canEdit;
  if (path === 'list') {
    // drafts nobody finished uploading (a closed tab) are cleared out after a day
    if (Math.random() < 0.05) {
      const old = ((await DB.prepare('SELECT id FROM guides WHERE ready = 0 AND created_at < ?1').bind(now - 864e5).all()).results || []).map(r => r.id);
      for (const id of old) await DB.batch([DB.prepare('DELETE FROM guide_imgs WHERE guide = ?1').bind(id), DB.prepare('DELETE FROM guides WHERE id = ?1').bind(id)]);
    }
    const rows = (await DB.prepare('SELECT * FROM guides WHERE ready = 1 ORDER BY updated_at DESC LIMIT 1000').all()).results || [];
    return api({ guides: rows.map(r => guideOut(r)), canEdit: may, canKg: canKnow(user) });
  }
  if (path === 'get') {
    const r = await DB.prepare('SELECT * FROM guides WHERE id = ?1').bind(q.get('id') || '').first();
    return r ? api({ guide: guideOut(r, true) }) : api({ error: 'That guide doesn’t exist any more.' }, 404);
  }
  if (path === 'img') {
    const r = await DB.prepare('SELECT type, data FROM guide_imgs WHERE id = ?1').bind(q.get('id') || '').first();
    return r ? guideImg(r) : api({ error: 'That picture is no longer there.' }, 404);
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (!may) return api({ error: user.canEdit ? 'Guides aren’t turned on for your account. Ask an admin.' : 'Your access is view-only, so you can’t add or change guides.' }, 403);
  // one picture: the body is the image, ?guide=<id>
  if (path === 'upload') {
    const id = q.get('guide') || '', type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!GID.test(id) || !(await DB.prepare('SELECT id FROM guides WHERE id = ?1').bind(id).first())) return api({ error: 'That guide doesn’t exist any more.' }, 404);
    if (!GUIDE_IMG_TYPES.test(type)) return api({ error: 'Guide pictures must be WebP, JPEG or PNG.' }, 415);
    if (+(req.headers.get('Content-Length') || 0) > GUIDE_IMG_MAX) return api({ error: 'That picture is too big.' }, 413);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (!buf.length) return api({ error: 'That picture is empty.' }, 400);
    if (buf.length > GUIDE_IMG_MAX) return api({ error: 'That picture is too big.' }, 413);
    const have = await DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM guide_imgs WHERE guide = ?1').bind(id).first();
    if (have.n >= GUIDE_IMGS) return api({ error: 'A guide can have up to ' + GUIDE_IMGS + ' pictures.' }, 413);
    if (have.bytes + buf.length > GUIDE_BYTES) return api({ error: 'This guide’s pictures add up to more than ' + GUIDE_BYTES / 1e6 + ' MB.' }, 413);
    const img = gNewId();
    await DB.prepare('INSERT INTO guide_imgs (id, guide, type, size, at, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(img, id, type, buf.length, now, buf.buffer).run();
    return api({ ok: true, id: img });
  }
  const b = await req.json().catch(() => ({}));
  if (path === 'create') {
    const id = gNewId(), title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Untitled guide';
    await DB.prepare("INSERT INTO guides (id, title, steps, created_by, created_at, updated_by, updated_at) VALUES (?1, ?2, '[]', ?3, ?4, ?3, ?4)").bind(id, title, user.email, now).run();
    return api({ ok: true, id });
  }
  if (path === 'save') {
    const id = String(b.id || ''), r = await DB.prepare('SELECT * FROM guides WHERE id = ?1').bind(id).first();
    if (!r) return api({ error: 'That guide doesn’t exist any more.' }, 404);
    const pics = new Set(((await DB.prepare('SELECT id FROM guide_imgs WHERE guide = ?1').bind(id).all()).results || []).map(x => x.id));
    const steps = b.steps === undefined ? jsonOr(r.steps, []) : (Array.isArray(b.steps) ? b.steps : []).slice(0, GUIDE_IMGS)
      .map(s => ({ t: String((s && s.t) || '').replace(/\r\n?/g, '\n').slice(0, 4000), img: s && pics.has(s.img) ? s.img : null })).filter(s => s.t.trim() || s.img);
    if (!steps.length) return api({ error: 'A guide needs at least one step.' }, 400);
    const has = k => b[k] !== undefined, flag = (k, cur) => has(k) ? (b[k] ? 1 : 0) : cur;
    const g = Object.assign({}, r, {
      title: has('title') ? String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Untitled guide' : r.title,
      intro: has('intro') ? String(b.intro || '').replace(/\r\n?/g, '\n').trim().slice(0, 3000) : r.intro,
      steps: JSON.stringify(steps), venues: has('venues') ? JSON.stringify(gList(b.venues, 500, 200)) : r.venues, tags: has('tags') ? JSON.stringify(gList(b.tags, 300, 60)) : r.tags,
      shared: flag('shared', r.shared), everyone: flag('everyone', r.everyone), kg: canKnow(user) ? flag('kg', r.kg) : r.kg, ready: 1, updated_by: user.email, updated_at: now });
    await DB.batch([
      DB.prepare('UPDATE guides SET title = ?2, intro = ?3, steps = ?4, venues = ?5, tags = ?6, shared = ?7, everyone = ?8, kg = ?9, ready = 1, updated_by = ?10, updated_at = ?11 WHERE id = ?1')
        .bind(id, g.title, g.intro, g.steps, g.venues, g.tags, g.shared, g.everyone, g.kg, user.email, now),
      // pictures no step uses any more (a deleted step) go
      DB.prepare('DELETE FROM guide_imgs WHERE guide = ?1 AND id NOT IN (SELECT value FROM json_each(?2))').bind(id, JSON.stringify(steps.map(s => s.img).filter(Boolean))),
    ].concat(r.ready ? [] : [log(env, user.email, 'admin', 'Added the guide “' + g.title + '”')]));
    if (g.kg || r.kg) await guideKg(env, g, u, user);
    return api({ ok: true, guide: guideOut(g, true) });
  }
  if (path === 'delete') {
    const id = String(b.id || ''), r = await DB.prepare('SELECT title, ready FROM guides WHERE id = ?1').bind(id).first();
    if (!r) return api({ ok: true });
    await DB.batch([DB.prepare('DELETE FROM guide_imgs WHERE guide = ?1').bind(id), DB.prepare('DELETE FROM guides WHERE id = ?1').bind(id)]
      .concat(r.ready ? [log(env, user.email, 'admin', 'Deleted the guide “' + r.title + '”')] : []));
    await guideKg(env, { id, kg: 0 }, u, user);
    return api({ ok: true });
  }
  return api({ error: 'Unknown address.' }, 404);
}
// what a venue's link shows: guides shared with this venue, or with every venue
const VENUE_GUIDES = 'g.ready = 1 AND g.shared = 1 AND (g.everyone = 1 OR EXISTS (SELECT 1 FROM json_each(g.venues) WHERE value = ?1))';
async function guidesForVenue(env, venue) {
  await guideTables(env);
  const rows = (await env.DB.prepare('SELECT g.id, g.title, g.intro, g.steps, g.updated_at FROM guides g WHERE ' + VENUE_GUIDES + ' ORDER BY g.title LIMIT 100').bind(venue).all()).results || [];
  return rows.map(r => ({ id: r.id, title: r.title, intro: r.intro || '', at: r.updated_at, steps: jsonOr(r.steps, []) }));
}

/* ---------- download a page, PDF, feed or picture for the page ---------- */
async function fetchFor(q, env) {
  let target = q.get('url') || '';
  if (!/^https?:\/\/[^/]+\.[^/]+/i.test(target)) return api({ error: 'Not a web address.' }, 400);
  // ABN Lookup: the team's GUID is added here, so nobody needs their own
  if (/^https:\/\/abr\.business\.gov\.au\//i.test(target) && env.ABR_GUID) { const t = new URL(target); if (!t.searchParams.get('guid') || t.searchParams.get('guid') === 'server') t.searchParams.set('guid', env.ABR_GUID); target = t.href; }
  const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-AU,en;q=0.9' } });
  const len = +(r.headers.get('content-length') || 0);
  if (len > 20e6) return api({ error: 'That file is too big.' }, 413);
  // the proxied body is never trusted: force download, never let the browser render or sniff it as HTML on our origin
  const h = new Headers({ 'Content-Type': r.headers.get('content-type') || 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'X-Final-Url': r.url, 'X-Status': String(r.status), 'Cache-Control': 'no-store' });
  return new Response(r.body, { status: r.ok ? 200 : 502, headers: h });
}

/* ---------- the Menu Hauler server (server/README.md), reached through its Cloudflare Tunnel ----------
   Its gateway only answers requests carrying SERVER_KEY, so the pages go through here and never see the key.
     /api/server/scrape  {url}            the menu scraper (menu-scraper/), without its own Claude: the page sends what it
                                          finds to /api/claude, so the website's limits, cache and log still apply
     /api/server/ocr     picture bytes    text and positions from RapidOCR, for the converter's second opinion */
function serverOn(env) { return !!(env.SERVER_URL && env.SERVER_KEY); }
const OCR_MAX = 12e6;
async function server(path, req, env) {
  if (!serverOn(env)) return api({ error: 'The Menu Hauler server isn’t set up on the website.', code: 'server_not_connected' }, 503);
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  // X-MH-Key is checked by the VM's gateway, X-API-Key by the scraper itself when it runs on Cloud Run
  const base = env.SERVER_URL.replace(/\/+$/, ''), key = { 'X-MH-Key': env.SERVER_KEY, 'X-API-Key': env.SERVER_KEY };
  let r;
  try {
    if (path === 'scrape') {
      const b = await req.json().catch(() => ({})), url = String(b.url || '');
      if (!/^https?:\/\/[^/]+\.[^/]+/i.test(url)) return api({ error: 'Not a web address.' }, 400);
      r = await fetch(base + '/v1/menu', { method: 'POST', signal: AbortSignal.timeout(150e3), headers: Object.assign({ 'Content-Type': 'application/json' }, key),
        body: JSON.stringify({ url, use_ai: false, include_markdown: true, max_pages: 4 }) });
    } else if (path === 'ocr') {
      const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!CLAUDE_IMG.test(type)) return api({ error: 'OCR takes JPG, PNG, WebP or GIF pictures.' }, 415);
      if (+(req.headers.get('Content-Length') || 0) > OCR_MAX) return api({ error: 'That picture is too big for OCR.' }, 413);
      r = await fetch(base + '/v1/ocr', { method: 'POST', signal: AbortSignal.timeout(120e3), headers: Object.assign({ 'Content-Type': type }, key), body: req.body });
    } else return api({ error: 'Unknown address.' }, 404);
  } catch (e) { return api({ error: 'The Menu Hauler server didn’t answer in time.', code: 'unavailable' }, 504); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) {
    const month = new Date().toISOString().slice(0, 7);
    await env.DB.prepare('INSERT INTO usage (month, kind, amount) VALUES (?1, ?2, 1) ON CONFLICT(month, kind) DO UPDATE SET amount = amount + 1').bind(month, 'server-' + path).run().catch(() => {});
  }
  return api(r.ok ? j : { error: (j && (j.message || (typeof j.detail === 'string' && j.detail))) || 'The Menu Hauler server answered ' + r.status + '.', code: r.status === 401 ? 'unavailable' : 'tool_error' }, r.ok ? 200 : 502);
}

/* ---------- bug / error reports (the converter's "Report a bug / error" button) ----------
   People can't change the converter themselves: they describe what's wrong and the owner decides. Each report is kept
   in D1 (table reports, REPORT_DAYS) with what the converter produced for the items named, so it can feed the next
   retrain, then emailed to the OWNER (reply-to the person who sent it) and shown in the owner's bell on the site. */
const REPORT_DAYS = 180, REPORTS_PER_HOUR = 10;
const REPORT_KINDS = ['Wrong or missing item', 'Wrong price', 'Wrong category or reporting group', 'Wrong size or variant', 'Wrong modifier group', 'Wrong printer', 'The page broke or showed an error', 'Something else'];
let RTABLES = false;
async function reportTables(env) {
  if (RTABLES) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, email TEXT NOT NULL, name TEXT, tool TEXT, kind TEXT, items TEXT, what TEXT, want TEXT, context TEXT, mailed INTEGER NOT NULL DEFAULT 0, seen_at INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS reports_at ON reports (at)'),
  ]);
  RTABLES = true;
}
const hesc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const reportOut = r => { let context = null; try { context = r.context ? JSON.parse(r.context) : null; } catch (e) { }
  return { id: r.id, at: r.at, email: r.email, name: r.name || nameOf(r.email), tool: r.tool, kind: r.kind, items: r.items || '', what: r.what || '', want: r.want || '', context, mailed: !!r.mailed, unseen: !r.seen_at }; };
async function mailReport(env, rep) {
  if (!env.RESEND_KEY) return false;
  const c = rep.context || {}, rows = Array.isArray(c.rows) ? c.rows : [];
  const line = (k, v) => v ? '<tr><td style="padding:4px 12px 4px 0;color:#777;vertical-align:top">' + hesc(k) + '</td><td style="padding:4px 0;white-space:pre-wrap">' + hesc(v) + '</td></tr>' : '';
  const html = '<h2 style="margin:0 0 8px">' + hesc(rep.kind) + '</h2><table style="border-collapse:collapse;font:14px sans-serif">' +
    line('From', rep.name + ' <' + rep.email + '>') + line('Tool', rep.tool) + line('Venue', c.venue) + line('Item(s)', rep.items) +
    line('What happened', rep.what) + line('What it should be', rep.want) + line('Files', (c.files || []).join(', ')) + line('Converter said', c.stats) +
    line('Page errors', (c.errors || []).join('\n')) + line('Browser', c.ua) + '</table>' +
    (rows.length && Array.isArray(c.head) ? '<p style="margin:16px 0 4px"><b>What the converter produced for those items</b></p><table style="border-collapse:collapse;font:12px sans-serif" border="1" cellpadding="4">' +
      '<tr>' + c.head.map(h => '<th>' + hesc(h) + '</th>').join('') + '</tr>' + rows.slice(0, 30).map(r => '<tr>' + r.map(x => '<td>' + hesc(x) + '</td>').join('') + '</tr>').join('') + '</table>' : '') +
    '<p style="color:#777;margin-top:16px">Report #' + rep.id + ' · also in the bell on <a href="https://menuhauler.com/#converter">menuhauler.com</a>. Reply to this email to answer ' + hesc(rep.name) + '.</p>';
  const text = rep.kind + '\n\nFrom: ' + rep.name + ' <' + rep.email + '>\nTool: ' + rep.tool + (c.venue ? '\nVenue: ' + c.venue : '') + (rep.items ? '\nItem(s): ' + rep.items : '') +
    '\n\nWhat happened:\n' + rep.what + (rep.want ? '\n\nWhat it should be:\n' + rep.want : '') + (c.files && c.files.length ? '\n\nFiles: ' + c.files.join(', ') : '') + '\n\nReport #' + rep.id;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'Menu Hauler <login@menuhauler.com>', to: [OWNER], reply_to: rep.email,
      subject: 'Menu Hauler report: ' + rep.kind + (rep.items ? ' (' + rep.items.slice(0, 60) + ')' : ''), text, html }),
  }).catch(() => null);
  return !!(r && r.ok);
}
async function reports(path, req, env, user) {
  await reportTables(env);
  const DB = env.DB, now = Date.now();
  // anyone signed in may send one (view-only people too: a report changes nothing)
  if (path === '' || path === 'send') {
    if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
    const b = await req.json().catch(() => ({}));
    const s = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);
    const kind = REPORT_KINDS.includes(b.kind) ? b.kind : 'Something else', what = s(b.what, 4000), want = s(b.want, 4000), items = s(b.items, 500), tool = s(b.tool, 40) || 'converter';
    if (what.length < 5) return api({ error: 'Say what went wrong (a sentence is fine).' }, 400);
    let context = '';
    try { context = b.context ? JSON.stringify(b.context) : ''; } catch (e) { }
    if (context.length > 40000) context = JSON.stringify({ ...b.context, rows: [], note: 'rows left out (too big)' }).slice(0, 40000);
    const recent = await DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE email = ?1 AND at > ?2').bind(user.email, now - 3600e3).first();
    if (recent && recent.n >= REPORTS_PER_HOUR) return api({ error: 'You’ve sent a lot of reports this hour. Try again later, or add to one you already sent by replying to it.' }, 429);
    const row = await DB.prepare('INSERT INTO reports (at, email, name, tool, kind, items, what, want, context) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING id')
      .bind(now, user.email, user.name, tool, kind, items, what, want, context || null).first();
    const rep = { id: row.id, email: user.email, name: user.name, tool, kind, items, what, want, context: context ? JSON.parse(context) : null };
    const mailed = await mailReport(env, rep);
    await DB.batch([DB.prepare('UPDATE reports SET mailed = ?2 WHERE id = ?1').bind(row.id, mailed ? 1 : 0), log(env, user.email, 'report', kind + (items ? ': ' + items : '')),
      DB.prepare('DELETE FROM reports WHERE at < ?1').bind(now - REPORT_DAYS * 864e5)]);
    return api({ ok: true, id: row.id, mailed });
  }
  // the owner's side: the bell's list, and marking them read
  if (user.role !== 'owner') return api({ error: 'Only the owner sees reports.' }, 403);
  if (path === 'inbox') {
    const rows = (await DB.prepare('SELECT * FROM reports WHERE at > ?1 ORDER BY at DESC LIMIT 50').bind(now - REPORT_DAYS * 864e5).all()).results || [];
    return api({ now, items: rows.map(reportOut) });
  }
  if (path === 'seen') {
    if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
    const b = await req.json().catch(() => ({}));
    if (b.all) await DB.prepare('UPDATE reports SET seen_at = ?1 WHERE seen_at IS NULL').bind(now).run();
    else await DB.prepare('UPDATE reports SET seen_at = ?2 WHERE id = ?1').bind(+b.id || 0, now).run();
    return api({ ok: true });
  }
  return api({ error: 'Unknown address.' }, 404);
}

// baseline security headers added to every response (set here, not in Cloudflare, so they ship with the code)
const SEC = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  // deliberately no script-src/default-src: the tool pages rely on inline scripts (and a cdnjs srcdoc frame).
  // frame-ancestors stops cross-origin clickjacking; base-uri/object-src block two injection vectors.
  'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
};
function harden(res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SEC)) if (!h.has(k)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
export default {
  async fetch(req, env) {
    return harden(await handle(req, env));
  },
};
async function handle(req, env) {
    const u = new URL(req.url), p = u.searchParams;
    // www.menuhauler.com -> menuhauler.com
    if (u.hostname.startsWith('www.')) { u.hostname = u.hostname.slice(4); return Response.redirect(u.href, 301); }
    try {
      /* ----- sign-in ----- */
      if (u.pathname === '/auth/start' && req.method === 'POST') return authStart(req, env);
      if (u.pathname === '/auth/verify' && req.method === 'POST') return authVerify(req, env, u);
      if (u.pathname === '/auth/logout') return authLogout(req, env, u);
      if (u.pathname === '/login' && (await sessionUser(req, env))) return Response.redirect(new URL(safeNext(p.get('next')), u).href, 302);

      /* ----- the customer intake form's API: the link is the key, no sign-in ----- */
      if (u.pathname.startsWith('/api/public/intake/')) return intakePublic(u.pathname.slice('/api/public/intake/'.length), req, env);
      // the form itself: /intake/<token> is served the page public/intake.html
      if (u.pathname.startsWith('/intake/') && env.ASSETS) return env.ASSETS.fetch(new Request(new URL('/intake', u), req));

      /* ----- pushes from Claude's skills (PUSH_KEY, not a sign-in): the customer link's preview pack and settings ----- */
      if (u.pathname.startsWith('/api/push/')) return pushApi(u.pathname.slice(10), req, env, u, p);

      /* ----- the website's API: signed-in people only ----- */
      if (u.pathname.startsWith('/api/')) {
        const user = await sessionUser(req, env);
        if (!user) return api({ error: 'You’re signed out. Reload the page to sign in again.', code: 'not_granted' }, 401);
        // only this site's own pages may change records
        const origin = req.headers.get('Origin');
        if (req.method === 'POST' && origin && new URL(origin).host !== u.host) return api({ error: 'Not allowed from another site.' }, 403);
        const route = u.pathname.slice(5);
        if (route === 'me') {
          const ss = await claudeSettings(env), cs = claudeState(env, ss, user);
          return api({ email: user.email, name: user.name, version: VERSION, role: user.role, tools: user.tools, canEdit: user.canEdit, firecrawl: user.firecrawl, admin: isAdmin(user),
            claude: cs.ok, photoReader: ss.photoReader, claudeLimits: cs.ok ? { maxImages: CLAUDE_HARD.maxImages, maxPromptChars: CLAUDE_HARD.maxPromptChars } : null,
            scraper: serverOn(env), ocr: serverOn(env), planner: canPlan(user), knowledge: canKnow(user), kgSync: canSyncKg(user) });
        }
        if (route.startsWith('kg/')) return canKnow(user) ? kg(route.slice(3), req, env, user, p) : api({ error: 'The knowledge graph isn’t available on your account.' }, 403);
        if (route === 'planner' || route.startsWith('planner/')) return canPlan(user) ? planner(route.slice(8), req, env, user, p) : api({ error: 'The Page Planner isn’t available on your account.' }, 403);
        if (route.startsWith('server/')) return server(route.slice(7), req, env);
        if (route === 'claude') return req.method === 'POST' ? claude(req, env, user) : api({ error: 'Use POST.' }, 405);
        if (route === 'seen' && req.method === 'POST') return seen(req, env, user);
        if (route === 'account' || route.startsWith('account/')) return account(route.slice(8), req, env, user);
        if (route.startsWith('admin/')) return isAdmin(user) ? admin(route.slice(6), req, env, user, p) : api({ error: 'Only admins can do that.' }, 403);
        if (route.startsWith('db/')) return db(route.slice(3), req, env, user, p);
        if (route === 'fc') {
          if (!user.firecrawl) return api({ error: 'Firecrawl is turned off for your account, so web pages are read without it. Ask an admin if you need it.', code: 'rate_limited' }, 403);
          return firecrawl(req, env);
        }
        if (route === 'fetch') return fetchFor(p, env);
        if (route.startsWith('intake/')) return intakeStaff(route.slice(7), req, env, user, p, u);
        if (route === 'report' || route.startsWith('report/')) return reports(route.slice(7), req, env, user);
        if (route.startsWith('guides/')) return guides(route.slice(7), req, env, user, p, u);
        return api({ error: 'Unknown address.' }, 404);
      }

      /* ----- the original relay: the token, or a signed-in person ----- */
      if (RELAY.has(u.pathname)) {
        if (!(env.RELAY_TOKEN && p.get('t') === env.RELAY_TOKEN) && !(await sessionUser(req, env))) return out({ error: 'Wrong or missing relay token.' }, 403);
        if (u.pathname === '/ping') return out({ ok: true, google: !!env.GOOGLE_KEY, version: VERSION });

        if (u.pathname === '/place') {
          const q = (p.get('q') || '').slice(0, 200);
          if (!q) return out({ error: 'No search text.' }, 400);
          if (!env.GOOGLE_KEY) return out({ error: 'GOOGLE_KEY is not set on the relay.' }, 500);
          const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_KEY, 'X-Goog-FieldMask': FIELDS },
            body: JSON.stringify({ textQuery: q, regionCode: 'AU', languageCode: 'en', pageSize: 5 }),
          });
          const j = await r.json();
          return out(r.ok ? { places: j.places || [] } : { error: (j.error && j.error.message) || 'Google error ' + r.status }, r.ok ? 200 : 502);
        }

        if (u.pathname === '/page') {
          const target = p.get('url') || '';
          if (!/^https?:\/\/[^/]+\.[^/]+/i.test(target)) return out({ error: 'Not a web address.' }, 400);
          const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-AU,en;q=0.9' } });
          const type = r.headers.get('content-type') || '';
          if (!/html|text\/plain/i.test(type)) return out({ url: r.url, status: r.status, type, html: '' });
          let html = await r.text();
          html = html.replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<svg[\s\S]*?<\/svg>/gi, '')
            .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, a, body) => /\bsrc=|ld\+json/i.test(a) ? m : '<script' + a + '></script>')
            .replace(/\s{2,}/g, ' ');
          return out({ url: r.url, status: r.status, type, html: html.slice(0, 300000) });
        }

        if (u.pathname === '/search') {
          const q = (p.get('q') || '').slice(0, 300);
          if (!q) return out({ error: 'No search text.' }, 400);
          const r = await fetch('https://html.duckduckgo.com/html/?kl=au-en&q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, 'Accept-Language': 'en-AU,en;q=0.9' } });
          const h = await r.text(), results = [], re = /<a([^>]*\bresult__a\b[^>]*)>([\s\S]*?)<\/a>/g;
          let m;
          while ((m = re.exec(h)) && results.length < 15) {
            const href = (m[1].match(/href="([^"]+)"/) || [])[1] || '';
            const ud = href.match(/[?&]uddg=([^&]+)/);
            const url = ud ? decodeURIComponent(ud[1]) : href.replace(/&amp;/g, '&');
            if (/^https?:/.test(url)) results.push({ url, title: m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").trim() });
          }
          return out({ results, blocked: !results.length && /anomaly|captcha/i.test(h) });
        }
      }
    } catch (e) {
      return (u.pathname.startsWith('/api/') ? api : out)({ error: String((e && e.message) || e) }, 500);
    }
    /* ----- everything else: the website's files, behind the sign-in except the public pages ----- */
    const viewer = PUBLIC(u.pathname) ? null : await sessionUser(req, env).catch(() => null);
    if (!PUBLIC(u.pathname) && !viewer) {
      if ((req.headers.get('Accept') || '').includes('text/html')) return Response.redirect(new URL('/login?next=' + encodeURIComponent(u.pathname + u.search), u).href, 302);
      return new Response('Sign in first.', { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    // the admin page (public/admin.html) is for the owner and admins only
    if (/^\/admin(\.html)?\/?$/.test(u.pathname)) {
      if (!isAdmin(viewer)) return new Response('<!DOCTYPE html><meta charset="utf-8"><title>Not allowed · Menu Hauler</title><p style="font:16px system-ui;padding:24px">Only admins can open this page. <a href="/">Back to Menu Hauler</a></p>', { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
      // passed through as asked: the asset server serves admin.html at /admin and redirects /admin.html to /admin
      // (asking it for /admin.html when /admin was opened made a redirect loop)
    }
    // the Page Planner (public/planner.html) is for the PLANNER accounts only
    if (/^\/planner(\.html)?\/?$/.test(u.pathname) && !canPlan(viewer))
      return new Response('<!DOCTYPE html><meta charset="utf-8"><title>Not allowed · Menu Hauler</title><p style="font:16px system-ui;padding:24px">This page isn’t available on your account. <a href="/">Back to Menu Hauler</a></p>', { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    // the knowledge graph (public/knowledge.html): the PLANNER accounts and people the owner has ticked
    if (/^\/knowledge(\.html)?\/?$/.test(u.pathname) && !canKnow(viewer))
      return new Response('<!DOCTYPE html><meta charset="utf-8"><title>Not allowed · Menu Hauler</title><p style="font:16px system-ui;padding:24px">This page isn’t available on your account. <a href="/">Back to Menu Hauler</a></p>', { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    // customer previews (public/preview/<private folder>/): open to anyone with the link, never listed by search engines
    if ((u.pathname.startsWith('/preview/') || u.pathname.startsWith('/kit/')) && env.ASSETS) {
      const r = await env.ASSETS.fetch(req), h = new Headers(r.headers);
      h.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    }
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return out({ error: 'Unknown address.' }, 404);
}

/* ---------- Page Planner: saved POS page plans, private to the PLANNER accounts (not in the shared docs table) ---------- */
const PLAN_MAX = 1500000;
async function planner(path, req, env, user, q) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS planner_plans (id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT)').run();
  if (path === 'list') {
    const r = await env.DB.prepare('SELECT id, name, updated_at, updated_by FROM planner_plans ORDER BY updated_at DESC LIMIT 500').all();
    return api({ plans: r.results || [] });
  }
  if (path === 'get') {
    const r = await env.DB.prepare('SELECT data FROM planner_plans WHERE id = ?1').bind(q.get('id') || '').first();
    return r ? api({ plan: JSON.parse(r.data) }) : api({ error: 'That plan doesn’t exist any more.' }, 404);
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  const b = await req.json().catch(() => null);
  if (!b) return api({ error: 'Bad request.' }, 400);
  if (path === 'save') {
    const id = ID.test(b.id || '') ? b.id : crypto.randomUUID();
    const name = String(b.name || 'Untitled').slice(0, 200);
    const data = JSON.stringify({ id, name, settings: b.settings, source: b.source, pages: b.pages });
    if (data.length > PLAN_MAX) return api({ error: 'This plan is too big to save (' + Math.round(data.length / 1e6 * 10) / 10 + ' MB, limit 1.5 MB).' }, 413);
    await env.DB.prepare('INSERT INTO planner_plans (id, name, data, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET name = ?2, data = ?3, updated_at = ?4, updated_by = ?5')
      .bind(id, name, data, Date.now(), user.email).run();
    return api({ ok: true, id });
  }
  if (path === 'delete') {
    await env.DB.prepare('DELETE FROM planner_plans WHERE id = ?1').bind(String(b.id || '')).run();
    return api({ ok: true });
  }
  return api({ error: 'Unknown address.' }, 404);
}

/* ---------- the knowledge graph: the owner's Obsidian vault, plus one note per venue written from Setup Tracker ----------
   D1 table kg_notes, one row per note (path = where it lives in the vault, e.g. "Clients/AD Bakery.md"):
     src 'vault' = uploaded from the vault by the PLANNER accounts (the /knowledge page, or the hourly sync task on their PC)
     src 'web'   = edited (or created) on the website, waiting for the vault to take it: /api/kg/save, then /api/kg/ack once written
     src 'site'  = written here from the venue records, under Menu Hauler/Venues/ (ref 'org:<venue id>'), pulled into the vault
   hash = SHA-256 of the text with LF line endings, so the page and the sync task can tell what changed.
   Venue notes are rewritten after every venue or organisation save (kgAfterSave) and before every read (kgRefresh). */
const KG_DIR = 'Menu Hauler/Venues/', KG_INDEX = KG_DIR + 'Menu Hauler Venues.md';
const KG_NOTE_MAX = 400000, KG_PUSH_MAX = 1800000, KG_PUSH_NOTES = 60;
const KG_PATH = /^(?![\/ ])(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\:*?"<>|\u0000-\u001f]{1,300}\.md$/;
const kgNorm = s => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
const kgHash = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
let KG_TABLES = false;
async function kgTables(env) {
  if (KG_TABLES) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS kg_notes (path TEXT PRIMARY KEY, md TEXT NOT NULL, hash TEXT NOT NULL, src TEXT NOT NULL, ref TEXT, updated_at INTEGER NOT NULL, updated_by TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS kg_notes_src ON kg_notes (src, path)'),
    // the shared records table already exists on the live database; this only matters for a fresh one
    env.DB.prepare('CREATE TABLE IF NOT EXISTS docs (coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT, PRIMARY KEY (coll, id))'),
  ]);
  KG_TABLES = true;
}
async function kg(path, req, env, user, q) {
  await kgTables(env);
  const DB = env.DB;
  if (path === 'list' || path === 'index') {
    await kgRefresh(env);
    const src = ['site', 'vault', 'web'].includes(q.get('src')) ? q.get('src') : '';
    const cols = path === 'list' ? 'path, md, hash, src, ref, updated_at' : 'path, hash, src, ref, updated_at';
    const st = src ? DB.prepare('SELECT ' + cols + ' FROM kg_notes WHERE src = ?1 ORDER BY path').bind(src) : DB.prepare('SELECT ' + cols + ' FROM kg_notes ORDER BY path');
    const rows = (await st.all()).results || [];
    return api({ now: Date.now(), sync: canSyncKg(user), venueDir: KG_DIR, notes: rows.map(r => ({ path: r.path, md: r.md, hash: r.hash, src: r.src, ref: r.ref, at: r.updated_at })) });
  }
  if (path === 'note') {
    const row = await DB.prepare('SELECT path, md, hash, src, updated_at, updated_by FROM kg_notes WHERE path = ?1').bind(String(q.get('path') || '')).first();
    return api(row ? { found: true, canEdit: canSyncKg(user) && row.src !== 'site', path: row.path, md: row.md, hash: row.hash, src: row.src, at: row.updated_at, by: row.updated_by } : { found: false, canEdit: canSyncKg(user) });
  }
  if (req.method !== 'POST') return api({ error: 'Use POST.' }, 405);
  if (!canSyncKg(user)) return api({ error: 'Only the vault’s owner can change the knowledge graph.' }, 403);
  const b = await req.json().catch(() => null);
  if (!b) return api({ error: 'Bad request.' }, 400);
  if (path === 'push') {
    const notes = Array.isArray(b.notes) ? b.notes : [], gone = Array.isArray(b.remove) ? b.remove : [];
    if (notes.length > KG_PUSH_NOTES || gone.length > 2000) return api({ error: 'Too many notes in one go.' }, 413);
    const now = Date.now(), st = [], skipped = [];
    let total = 0;
    for (const n of notes) {
      const p = String((n && n.path) || ''), md = kgNorm(n && n.md);
      if (!KG_PATH.test(p) || p.startsWith(KG_DIR) || md.length > KG_NOTE_MAX) { skipped.push(p); continue; }
      if ((total += md.length) > KG_PUSH_MAX) return api({ error: 'Too much in one go: send fewer notes at a time.' }, 413);
      st.push(DB.prepare("INSERT INTO kg_notes (path, md, hash, src, ref, updated_at, updated_by) VALUES (?1, ?2, ?3, 'vault', NULL, ?4, ?5) " +
        "ON CONFLICT(path) DO UPDATE SET md = ?2, hash = ?3, updated_at = ?4, updated_by = ?5 WHERE kg_notes.src = 'vault'").bind(p, md, await kgHash(md), now, user.email));
    }
    for (const p of gone) if (typeof p === 'string' && !p.startsWith(KG_DIR)) st.push(DB.prepare("DELETE FROM kg_notes WHERE path = ?1 AND src = 'vault'").bind(p));
    if (st.length) await DB.batch(st);
    return api({ ok: true, saved: notes.length - skipped.length, removed: gone.length, skipped });
  }
  // an edit made on the website: src 'web' until the vault has it (ref = 'base:<hash of the text it was edited from>'), so a push from the PC can't overwrite it
  if (path === 'save') {
    const p = String(b.path || ''), md = kgNorm(b.md), base = String(b.base || '');
    if (!KG_PATH.test(p) || p.startsWith(KG_DIR)) return api({ error: 'That note can’t be edited here.' }, 400);
    if (md.length > KG_NOTE_MAX) return api({ error: 'That note is too long.' }, 413);
    const cur = await DB.prepare('SELECT hash, src, ref FROM kg_notes WHERE path = ?1').bind(p).first();
    if (cur && cur.src === 'site') return api({ error: 'Venue notes are written from Setup Tracker, edit the venue there.' }, 403);
    if (cur && !base) return api({ error: 'A note with that name already exists.', code: 'exists' }, 409);
    if (cur && cur.hash !== base) return api({ error: 'This note changed since you opened it. Reload it and try again.', code: 'changed' }, 409);
    if (!cur && base) return api({ error: 'This note no longer exists.', code: 'changed' }, 409);
    const h = await kgHash(md);
    // keep the text the vault last had as the base, if an earlier edit hasn't reached the vault yet
    const ref = cur && cur.src === 'web' ? cur.ref : 'base:' + (cur ? cur.hash : '');
    await DB.prepare("INSERT INTO kg_notes (path, md, hash, src, ref, updated_at, updated_by) VALUES (?1, ?2, ?3, 'web', ?4, ?5, ?6) " +
      "ON CONFLICT(path) DO UPDATE SET md = ?2, hash = ?3, src = 'web', ref = ?4, updated_at = ?5, updated_by = ?6 WHERE kg_notes.src IN ('vault', 'web')").bind(p, md, h, ref, Date.now(), user.email).run();
    return api({ ok: true, hash: h });
  }
  // the vault has written a website edit: hand the note back to the vault
  if (path === 'ack') {
    const st = [];
    for (const n of (Array.isArray(b.notes) ? b.notes : []).slice(0, 200))
      st.push(DB.prepare("UPDATE kg_notes SET src = 'vault', ref = NULL WHERE path = ?1 AND src = 'web' AND hash = ?2").bind(String(n.path || ''), String(n.hash || '')));
    if (st.length) await DB.batch(st);
    return api({ ok: true });
  }
  if (path === 'rebuild') { await kgRefresh(env, true); return api({ ok: true }); }
  return api({ error: 'Unknown address.' }, 404);
}
// after a venue or organisation is saved or deleted: bring its note up to date (never stops the save itself)
async function kgAfterSave(env, coll) {
  if (coll !== 'orgs' && coll !== 'groups') return;
  try { await kgTables(env); await kgRefresh(env); } catch (e) { /* caught up on the next read */ }
}
// rewrite the notes of venues changed since the last run (all = every venue), plus the venues index
async function kgRefresh(env, all) {
  const DB = env.DB, now = Date.now();
  // kg_at = {t: the newest save handled, k: the records saved at exactly t}, so two saves in the same millisecond can't hide one
  let seen = { t: 0, k: [] };
  if (!all) try { seen = Object.assign(seen, JSON.parse(((await DB.prepare("SELECT value FROM settings WHERE key = 'kg_at'").first()) || {}).value || '{}')); } catch (e) { }
  const mark = +seen.t || 0, atMark = new Set(seen.k || []);
  const [changedR, listR, siteR] = await DB.batch([
    DB.prepare("SELECT coll, id, updated_at FROM docs WHERE coll IN ('orgs', 'groups') AND updated_at >= ?1").bind(mark),
    DB.prepare("SELECT id, json_extract(data, '$.name') AS name, json_extract(data, '$.group') AS grp FROM docs WHERE coll = 'orgs'"),
    DB.prepare("SELECT path, ref, hash FROM kg_notes WHERE src = 'site'"),
  ]);
  const changed = (changedR.results || []).filter(r => r.updated_at > mark || !atMark.has(r.coll + '/' + r.id)), list = listR.results || [], site = siteR.results || [];
  const live = new Set(list.map(r => r.id)), byRef = new Map(site.filter(r => r.ref).map(r => [r.ref, r]));
  const gone = site.filter(r => r.ref && r.ref.startsWith('org:') && !live.has(r.ref.slice(4)));
  if (mark && !changed.length && !gone.length) return;
  // which venues to rewrite: the changed ones, every venue in a changed organisation, and the other venues in their organisations
  let ids;
  if (!mark) ids = new Set(live);
  else {
    const grpOf = new Map(list.map(r => [r.id, r.grp])), touched = new Set(changed.filter(r => r.coll === 'groups').map(r => r.id));
    ids = new Set(changed.filter(r => r.coll === 'orgs' && live.has(r.id)).map(r => r.id));
    for (const id of ids) if (grpOf.get(id)) touched.add(grpOf.get(id));
    for (const r of list) if (r.grp && touched.has(r.grp)) ids.add(r.id);
  }
  const [orgsR, groupsR, clientsR] = await DB.batch([
    DB.prepare("SELECT id, data, updated_at, updated_by FROM docs WHERE coll = 'orgs'"),
    DB.prepare("SELECT id, data FROM docs WHERE coll = 'groups'"),
    DB.prepare("SELECT path FROM kg_notes WHERE path LIKE 'Clients/%'"),
  ]);
  const orgs = (orgsR.results || []).map(r => { let o = {}; try { o = JSON.parse(r.data) || {}; } catch (e) { } return { id: r.id, o, at: r.updated_at, by: r.updated_by }; });
  const groups = new Map((groupsR.results || []).map(r => { let g = {}; try { g = JSON.parse(r.data) || {}; } catch (e) { } return [r.id, g]; }));
  const clients = new Map((clientsR.results || []).map(r => r.path.slice(8, -3)).filter(n => !n.includes('/')).map(n => [n.toLowerCase(), n]));
  // file names: "<venue> (setup).md", so [[<venue>]] still opens the hand-written Clients note of the same name
  const pathOf = new Map(), taken = new Set();
  for (const v of orgs) { const cur = byRef.get('org:' + v.id); if (cur && !ids.has(v.id)) { pathOf.set(v.id, cur.path); taken.add(cur.path); } }
  for (const v of orgs) {
    if (pathOf.has(v.id)) continue;
    const base = kgFile(v.o.name), cur = byRef.get('org:' + v.id);
    let p = KG_DIR + base + ' (setup).md';
    if (taken.has(p) && !(cur && cur.path === p)) p = KG_DIR + base + ' ' + v.id.slice(-4) + ' (setup).md';
    pathOf.set(v.id, p); taken.add(p);
  }
  const title = p => p.slice(KG_DIR.length, -3);
  const st = [], put = async (p, md, ref) => {
    md = kgNorm(md); const h = await kgHash(md), cur = site.find(r => r.path === p);
    if (cur && cur.hash === h && cur.ref === ref) return;
    st.push(DB.prepare("INSERT INTO kg_notes (path, md, hash, src, ref, updated_at, updated_by) VALUES (?1, ?2, ?3, 'site', ?4, ?5, 'Setup Tracker') " +
      "ON CONFLICT(path) DO UPDATE SET md = ?2, hash = ?3, ref = ?4, updated_at = ?5, updated_by = 'Setup Tracker' WHERE kg_notes.src = 'site'").bind(p, md, h, ref, now));
  };
  for (const v of orgs) {
    if (!ids.has(v.id)) continue;
    const p = pathOf.get(v.id), cur = byRef.get('org:' + v.id), g = v.o.group ? groups.get(v.o.group) : null;
    // renamed: the old note stays in the vault (notes are never deleted) and points to the new one
    if (cur && cur.path !== p) await put(cur.path, kgStub(title(cur.path), 'This venue was renamed in Menu Hauler on ' + kgDay(now) + '. Its note is now [[' + title(p) + ']].'), null);
    const sibs = orgs.filter(x => x.id !== v.id && v.o.group && x.o.group === v.o.group).map(x => title(pathOf.get(x.id)));
    await put(p, kgVenueMd(v, g, sibs, clients.get(clean(v.o.name).toLowerCase()) || ''), 'org:' + v.id);
  }
  for (const r of gone) await put(r.path, kgStub(title(r.path), 'This venue was deleted from Menu Hauler on ' + kgDay(now) + '.'), 'gone:' + r.ref.slice(4));
  await put(KG_INDEX, kgIndexMd(orgs, pathOf, groups, title), 'index');
  const top = Math.max(mark, ...changed.map(r => r.updated_at));
  const k = (changedR.results || []).filter(r => r.updated_at === top).map(r => r.coll + '/' + r.id).concat(top === mark ? [...atMark] : []);
  st.push(DB.prepare("INSERT INTO settings (key, value) VALUES ('kg_at', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(JSON.stringify({ t: top, k: [...new Set(k)].slice(-200) })));
  await DB.batch(st);
}
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const kgFile = s => clean(s).replace(/[\\/:*?"<>|#^\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Unnamed venue';
// dates in Brisbane time (UTC+10, no daylight saving)
const kgDay = ts => (ts ? new Date(+ts + 10 * 3600e3).toISOString().slice(0, 10) : '');
const kgCell = s => clean(s).replace(/\|/g, '\\|') || ' ';
const kgFront = (summary, tags, extra) => '---\ntype: client\nsummary: ' + JSON.stringify(summary) + '\ntags:\n' + tags.map(t => '  - ' + t).join('\n') +
  '\nsource: "Menu Hauler Setup Tracker (written automatically; edits here are replaced on the next sync)"\n' + (extra || '') + '---\n';
const kgStub = (t, line) => kgFront(line.replace(/\[\[|\]\]/g, ''), ['menu-hauler', 'venue', 'stale']) + '\n# ' + t + '\n\n> ' + line + '\n\nSee [[Menu Hauler Venues]].\n';
function kgVenueMd(v, g, sibs, client) {
  const o = v.o || {}, K = KG_STEPS, flags = o.flags || {}, steps = o.steps || {};
  const stage = (K.stages.find(s => s[0] === o.stage) || K.stages[0] || ['pre', 'Pre-config'])[1];
  const shared = (id, k) => (K.shared[id] || []).includes(k) && g && g.biz && clean(g.biz[k]);
  const val = (id, k) => shared(id, k) || clean(((steps[id] || {}).v || {})[k]);
  const applies = x => !x.when || !!flags[x.when];
  let done = 0, na = 0, total = 0;
  const body = [];
  for (const sec of K.sections) {
    if (!applies(sec)) continue;
    const lines = [];
    for (const s of sec.steps) {
      if (!applies(s)) continue;
      const x = steps[s.id] || {}; total++;
      if (x.s === 'done') done++; else if (x.s === 'na') na++;
      const bits = [];
      if (x.s === 'done' && (x.by || x.at)) bits.push('done' + (x.by ? ' by ' + clean(x.by) : '') + (x.at ? ' ' + kgDay(x.at) : ''));
      if (x.s !== 'done' && x.s !== 'na') { if (x.who) bits.push(clean(x.who)); if (x.due) bits.push('due ' + clean(x.due)); }
      for (const [k, lab] of s.fields || []) { const w = val(s.id, k); if (w && w.length <= 200) bits.push(lab + ': ' + w); }
      if (clean(x.note)) bits.push('note: ' + clean(x.note).slice(0, 400));
      lines.push('- ' + (x.s === 'done' ? '✅' : x.s === 'na' ? '➖' : '⬜') + ' ' + s.t + (bits.length ? ' · ' + bits.join(' · ') : ''));
    }
    if (lines.length) body.push('### ' + sec.t, ...lines, '');
  }
  const need = total - na, sold = K.flags.filter(f => flags[f[0]]).map(f => f[1]);
  const vtype = (K.vtypes.find(t => t[0] === o.vtype) || [])[1];
  const out = [];
  out.push('# ' + kgFile(o.name) + ' (setup)', '');
  out.push('> Written automatically from [[Setup Tracker]] on menuhauler.com' + (client ? '. My own notes on this venue: [[' + client + ']].' : '. For my own notes, make a note for this venue in Clients/.'), '');
  const facts = [['Stage', stage], ['Progress', done + ' of ' + need + ' steps done'], ['Go-live', clean(o.golive)], ['Owner', clean(o.owner)], ['Venue type', vtype],
    ['Organisation', g ? clean(g.name) : ''], ['ABN', val('biz-abn', 'abn')], ['Legal name', val('biz-abn', 'legal')], ['What was sold', sold.join(', ')],
    ['Website', val('prep-gmb', 'website')], ['Address', val('biz-address', 'address')], ['Venue email', val('biz-contact', 'email')], ['Venue phone', val('biz-contact', 'phone')],
    ['HubSpot', val('prep-hubspot', 'hubspot')], ['CSP / ticket', val('prep-csp', 'csp')], ['Last changed', kgDay(v.at || o.updatedAt) + (v.by || o.updatedBy ? ' by ' + clean(v.by || o.updatedBy) : '')]];
  for (const [k, x] of facts) if (x) out.push('- **' + k + ':** ' + x);
  if (o.contact && typeof o.contact === 'object') { const c = Object.values(o.contact).map(clean).filter(Boolean).join(' · '); if (c) out.push('- **Contact:** ' + c); }
  if (sibs.length) out.push('- **Other venues in ' + (g ? clean(g.name) : 'this organisation') + ':** ' + sibs.map(s => '[[' + s + ']]').join(', '));
  out.push('');
  const devs = Array.isArray(o.devices) ? o.devices : [], prns = Array.isArray(o.printers) ? o.printers : [];
  if (devs.length) {
    out.push('## Devices (' + devs.length + ')', '', '| POS # | Name | Location | Hardware | Role | Profile | Prefix |', '|---|---|---|---|---|---|---|');
    for (const d of devs) out.push('| ' + [d.num, d.name, d.loc, d.hw, d.role, d.profile, d.prefix].map(kgCell).join(' | ') + ' |');
    out.push('', 'See [[Devices and Device Profiles]].', '');
  }
  if (prns.length) {
    out.push('## Printers (' + prns.length + ')', '', '| Name | Location | Type | Used for | Fallback | IP |', '|---|---|---|---|---|---|');
    for (const p of prns) out.push('| ' + [p.name, p.loc, p.kind, p.use || 'Dockets and receipts', p.fb, p.ip].map(kgCell).join(' | ') + ' |');
    out.push('', 'See [[Printers]].', '');
  }
  const menu = o.menu || {}, cats = Array.isArray(menu.cats) ? menu.cats : [], staff = Array.isArray(o.staff) ? o.staff : [], ph = o.photos || {};
  const mlines = [];
  if (menu.products) mlines.push('- ' + menu.products + ' products in ' + cats.length + ' categories (from the [[Menu Converter]])' + (Array.isArray(o.menuLog) && o.menuLog.length ? ', ' + o.menuLog.length + ' saved menu version' + (o.menuLog.length === 1 ? '' : 's') : ''));
  if (cats.length) mlines.push('- Categories: ' + cats.slice(0, 60).map(c => clean(c[0]) + ' (' + (+c[1] || 0) + ')').join(', '));
  if (ph.saved || ph.failed) mlines.push('- Photos: ' + (+ph.saved || 0) + ' saved' + (ph.failed ? ', ' + ph.failed + ' not found' : '') + ' ([[Photo Finder]])');
  if (staff.length) mlines.push('- Staff users: ' + staff.filter(s => s && s.done).length + ' of ' + staff.length + ' created');
  if (mlines.length) out.push('## Menu, photos and staff', '', ...mlines, '');
  const trs = o.trs || {};
  if (trs.date || trs.trainer || (trs.actions && trs.actions.length)) {
    out.push('## Training ([[Training Session Tool]])', '');
    if (trs.date || trs.trainer) out.push('- ' + [trs.date ? 'Date: ' + clean(trs.date) : '', trs.trainer ? 'Trainer: ' + clean(trs.trainer) : '', trs.finished ? 'finished ' + kgDay(trs.finished) : ''].filter(Boolean).join(' · '));
    for (const a of (Array.isArray(trs.actions) ? trs.actions : [])) out.push('- ' + (a.done ? '✅' : '⬜') + ' ' + clean(a.t) + [a.who ? ' · ' + clean(a.who) : '', a.due ? ' · due ' + clean(a.due) : ''].join(''));
    out.push('');
  }
  out.push('## Checklist', '', ...body);
  const tags = ['menu-hauler', 'venue', 'stage-' + (o.stage || 'pre')];
  return kgFront(stage + ' · ' + done + ' of ' + need + ' steps done' + (o.golive ? ' · go-live ' + clean(o.golive) : ''), tags, 'venue_id: ' + JSON.stringify(v.id) + '\n') + '\n' + out.join('\n') + '\n';
}
function kgIndexMd(orgs, pathOf, groups, title) {
  const K = KG_STEPS, out = ['# Menu Hauler Venues', '', '> Written automatically from [[Setup Tracker]]: every venue on menuhauler.com, by stage. Part of [[Menu Hauler]].', ''];
  for (const [key, label] of K.stages) {
    const L = orgs.filter(v => (v.o.stage || 'pre') === key).sort((a, b) => clean(a.o.name).localeCompare(clean(b.o.name)));
    if (!L.length) continue;
    out.push('## ' + label + ' (' + L.length + ')', '');
    for (const v of L) { const g = v.o.group && groups.get(v.o.group); out.push('- [[' + title(pathOf.get(v.id)) + ']]' + [g && g.name ? ' · ' + clean(g.name) : '', v.o.golive ? ' · go-live ' + clean(v.o.golive) : ''].join('')); }
    out.push('');
  }
  if (!orgs.length) out.push('No venues yet.', '');
  return '---\ntype: list\nsummary: "Every venue on menuhauler.com by setup stage (written automatically)"\ntags:\n  - menu-hauler\n  - venue\nsource: "Menu Hauler Setup Tracker (written automatically)"\n---\n\n' + out.join('\n');
}
