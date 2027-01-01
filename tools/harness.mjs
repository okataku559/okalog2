// 手元で functions/ を動かすための部品（dev.mjs と test_api.mjs が使う）。Cloudflare の D1・Cache・ログイン確認をまねる。公開はされない
import {DatabaseSync} from 'node:sqlite'; import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
import {onRequest as api} from '../functions/api/[[path]].js'; import {onRequest as shop} from '../functions/shop/[[path]].js'; import {onRequest as area} from '../functions/area/[[path]].js';
import {onRequest as genre} from '../functions/genre/[[path]].js'; import {onRequest as sitemap} from '../functions/sitemap.xml.js';
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function makeDB() {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const st = new Map(), get = q => st.get(q) || st.set(q, db.prepare(q)).get(q), stat = {queries: 0};
  const mk = (q, a = []) => {
    if (a.some(x => x === undefined)) throw new Error('D1_TYPE_ERROR: undefined は渡せません ' + q); if (a.length > 100) throw new Error('D1 の値は100個まで');
    const run = () => { stat.queries++; return {results: get(q).all(...a).map(r => ({...r})), success: true}; };
    return {bind: (...b) => mk(q, b), run: async () => run(), all: async () => run(), first: async c => { const r = run().results[0] ?? null; return r && c ? r[c] : r; }, now: run};
  };
  return {db, stat, D1: {prepare: q => mk(q), batch: async list => { db.exec('BEGIN'); try { const r = list.map(s => s.now()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }}};
}
// 移行用のSQL（店のデータ）を入れる。なければ空のまま
export function seed(db, dir = path.join(ROOT, 'tools/out')) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort() : [];
  for (const f of files) db.exec(fs.readFileSync(path.join(dir, f), 'utf8')); return files.length;
}

// Cache API のまね
export const store = new Map();
globalThis.caches = {default: {match: async r => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); }}};

// ログイン確認のまね：自前の鍵で署名し、Google への問い合わせをここで受ける。本物の Google・Firebase へは出ていかない
const alg = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1])};
const keys = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']), other = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
const jwk = {...await crypto.subtle.exportKey('jwk', keys.publicKey), kid: 'k1', use: 'sig'};
export const roles = {'u-owner': 'owner', 'u-editor': 'editor', 'u-member': 'member', 'u-other': 'member'};
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export async function token(uid, {claims = {}, head = {}, wrongKey = false, project = 'okalog2'} = {}) {
  const t = Math.floor(Date.now() / 1000);
  const body = b64({alg: 'RS256', kid: 'k1', typ: 'JWT', ...head}) + '.' + b64({iss: 'https://securetoken.google.com/' + project, aud: project, auth_time: t - 10, iat: t - 10, exp: t + 3600, sub: uid, user_id: uid, ...claims});
  return body + '.' + Buffer.from(await crypto.subtle.sign(alg.name, (wrongKey ? other : keys).privateKey, Buffer.from(body))).toString('base64url');
}
export const asked = [];
globalThis.fetch = async (url, o = {}) => {
  url = String(url); asked.push(url);
  if (url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@')) return Response.json({keys: [jwk]}, {headers: {'cache-control': 'public, max-age=3600'}});
  const m = /^https:\/\/firestore\.googleapis\.com\/v1\/projects\/([\w-]+)\/databases\/\(default\)\/documents\/users\/([\w-]+)$/.exec(url);
  if (m) { // firestore.rules と同じく、本人のトークンのときだけ読める
    const c = JSON.parse(Buffer.from((o.headers.authorization || '').split('.')[1] || 'e30', 'base64url')); if (c.sub !== m[2] || c.aud !== m[1]) return new Response('{}', {status: 403});
    return roles[m[2]] ? Response.json({fields: {role: {stringValue: roles[m[2]]}}}) : new Response('{}', {status: 404});
  }
  throw new Error('試験中に外へ出ようとしました：' + url);
};

const ROUTES = [[/^\/api(\/|$)/, api], [/^\/shop(\/|$)/, shop], [/^\/area(\/|$)/, area], [/^\/genre(\/|$)/, genre], [/^\/sitemap\.xml$/, sitemap]];
export async function route(request, env) {
  const hit = ROUTES.find(([re]) => re.test(new URL(request.url).pathname)); if (!hit) return null;
  const wait = []; const r = await hit[1]({request, env, waitUntil: p => wait.push(p)}); await Promise.all(wait); return r;
}
