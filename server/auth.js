// ログインの確認。Firebase の IDトークンを Google の公開鍵で検証し、権限は本人のトークンで users/{uid} を読んで確かめる
import {Bad} from './common.js';
const KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
// firebase-init.js と同じ決まり。ホスト名だけで決め、送られてきた値では選ばせない
export const projectOf = host => host.includes('staging') || host === 'localhost' || host === '127.0.0.1' ? 'okalog2-staging' : 'okalog2';

let keys = null, until = 0, asked = 0;
async function keyOf(kid) {
  const t = Date.now();
  if (!keys || t > until || (!keys.has(kid) && t - asked > 60000)) {
    asked = t;
    const r = await fetch(KEYS); if (!r.ok) throw new Bad('ログインを確認できませんでした。時間をおいて試してください', 503);
    keys = new Map((await r.json()).keys.map(k => [k.kid, k]));
    until = t + (+/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600) * 1000;
  }
  return keys.get(kid);
}
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

export async function verify(token, project) {
  const no = new Bad('ログインし直してください', 401), p = String(token).split('.');
  if (p.length !== 3 || token.length > 5000) throw no;
  let head, body, sig; try { head = part(p[0]); body = part(p[1]); sig = bytes(p[2]); } catch { throw no; }
  if (head?.alg !== 'RS256' || typeof head.kid !== 'string' || !body) throw no;
  const t = Date.now() / 1000;
  if (body.aud !== project || body.iss !== 'https://securetoken.google.com/' + project) throw no;
  if (!(body.exp > t) || !(body.iat <= t + 60) || !(body.auth_time <= t + 60)) throw no;
  if (typeof body.sub !== 'string' || !/^[\w-]{1,128}$/.test(body.sub)) throw no;
  const k = await keyOf(head.kid); if (!k) throw no;
  const alg = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'};
  const key = await crypto.subtle.importKey('jwk', {kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true}, alg, false, ['verify']);
  if (!await crypto.subtle.verify(alg, key, sig, new TextEncoder().encode(p[0] + '.' + p[1]))) throw no;
  return body.sub;
}

async function roleOf(uid, token, project) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/users/${uid}`, {headers: {authorization: 'Bearer ' + token}});
  if (r.status === 404) return 'member';
  if (!r.ok) throw new Bad('権限を確認できませんでした。時間をおいて試してください', 503);
  const role = (await r.json()).fields?.role?.stringValue;
  return ['owner', 'editor'].includes(role) ? role : 'member';
}

// ログインしていなければ null。トークンがあるのに正しくないときは断る
export async function who(req) {
  const got = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1]; if (!got) return null;
  const project = projectOf(new URL(req.url).hostname), uid = await verify(got, project), role = await roleOf(uid, got, project);
  return {uid, role, owner: role === 'owner', editor: role === 'owner' || role === 'editor'};
}
