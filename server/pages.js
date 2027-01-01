// 店・エリア・ジャンルのページと sitemap.xml
import {h, raw, jsonld} from './html.js';
import {V} from './version.js';
import {SITE, isMain, isListed, enough, cached, Bad} from './common.js';
import {slug, unslug, areaPath, genrePath, shopPath} from './slug.js';
import {safeUrl} from '../safe.js';

const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-eval' blob: https://*.googleapis.com https://*.gstatic.com https://apis.google.com https://www.googletagmanager.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https:", "worker-src blob:",
  "connect-src 'self' data: blob: https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.google-analytics.com https://www.googletagmanager.com https://cloudflareinsights.com",
  "frame-src https://*.firebaseapp.com https://*.google.com", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

function page(u, {title, desc, path, index, crumbs, data = [], body, script, status = 200}) {
  const show = index && isMain(u), trail = [['おかログ', '/'], ...crumbs];
  const list = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, href], i) => ({'@type': 'ListItem', position: i + 1, name, item: SITE + (href || path)}))};
  const out = h`<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}｜おかログ</title>
<meta name="description" content="${desc}">
${show ? '' : raw('<meta name="robots" content="noindex,follow">')}
${path && h`<link rel="canonical" href="${SITE + path}">
<meta property="og:url" content="${SITE + path}">`}
<meta property="og:title" content="${title}｜おかログ">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="おかログ">
<meta property="og:image" content="${SITE}/logo.png">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#1F2421">
<link rel="icon" href="/logo.png" type="image/png">
<link rel="stylesheet" href="/parts.css?v=${V}">
<link rel="stylesheet" href="/site.css?v=${V}">
${path && [list, ...data].map(jsonld)}
</head>
<body>
<header class="top"><div class="wrap">
<a class="logo" href="/"><img src="/logo.png" alt="おかログ" width="96" height="56"></a>
<nav aria-label="サイト内"><a href="/">店を探す</a><a href="/area">エリア一覧</a><a href="/post">店を登録する</a></nav>
</div></header>
<main class="wrap">
${crumbs.length > 0 && h`<nav class="crumbs" aria-label="現在地"><ol>${trail.map(([n, href], i) => h`<li>${href && i < trail.length - 1 ? h`<a href="${href}">${n}</a>` : n}</li>`)}</ol></nav>`}
${body}
</main>
<footer class="foot"><div class="wrap"><a href="/">トップ</a><a href="/area">エリア一覧</a><a href="/guide">使い方</a><a href="/contact">お問い合わせ</a><a href="/terms">利用規約</a><a href="/privacy">プライバシーポリシー</a></div></footer>
${script && h`<script type="module" src="${script}?v=${V}"></script>`}
</body>
</html>`;
  return new Response(out.s, {status, headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', ...(show ? {} : {'x-robots-tag': 'noindex'})}});
}
const lost = u => page(u, {title: 'ページが見つかりません', desc: '', index: false, crumbs: [], status: 404, body: h`<h1>ページが見つかりません</h1><p>アドレスが変わったか、掲載が終わった可能性があります。</p><p><a class="btn" href="/">店を探す</a></p>`});
const move = (u, path) => new Response(null, {status: 301, headers: {location: u.origin + path}});

const all = async (env, q, ...a) => (await env.DB.prepare(q).bind(...a).all()).results;
const ROW = 'id,name,genre,pref,city,area,address,lat,lng,budget,taste,own,memo,updated';
const cut = (t, n) => { const c = [...t.replace(/\s+/g, ' ').trim()]; return c.length > n ? c.slice(0, n - 1).join('') + '…' : c.join(''); };
const day = t => { const d = new Date(t); return isNaN(d) ? '' : new Intl.DateTimeFormat('ja-JP', {dateStyle: 'long', timeZone: 'Asia/Tokyo'}).format(d); };
export const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
// 「日本、〒530-0001 」のような前置きは、画面には出さない
const addr = s => s.address.replace(/^日本[、,]\s*/, '').replace(/^〒?\s*\d{3}-?\d{4}\s+/, '');
const stars = n => h`<span class="stars" role="img" aria-label="5点中${n}点">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;

const card = (s, note) => h`<li><a href="${shopPath(s.id)}"><b>${s.name}</b><span>${[s.genre, s.budget, note || addr(s)].filter(Boolean).join('　')}</span>${(s.own || s.memo) && h`<q>${cut(s.own || s.memo, 60)}</q>`}</a></li>`;

// ---------- 店 ----------
async function shop(u, env, id) {
  const s = await env.DB.prepare("SELECT * FROM shops WHERE id=? AND st='ok'").bind(id).first(); if (!s) return lost(u);
  const D = .03, [reviews, box, same] = await Promise.all([
    all(env, "SELECT id,nickname,ate,text,rating,rel,at FROM reviews WHERE shop=? AND st='ok' ORDER BY at DESC LIMIT 50", id),
    s.lat == null || s.lng == null ? [] : all(env, `SELECT ${ROW} FROM shops WHERE st='ok' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? AND id!=?`, s.lat - D, s.lat + D, s.lng - D, s.lng + D, id),
    s.genre ? all(env, `SELECT ${ROW} FROM shops WHERE st='ok' AND genre=? AND pref=? AND id!=? ORDER BY (area=?) DESC, length(own) DESC, no LIMIT 12`, s.genre, s.pref, id, s.area) : [],
  ]);
  const near = box.map(x => ({...x, d: km(s, x)})).filter(x => x.d <= 3).sort((a, b) => a.d - b.d).slice(0, 6);
  const kin = same.filter(x => !near.some(n => n.id === x.id)).slice(0, 6);
  const hours = JSON.parse(s.hours), closed = JSON.parse(s.closed), scenes = JSON.parse(s.scenes);
  const links = JSON.parse(s.links).map(l => ({label: l.label || 'リンク', url: safeUrl(l.url)})).filter(l => l.url);
  const time = [1, 2].filter(n => hours['start' + n] && hours['end' + n]).map(n => `${hours['start' + n]}〜${hours['end' + n]}`).join('、');
  const ap = areaPath(s), path = shopPath(id), where = [s.area, s.genre].filter(Boolean).join(' ／ ');
  const facts = [['エリア', ap ? h`<a href="${ap}">${s.area}</a>` : s.area], ['ジャンル', s.genre && h`<a href="${genrePath(s.genre)}">${s.genre}</a>`], ['住所', addr(s)], ['予算の目安', s.budget], ['営業時間の目安', time], ['定休日', closed.join('、')], ['使いやすい場面', scenes.join('、')], ['満足度', s.taste > 0 && stars(s.taste)]].filter(x => x[1]);
  const priced = s.budget && {priceRange: s.budget};
  return page(u, {
    title: s.name + (where && `（${where}）`), path, index: isListed(s), script: '/shop.js',
    desc: s.own ? cut(s.own, 110) : `${s.name}の住所、ジャンル、営業時間の目安、口コミ。${addr(s)}`,
    crumbs: [...(ap ? [[s.area, ap]] : []), ...(ap && s.genre ? [[s.genre, areaPath(s, s.genre)]] : []), [s.name]],
    data: [{'@context': 'https://schema.org', '@type': 'Restaurant', name: s.name, url: SITE + path, ...(s.address && {address: {'@type': 'PostalAddress', addressCountry: 'JP', addressRegion: s.pref, addressLocality: s.city, streetAddress: addr(s)}}), ...(s.genre && {servesCuisine: s.genre}), ...priced, ...(s.lat != null && s.lng != null && {geo: {'@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng}})}],
    body: h`<article id="shop" data-id="${id}" data-name="${s.name}" data-area="${s.area}" data-genre="${s.genre}" data-lat="${s.lat}" data-lng="${s.lng}">
<h1>${s.name}</h1>
<p class="sub">${where}</p>
<div class="acts"><button type="button" class="btn line" id="fav" aria-pressed="false">お気に入りに入れる</button><button type="button" class="btn line" id="went" aria-pressed="false">行った店に記録する</button></div>
${s.own && h`<section class="own"><h2>おかログの感想</h2><p class="say">${s.own}</p></section>`}
${s.memo && h`<section class="own"><h2>メモ</h2><p class="say">${s.memo}</p></section>`}
<section><h2>お店の情報</h2><dl class="facts">${facts.map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
<p class="note">${s.updated && day(s.updated) && `最終更新：${day(s.updated)}。`}営業時間や価格は変わることがあります。行く前にお店へご確認ください。</p>
${s.lat != null && s.lng != null && h`<div id="map" class="map"><button type="button" class="btn" id="map-open">地図を見る</button></div>`}
<p class="links"><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(s.name + ' ' + s.address)}" target="_blank" rel="noopener">Googleマップで開く</a>${links.map(l => h`<a href="${l.url}" target="_blank" rel="noopener nofollow">${l.label}</a>`)}</p></section>
<section id="review"><h2>口コミ</h2><div id="reviews">${reviews.length ? h`<ul class="rv">${reviews.map(r => h`<li><p class="by"><b>${r.nickname || '名無しさん'}</b>${r.rel === 'staff' && h`<span class="tag">お店の関係者</span>`}${r.rating > 0 && stars(r.rating)}<time>${day(r.at)}</time></p>${r.ate && h`<p>食べたもの：${r.ate}</p>`}<p class="say">${r.text}</p></li>`)}</ul>` : h`<p>まだ口コミがありません。</p>`}</div></section>
${near.length > 0 && h`<section><h2>近くの店</h2><ul class="cards">${near.map(x => card(x, `${x.area}　約${x.d < 1 ? Math.max(10, Math.round(x.d * 100) * 10) + 'm' : x.d.toFixed(1) + 'km'}`))}</ul></section>`}
${kin.length > 0 && h`<section><h2>${s.pref}の${s.genre}</h2><ul class="cards">${kin.map(x => card(x, x.area))}</ul></section>`}
<p class="note"><a href="/contact?shop=${encodeURIComponent(id)}">情報が違う・掲載をやめてほしいときの連絡</a></p>
</article>`});
}

// ---------- エリア・ジャンル ----------
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) || 0) + r.n); } return [...m].sort((a, b) => b[1] - a[1]); };
const chips = items => h`<ul class="chips">${items.map(([href, name, n]) => h`<li><a href="${href}">${name}<small>${n}</small></a></li>`)}</ul>`;
const rank = shops => shops.sort((a, b) => isListed(b) - isListed(a) || !!b.own - !!a.own || b.taste - a.taste);

async function areaTop(u, env) {
  const rows = await all(env, "SELECT pref,city,area,genre,COUNT(*) n FROM shops WHERE st='ok' GROUP BY pref,city,area,genre");
  const prefs = group(rows, r => areaPath(r) && r.pref);
  return page(u, {title: 'エリアとジャンルから探す', desc: 'おかログに載っているお店を、エリアとジャンルから探せます。', path: '/area', index: false, crumbs: [['エリア一覧']],
    body: h`<h1>エリアとジャンルから探す</h1><section><h2>ジャンル</h2>${chips(group(rows, r => r.genre).map(([g, n]) => [genrePath(g), g, n]))}</section>${prefs.map(([p]) => h`<section><h2>${p}</h2>${areaChips(rows.filter(r => r.pref === p))}</section>`)}`});
}
const areaChips = rows => { const name = new Map(); const list = group(rows, r => { const p = areaPath(r); name.set(p, r.city === r.area || r.city === '大阪市' ? r.area : r.city + r.area); return p; }); return chips(list.map(([p, n]) => [p, name.get(p), n])); };

async function area(u, env, seg) {
  if (!seg.length) return areaTop(u, env);
  if (seg.length > 4) return lost(u);
  const [pref, city, name, genre] = [unslug('pref', seg[0]), ...seg.slice(1, 3).map(s => unslug('place', s)), ...(seg[3] ? [unslug('genre', seg[3])] : [])];
  if ([pref, city, name, genre].slice(0, seg.length).some(x => !x)) return lost(u);
  if (seg.length < 3) { // 県・市までのアドレス：その中のエリアの一覧
    const rows = await all(env, `SELECT pref,city,area,genre,COUNT(*) n FROM shops WHERE st='ok' AND pref=?${city ? ' AND city=?' : ''} GROUP BY pref,city,area,genre`, pref, ...(city ? [city] : []));
    if (!rows.some(areaPath)) return lost(u);
    const at = city || pref; return page(u, {title: at + 'のエリア', desc: `${at}のお店をエリアから探せます。`, path: '/area/' + seg.join('/'), index: false, crumbs: [['エリア一覧', '/area'], [at]], body: h`<h1>${at}のエリア</h1>${areaChips(rows)}`});
  }
  const here = {pref, city, area: name}, path = areaPath(here, genre);
  if (path !== '/area/' + seg.join('/')) return move(u, path);
  const inArea = await all(env, `SELECT ${ROW} FROM shops WHERE st='ok' AND pref=? AND city=? AND area=? ORDER BY no`, pref, city, name);
  const shops = genre ? inArea.filter(s => s.genre === genre) : inArea; if (!shops.length) return lost(u);
  const at = city === name || city === '大阪市' ? name : city + name, title = genre ? `${at}の${genre}` : `${at}のお店`;
  const kinds = group(inArea.map(s => ({...s, n: 1})), s => s.genre).filter(([g]) => g !== genre);
  return page(u, {title: `${title} ${shops.length}件`, desc: `${title}${shops.length}件。${shops.slice(0, 4).map(s => s.name).join('、')}など。`, path, index: enough(shops),
    crumbs: [['エリア一覧', '/area'], [pref, '/area/' + slug('pref', pref)], [at, genre && areaPath(here)], ...(genre ? [[genre]] : [])],
    body: h`<h1>${title}</h1><p class="sub">${shops.length}件</p><ul class="cards">${rank(shops).map(s => card(s))}</ul>${kinds.length > 0 && h`<section><h2>${at}のほかのジャンル</h2>${chips(kinds.map(([g, n]) => [areaPath(here, g), g, n]))}</section>`}`});
}

async function genre(u, env, seg) {
  if (!seg.length) return move(u, '/area');
  const g = seg.length === 1 && unslug('genre', seg[0]); if (!g) return lost(u);
  if (genrePath(g) !== '/genre/' + seg[0]) return move(u, genrePath(g));
  const shops = await all(env, `SELECT ${ROW} FROM shops WHERE st='ok' AND genre=? ORDER BY no`, g); if (!shops.length) return lost(u);
  const name = new Map(shops.map(s => [areaPath(s, g), s.city === s.area || s.city === '大阪市' ? s.area : s.city + s.area]));
  return page(u, {title: `${g}のお店 ${shops.length}件`, desc: `おかログに載っている${g}のお店${shops.length}件。${shops.slice(0, 4).map(s => s.name).join('、')}など。`, path: genrePath(g), index: enough(shops), crumbs: [['エリア一覧', '/area'], [g]],
    body: h`<h1>${g}のお店</h1><p class="sub">${shops.length}件</p><section><h2>エリアで絞る</h2>${chips(group(shops.map(s => ({...s, n: 1})), s => areaPath(s, g)).map(([p, n]) => [p, name.get(p), n]))}</section><section><h2>お店</h2><ul class="cards">${rank(shops).map(s => card(s, `${s.area}　${addr(s)}`))}</ul></section>`});
}

// ---------- sitemap ----------
async function sitemap(u, env) {
  const shops = (await all(env, `SELECT ${ROW} FROM shops WHERE st='ok' AND own!='' ORDER BY no`)).filter(isListed), sets = new Map();
  for (const s of shops) for (const p of [areaPath(s), areaPath(s) && s.genre && areaPath(s, s.genre), genrePath(s.genre)]) if (p) sets.set(p, [...(sets.get(p) || []), s]);
  const date = list => list.map(s => s.updated).sort().pop()?.slice(0, 10), rows = [['/', ''], ...shops.map(s => [shopPath(s.id), date([s])]), ...[...sets].filter(([, l]) => enough(l)).map(([p, l]) => [p, date(l)])];
  const xml = h`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.map(([p, d]) => h`<url><loc>${SITE + p}</loc>${/^\d{4}-\d\d-\d\d$/.test(d) && h`<lastmod>${d}</lastmod>`}</url>
`)}</urlset>`;
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' + xml.s, {headers: {'content-type': 'application/xml; charset=utf-8', 'x-content-type-options': 'nosniff', ...(isMain(u) ? {} : {'x-robots-tag': 'noindex'})}});
}

const serve = make => async ctx => {
  const u = new URL(ctx.request.url);
  try {
    if (!['GET', 'HEAD'].includes(ctx.request.method)) return new Response('Method Not Allowed', {status: 405, headers: {allow: 'GET, HEAD'}});
    if (!ctx.env.DB) throw new Bad('DB', 503);
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) return move(u, '/' + u.pathname.split('/').filter(Boolean).join('/') + u.search);
    let seg; try { seg = u.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent); } catch { return lost(u); }
    return await cached(ctx, u.pathname, () => make(u, ctx.env, seg));
  } catch (e) {
    console.error(e);
    const r = page(u, {title: 'ただいま表示できません', desc: '', index: false, crumbs: [], status: 503, body: h`<h1>ただいま表示できません</h1><p>時間をおいて、もう一度開いてください。</p>`});
    r.headers.set('retry-after', '300'); r.headers.set('cache-control', 'no-store'); return r;
  }
};
export const shopPage = serve((u, env, seg) => seg.length === 1 && /^[\w-]{1,64}$/.test(seg[0]) ? shop(u, env, seg[0]) : lost(u));
export const areaPage = serve(area);
export const genrePage = serve(genre);
export const sitemapPage = serve(sitemap);
