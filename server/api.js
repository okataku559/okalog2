// お店・口コミ・投稿・連絡の受付（/api/…）
// 権限：編集者以上＝店の追加・編集・削除依頼、オーナーだけ＝店の削除と投稿の承認。口コミの修正・削除は本人か編集者以上
import {Bad, sha, now, jstDay, newId, bump, cached, sweep} from './common.js';
import {who} from './auth.js';
import {GENRES, SCENES, REGIONS, BUDGET_RANGES, WEEKDAYS, guessPlace} from '../constants.js';
import {safeUrl} from '../safe.js';

const PREFS = REGIONS.flatMap(r => r.prefectures);
const LIMIT = {shop: 5, review: 10, report: 5, try: 60}; // 1日・1回線あたり。try は断ったものも含めた送信の回数
const TEXT_MIN = 30; // 店の登録に必要な感想の文字数
const J = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex'}});
const need = (u, level) => { if (!u) throw new Bad('ログインしてください', 401); if (level && !u[level]) throw new Bad('この操作をする権限がありません', 403); return u; };
const all = async (env, q, ...a) => (await env.DB.prepare(q).bind(...a).all()).results;
const one = (env, q, ...a) => env.DB.prepare(q).bind(...a).first();
const put = (env, table, o) => env.DB.prepare(`INSERT INTO ${table}(${Object.keys(o)}) VALUES(${Object.keys(o).map(() => '?')})`).bind(...Object.values(o));

// ---------- 入力の検査 ----------
const clean = v => typeof v === 'string' ? v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim() : '';
const text = (v, max, name, min = 0) => {
  const t = clean(v), n = [...t].length;
  if (min && !n) throw new Bad(name + 'を入力してください');
  if (n < min) throw new Bad(`${name}は${min}文字以上で書いてください（今は${n}文字）`);
  if (n > max) throw new Bad(`${name}は${max}文字までです`);
  return t;
};
const line = (...a) => text(...a).replace(/\s*\n\s*/g, ' ');
const pick = (v, list, name) => { if (!list.includes(v)) throw new Bad(name + 'を選んでください'); return v; };
const some = (v, list) => [...new Set(Array.isArray(v) ? v : [])].filter(x => list.includes(x));
const star = v => { if (v == null || v === '') return null; if (!Number.isInteger(v) || v < 1 || v > 5) throw new Bad('評価を確認してください'); return v; };
// 電話番号・メール・URLが入った文章は受け付けない
function plain(...parts) {
  const t = parts.join('\n').normalize('NFKC').replace(/[‐‑‒–—―−ー]/g, '-');
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t)) throw new Bad('メールアドレスは書かないでください');
  if (/(?<![\d,.])(?:\+81|0)(?:[-\s().]{0,2}\d){9}/.test(t)) throw new Bad('電話番号は書かないでください');
  if (/https?:|www\.|\b[a-z0-9-]+\.(com|net|org|jp|info|biz|io|me|app|shop|xyz|site|online|ly|co|tv)\b/i.test(t)) throw new Bad('文章の中にURLは書けません');
}
const nick = (v, user) => {
  const t = line(v, 20, 'ニックネーム'); plain(t);
  if (!user?.editor && /おかログ|運営|管理人|管理者|公式/.test(t.normalize('NFKC'))) throw new Bad('運営と間違えやすいニックネームは使えません');
  return t;
};
const agreed = b => { if (b.visited !== true) throw new Bad('自分で行ったお店かどうかを確認してください'); if (b.agree !== true) throw new Bad('利用規約への同意が必要です'); };
const REL = ['guest', 'staff'];

// 店名のゆれ（空白・記号・かっこ書き）をならして比べる
const key = (n, cut) => { let t = String(n).normalize('NFKC').toLowerCase(); if (cut) t = t.replace(/\([^)]*\)/g, ''); return t.replace(/[\s\p{P}\p{S}]/gu, ''); };
const sameName = (a, b) => key(a) === key(b) || (key(a, 1).length > 1 && key(a, 1) === key(b, 1));
const findSame = async (env, name, pref) => (await all(env, "SELECT id,name,area,address FROM shops WHERE st='ok' AND pref=?", pref)).filter(s => sameName(s.name, name));

// 回線ごとの回数。IPはその日だけの乱数と混ぜて元に戻せない値にし、乱数ごと2日で消す
const block = ip => { // IPv6 は1回線に広い範囲が割り当てられるので、前半（/64）だけを見る
  const [a, b] = ip.toLowerCase().split('::').map(x => x.split(':').filter(Boolean));
  const v = b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return v.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
};
async function hit(env, req, kind) {
  const day = jstDay(), ip = req.headers.get('cf-connecting-ip') || '-';
  const net = ip.includes(':') ? block(ip) : ip;
  await env.DB.batch([env.DB.prepare('DELETE FROM hits WHERE day<?').bind(jstDay(1)), env.DB.prepare('DELETE FROM salts WHERE day<?').bind(jstDay(1)), env.DB.prepare('INSERT OR IGNORE INTO salts(day,salt) VALUES(?,?)').bind(day, newId() + newId())]);
  const {salt} = await one(env, 'SELECT salt FROM salts WHERE day=?', day);
  const r = await one(env, 'INSERT INTO hits(day,who,kind,n) VALUES(?,?,?,1) ON CONFLICT(day,who,kind) DO UPDATE SET n=n+1 RETURNING n', day, await sha(net + '|' + salt), kind);
  if (r.n > LIMIT[kind]) throw new Bad('今日の受付回数を超えました。明日また試してください', 429);
}

// ---------- お店 ----------
const view = s => ({id: s.id, name: s.name, genre: s.genre, prefecture: s.pref, city: s.city, area: s.area, address: s.address, lat: s.lat, lng: s.lng, budget: s.budget, taste: s.taste,
  scenes: JSON.parse(s.scenes), businessHours: JSON.parse(s.hours), closedDays: JSON.parse(s.closed), links: JSON.parse(s.links), memo: s.memo, own: s.own, curationNo: s.no, updatedAt: s.updated});
function readShop(b) {
  const n = (v, lim) => { if (v == null || v === '') return null; if (typeof v !== 'number' || !(Math.abs(v) <= lim)) throw new Bad('地図の位置が正しくありません'); return v; };
  const lat = n(b.lat, 90), lng = n(b.lng, 180), t = v => /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : '', bh = b.businessHours || {};
  const taste = Number(b.taste) || 0; if (!Number.isInteger(taste) || taste < 0 || taste > 5) throw new Bad('満足度を確認してください');
  const links = (Array.isArray(b.links) ? b.links : []).slice(0, 20).filter(l => l?.url).map(l => { const url = safeUrl(l.url); if (!url || url.length > 1000) throw new Bad('リンクのURLを確認してください'); return {label: line(l.label, 40, 'リンクの種類'), url}; });
  return {name: line(b.name, 100, '店名', 1), genre: line(b.genre, 40, 'ジャンル'), pref: line(b.prefecture, 10, '都道府県'), city: line(b.city, 40, '市区町村'), area: line(b.area, 40, 'エリア'), address: line(b.address, 200, '住所'),
    lat: lng == null ? null : lat, lng: lat == null ? null : lng, budget: line(b.budget, 40, '予算'), taste, scenes: JSON.stringify(some(b.scenes, SCENES)),
    hours: JSON.stringify({start1: t(bh.start1), end1: t(bh.end1), start2: t(bh.start2), end2: t(bh.end2)}), closed: JSON.stringify(some(b.closedDays, WEEKDAYS)), links: JSON.stringify(links), memo: text(b.memo, 4000, 'メモ'), own: text(b.own, 4000, '感想')};
}
const insertShop = (env, id, s) => { // 番号は今ある店の最大＋1
  const o = {id, ...s, updated: now()}, k = Object.keys(o);
  return env.DB.prepare(`INSERT INTO shops(${k},no) VALUES(${k.map(() => '?')},(SELECT COALESCE(MAX(no),0)+1 FROM shops WHERE st='ok'))`).bind(...Object.values(o));
};
const change = async (env, q, ...a) => { const r = await env.DB.batch([env.DB.prepare(q + ' RETURNING id').bind(...a), bump(env)]); if (!r[0].results.length) throw new Bad('対象が見つかりません', 404); return J({ok: true}); };
const live = async (env, id) => { if (!await one(env, "SELECT 1 x FROM shops WHERE id=? AND st='ok'", id)) throw new Bad('お店が見つかりません', 404); };

const RV = 'id,nickname,ate,text,rating,rel,at';
const GET = {
  'shops': ctx => cached(ctx, '/api/shops', async () => {
    const {env} = ctx, hot = await all(env, "SELECT shop FROM reviews WHERE st='ok' AND at>? GROUP BY shop HAVING COUNT(*)>1", new Date(Date.now() - 30 * 864e5).toISOString());
    return J({shops: (await all(env, "SELECT * FROM shops WHERE st='ok' ORDER BY no")).map(view), hot: hot.map(r => r.shop)});
  }),
  // 幹事サポートの画面に出す、満足度の高い店
  'picks': ctx => cached(ctx, '/api/picks', async () => J({shops: await all(ctx.env, "SELECT id,name,area FROM shops WHERE st='ok' AND taste>=4 ORDER BY no LIMIT 60")})),
  async 'reviews'(ctx, u) {
    const {env, request} = ctx, id = u.searchParams.get('shop') || ''; if (!/^[\w-]{1,64}$/.test(id)) throw new Bad('お店が見つかりません', 404);
    const me = await who(request);
    if (!me) return cached(ctx, '/api/reviews/' + id, async () => J({reviews: await all(env, `SELECT ${RV} FROM reviews WHERE shop=? AND st='ok' AND EXISTS(SELECT 1 FROM shops WHERE id=shop AND st='ok') ORDER BY at DESC LIMIT 200`, id)}));
    // ログイン中：自分の投稿に mine、まだ承認されていない自分の投稿に wait を付ける。ほかの人の uid は返さない
    const rows = await all(env, `SELECT ${RV},uid,st FROM reviews WHERE shop=? AND (st='ok' OR (st='wait' AND uid=?)) AND EXISTS(SELECT 1 FROM shops WHERE id=shop AND st='ok') ORDER BY at DESC LIMIT 200`, id, me.uid);
    return J({reviews: rows.map(({uid, st, ...r}) => ({...r, mine: uid === me.uid, wait: st === 'wait', can: uid === me.uid || me.editor}))});
  },
  async 'shops/flags'({env, request}) {
    const me = need(await who(request), 'editor');
    return J({flags: (await all(env, "SELECT id,del_by FROM shops WHERE st='ok' AND del_by!=''")).map(r => ({id: r.id, mine: r.del_by === me.uid}))});
  },
  async 'admin/count'({env, request}) {
    need(await who(request), 'owner');
    return J(await one(env, "SELECT (SELECT COUNT(*) FROM submissions WHERE st='wait')+(SELECT COUNT(*) FROM reviews WHERE st='wait')+(SELECT COUNT(*) FROM reports WHERE st='wait') n"));
  },
  async 'admin'({env, request}) {
    need(await who(request), 'owner'); await sweep(env);
    const subs = await all(env, "SELECT * FROM submissions WHERE st IN('wait','no') ORDER BY at LIMIT 300");
    for (const s of subs) { s.scenes = JSON.parse(s.scenes); s.same = s.st === 'wait' ? await findSame(env, s.name, s.pref) : []; s.guess = guessPlace(s.address, s.pref); }
    return J({subs, reviews: await all(env, `SELECT ${RV.split(',').map(c => 'r.' + c)},r.st,r.shop,s.name,(r.uid!='') member FROM reviews r LEFT JOIN shops s ON s.id=r.shop WHERE r.st IN('wait','no') ORDER BY r.at LIMIT 300`),
      reports: await all(env, "SELECT r.*,s.name FROM reports r LEFT JOIN shops s ON s.id=r.shop WHERE r.st='wait' ORDER BY r.at LIMIT 300"),
      low: await all(env, "SELECT r.shop id,s.name,ROUND(AVG(r.rating),1) avg,COUNT(*) n FROM reviews r JOIN shops s ON s.id=r.shop AND s.st='ok' WHERE r.st='ok' AND r.rating IS NOT NULL GROUP BY r.shop HAVING COUNT(*)>=3 AND AVG(r.rating)<=2"),
      dels: await all(env, "SELECT id,name,area,del_at at FROM shops WHERE st='ok' AND del_by!=''")});
  },
};

const POST = {
  // ---------- だれでも ----------
  async 'submit'({env, request}, b) {
    const s = {name: line(b.name, 60, '店名', 1), pref: pick(b.pref, PREFS, '都道府県'), address: line(b.address, 120, '住所', 1), genre: pick(b.genre, GENRES, 'ジャンル'), ate: line(b.ate, 100, '食べたもの', 1), text: text(b.text, 1000, '感想', TEXT_MIN),
      budget: b.budget ? pick(b.budget, BUDGET_RANGES, '予算') : '', scenes: JSON.stringify(some(b.scenes, SCENES)), site: '', nickname: nick(b.nickname), rel: pick(b.rel, REL, 'お店との関係')};
    if (clean(b.site)) { s.site = safeUrl(clean(b.site)); if (!s.site || s.site.length > 300) throw new Bad('公式サイトのURLを確認してください'); }
    agreed(b); plain(s.name, s.address, s.ate, s.text);
    await hit(env, request, 'try');
    if (b.other !== true) { const d = (await findSame(env, s.name, s.pref))[0]; if (d) throw new Bad('すでに登録があります。口コミを書きますか？', 409, {same: {id: d.id, name: d.name, area: d.area}}); }
    await hit(env, request, 'shop');
    await put(env, 'submissions', {id: newId(), ...s, at: now()}).run();
    return J({ok: true});
  },
  async 'reviews'({env, request}, b) {
    const me = await who(request), id = clean(b.shop);
    const r = {shop: id, uid: me?.uid || '', nickname: nick(b.nickname, me), text: text(b.text, 1000, '口コミ', 1), rating: star(b.rating), rel: pick(b.rel, REL, 'お店との関係')};
    agreed(b); plain(r.text);
    if (!me?.editor) await hit(env, request, 'try');
    await live(env, id);
    if (!me?.editor) await hit(env, request, 'review');
    const st = me?.editor ? 'ok' : 'wait';
    await env.DB.batch([put(env, 'reviews', {id: newId(), ...r, st, at: now()}), ...(st === 'ok' ? [bump(env)] : [])]);
    return J({ok: true, wait: st === 'wait'});
  },
  async 'report'({env, request}, b) {
    const r = {kind: pick(b.kind, ['wrong', 'remove', 'other'], '用件'), shop: clean(b.shop), text: text(b.text, 1000, '内容', 1), mail: line(b.mail, 120, 'メールアドレス')};
    if (r.mail && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(r.mail)) throw new Bad('メールアドレスを確認してください');
    if (!/^[\w-]{0,64}$/.test(r.shop)) r.shop = '';
    await hit(env, request, 'report');
    await put(env, 'reports', {id: newId(), ...r, at: now()}).run();
    return J({ok: true});
  },
  // ---------- 本人か編集者以上 ----------
  async 'reviews/edit'({env, request}, b) {
    const me = need(await who(request)), t = text(b.text, 1000, '口コミ', 1), n = star(b.rating); plain(t);
    if (!me.editor) await hit(env, request, 'try');
    // 本人の修正はもう一度承認を待つ。承認したあとに別の文章へ差し替えられないようにするため
    return change(env, `UPDATE reviews SET text=?,rating=?${me.editor ? '' : ",st='wait'"} WHERE id=? AND st!='no'${me.editor ? '' : ' AND uid=?'}`, t, n, String(b.id), ...(me.editor ? [] : [me.uid]));
  },
  async 'reviews/delete'({env, request}, b) {
    const me = need(await who(request)), id = String(b.id), r = await one(env, 'SELECT uid FROM reviews WHERE id=?', id);
    if (r && r.uid === me.uid) return change(env, 'DELETE FROM reviews WHERE id=? AND uid=?', id, me.uid);
    need(me, 'editor'); return change(env, "UPDATE reviews SET st='no',done=? WHERE id=?", now(), id);
  },
  // ---------- 編集者以上 ----------
  async 'shops/save'({env, request}, b) {
    need(await who(request), 'editor'); const s = readShop(b);
    if (b.id) { const o = {...s, updated: now()}; return change(env, `UPDATE shops SET ${Object.keys(o).map(k => k + '=?')} WHERE id=? AND st='ok'`, ...Object.values(o), String(b.id)); }
    const id = newId(); await env.DB.batch([insertShop(env, id, s), bump(env)]); return J({ok: true, id});
  },
  async 'shops/own'({env, request}, b) {
    need(await who(request), 'editor');
    return change(env, "UPDATE shops SET own=?,updated=? WHERE id=? AND st='ok'", text(b.own, 4000, '感想'), now(), String(b.id));
  },
  async 'shops/locate'({env, request}, b) {
    need(await who(request), 'editor'); const s = readShop({name: '-', lat: b.lat, lng: b.lng}); if (s.lat == null) throw new Bad('地図の位置が正しくありません');
    return change(env, "UPDATE shops SET lat=?,lng=? WHERE id=? AND st='ok'", s.lat, s.lng, String(b.id));
  },
  async 'shops/ask-delete'({env, request}, b) { const me = need(await who(request), 'editor'); return change(env, "UPDATE shops SET del_by=?,del_at=? WHERE id=? AND st='ok'", me.uid, now(), String(b.id)); },
  // ---------- オーナーだけ ----------
  async 'shops/keep'({env, request}, b) { need(await who(request), 'owner'); return change(env, "UPDATE shops SET del_by='',del_at='' WHERE id=? AND st='ok'", String(b.id)); },
  async 'shops/delete'({env, request}, b) { need(await who(request), 'owner'); return change(env, "UPDATE shops SET st='gone',del_at=? WHERE id=? AND st='ok'", now(), String(b.id)); },
  async 'shops/clear'({env, request}, b) { // 取込ツールの「全部入れ替える」
    need(await who(request), 'owner'); if (b.sure !== 'すべての店を消す') throw new Bad('確認の言葉が違います');
    const r = await env.DB.batch([env.DB.prepare("UPDATE shops SET st='gone',del_at=? WHERE st='ok' RETURNING id").bind(now()), bump(env)]); return J({ok: true, n: r[0].results.length});
  },
  async 'admin'({env, request}, b) {
    need(await who(request), 'owner'); const id = String(b.id), t = now();
    const table = {sub: 'submissions', review: 'reviews', report: 'reports'}[b.type]; if (!table) throw new Bad('操作が正しくありません');
    const set = (from, to) => change(env, `UPDATE ${table} SET st=?,done=? WHERE id=? AND st=?`, to, t, id, from);
    if (b.act === 'no' && b.type !== 'report') return set('wait', 'no');
    if (b.act === 'back' && b.type !== 'report') return set('no', 'wait');
    if (b.act === 'ok' && b.type !== 'sub') return set('wait', 'ok');
    if (b.type !== 'sub' || !['ok', 'merge'].includes(b.act)) throw new Bad('操作が正しくありません');
    // 店の投稿：店を作り（または今ある店に付けて）、投稿した人の文章は口コミとして載せる。番号を投稿と同じにして、二重の承認を防ぐ
    const s = await one(env, "SELECT * FROM submissions WHERE id=? AND st='wait'", id); if (!s) throw new Bad('対象が見つかりません', 404);
    const shop = b.act === 'merge' ? String(b.shop) : id, made = b.act === 'ok' ? readShop(b.data || {}) : null;
    if (b.act === 'merge') await live(env, shop);
    else for (const [k, n] of [['pref', '都道府県'], ['city', '市区町村'], ['area', 'エリア'], ['genre', 'ジャンル']]) if (!made[k]) throw new Bad(n + 'を入力してください');
    await env.DB.batch([...(made ? [insertShop(env, id, made)] : []), put(env, 'reviews', {id, shop, nickname: s.nickname, ate: s.ate, text: s.text, rel: s.rel, st: 'ok', at: s.at, done: t}),
      env.DB.prepare("UPDATE submissions SET st='ok',done=? WHERE id=?").bind(t, id), bump(env)]);
    return J({ok: true, id: shop});
  },
};

const BIG = new Set(['shops/save', 'shops/own', 'admin']);
export async function api(ctx) {
  const {request: req, env} = ctx;
  try {
    if (!env.DB) throw new Bad('ただいま準備中です', 503);
    const u = new URL(req.url), p = u.pathname.replace(/^\/api\/?|\/$/g, '');
    if (['GET', 'HEAD'].includes(req.method)) { if (!Object.hasOwn(GET, p)) throw new Bad('見つかりません', 404); return await GET[p](ctx, u); }
    if (req.method !== 'POST') throw new Bad('使えない操作です', 405);
    if (!Object.hasOwn(POST, p)) throw new Bad('見つかりません', 404);
    if (req.headers.get('origin') !== u.origin || !/^application\/json\b/.test(req.headers.get('content-type') || '')) throw new Bad('このページからは送れません', 403);
    const max = BIG.has(p) ? 40000 : 12000; if (+req.headers.get('content-length') > max * 3) throw new Bad('文字が多すぎます', 413);
    const raw = await req.text(); if (raw.length > max) throw new Bad('文字が多すぎます', 413);
    let b; try { b = JSON.parse(raw); } catch { } if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Bad('送信の形が正しくありません');
    if (b.hp && ['submit', 'reviews', 'report'].includes(p)) return J({ok: true, wait: true}); // 機械による送信。保存せず受け取ったふりをする
    return await POST[p](ctx, b);
  } catch (e) {
    if (e instanceof Bad) return J({error: e.message, ...e.data}, e.status);
    console.error(e); return J({error: 'うまく受け付けられませんでした。時間をおいて試してください'}, 500);
  }
}
