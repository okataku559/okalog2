// 各ページとAPIで共通に使うもの
export const SITE = 'https://okalog.app';

// 検索に出す条件。変えるときはここだけ直す
export const OWN_MIN = 80;   // 自分の言葉の感想がこの文字数以上の店を「検索に出す店」とする
export const LIST_MIN = 3;   // エリア・ジャンルのページは「検索に出す店」がこの数以上なら検索に出す
export const isListed = s => [...String(s.own || '').trim()].length >= OWN_MIN;
export const enough = shops => shops.filter(isListed).length >= LIST_MIN;

export class Bad extends Error { constructor(m, status = 400, data = {}) { super(m); this.status = status; this.data = data; } }
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
export const now = () => new Date().toISOString();
export const daysAgo = d => new Date(Date.now() - d * 864e5).toISOString();
export const jstDay = (d = 0) => new Date(Date.now() + 9 * 36e5 - d * 864e5).toISOString().slice(0, 10);
export const newId = () => { // Firestore と同じ20文字の英数字
  const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let s = '';
  while (s.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && s.length < 20) s += c[b % 62];
  return s;
};

// 正式なアドレス以外（確認用サイトなど）は検索に出さない
export const isMain = u => u.hostname === new URL(SITE).hostname;

// 書き込みのたびに番号を1つ進める。使い回しの控えは番号つきで置くので、進めた時点で古い控えは使われなくなる
export const bump = env => env.DB.prepare("UPDATE meta SET v=v+1 WHERE k='ver'");
const version = async env => (await env.DB.prepare("SELECT v FROM meta WHERE k='ver'").first())?.v ?? 0;

const KEEP = 600; // 控えを使い回す秒数
export async function cached(ctx, path, build) {
  const {request: req, env} = ctx, u = new URL(req.url), store = globalThis.caches?.default;
  const key = new Request(`${u.origin}/__cache/${await version(env)}${path}`);
  let r = await store?.match(key);
  if (!r) {
    const made = await build();
    if (made.status !== 200) return made;
    const body = await made.text(), head = new Headers(made.headers);
    head.set('etag', `"${(await sha(body)).slice(0, 24)}"`);
    head.set('cache-control', `public, max-age=${KEEP}`);
    r = new Response(body, {headers: head});
    const after = Promise.all([store?.put(key, r.clone()), sweep(env)]).catch(e => console.error(e));
    if (ctx.waitUntil) ctx.waitUntil(after); else await after;
  }
  const head = new Headers(r.headers);
  head.set('cache-control', 'public, max-age=0, must-revalidate');
  const same = (req.headers.get('if-none-match') || '').split(',').some(t => t.trim().replace(/^W\//, '') === head.get('etag'));
  return same ? new Response(null, {status: 304, headers: head}) : new Response(req.method === 'HEAD' ? null : r.body, {status: 200, headers: head});
}

// 期限が来たものを消す（プライバシーポリシーの期間と合わせる）
export async function sweep(env) {
  const q = (s, ...a) => env.DB.prepare(s).bind(...a);
  await env.DB.batch([
    q('DELETE FROM hits WHERE day<?', jstDay(1)), q('DELETE FROM salts WHERE day<?', jstDay(1)),
    q("DELETE FROM submissions WHERE st!='wait' AND done<?", daysAgo(30)),
    q("DELETE FROM reviews WHERE st='no' AND done<?", daysAgo(30)),
    q("DELETE FROM reports WHERE st!='wait' AND done<?", daysAgo(365)),
  ]);
}
