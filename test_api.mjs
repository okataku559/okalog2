// 試験： node test_api.mjs   グループごとに別のプロセスで同時に動かす（1つ60秒まで）。外部へは通信しない
// 「全ページ」は tools/out/ の SQL（tools/export_d1.py で作る）があるときだけ動く
import {spawn, execFileSync} from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const me = fileURLToPath(import.meta.url), name = process.argv[2];
const SHOP = {name: 'てすと食堂', prefecture: '大阪府', city: '大阪市', area: '堀江・南船場', address: '大阪府大阪市西区1-1', genre: 'ラーメン', budget: '〜1,000円', lat: 34.67, lng: 135.49, scenes: ['一人で'], businessHours: {start1: '11:00', end1: '14:00'}, closedDays: ['月'], links: [{label: '食べログ', url: 'https://tabelog.com/osaka/1/'}], memo: '食べログ百名店 の転記', own: '', taste: 4};
const SUB = {name: '新しい食堂', pref: '大阪府', address: '大阪市西区南堀江1-2-3', genre: 'カレー', ate: 'ビーフカレー', text: 'スパイスがしっかり効いていて、ごはんの量も選べました。昼どきは少し並びますが回転は早いです。', rel: 'guest', visited: true, agree: true};
const RV = {text: 'おいしかったです', rating: 5, nickname: 'たろう', rel: 'guest', visited: true, agree: true}, LONG = '自分の言葉の感想です。'.repeat(8);
const XSS = `<script>alert(1)</script><img src=x onerror=alert(2)>"'</script>`;

const GROUPS = {
  async 投稿と承認({ok, call, owner, html, db}) {
    let r = await call('submit', SUB); ok('店の登録を送れる', r.s === 200, r);
    r = await call('reviews', {...RV, shop: 'none'}); ok('ない店への口コミは断る', r.s === 404, r);
    const id = (await call('shops/save', SHOP, {as: 'u-editor'})).j.id; ok('編集者は店を追加できる', !!id);
    r = await call('reviews', {...RV, shop: id, text: '秘密の口コミ'}); ok('口コミを送れる（確認待ち）', r.s === 200 && r.j.wait, r);
    const places = ['/api/shops', '/api/picks', '/api/reviews?shop=' + id, '/shop/' + id, '/area', '/area/osaka/osaka/horie', '/genre/curry', '/genre/ramen', '/sitemap.xml'];
    const leak = async who => { for (const p of places) { const x = await html(p, {as: who}); if (/新しい食堂|ビーフカレー|スパイス|秘密の口コミ/.test(x.t)) return p; } return ''; };
    ok('承認前の投稿はどこにも出ない（ログインなし）', !await leak()); ok('承認前の投稿はどこにも出ない（ほかの会員）', !await leak('u-member'));
    const sid = db.prepare('SELECT id FROM submissions').get().id; ok('承認前の投稿の番号を開いても404', (await html('/shop/' + sid)).s === 404);
    const q = (await call('admin', undefined, owner)).j; ok('オーナーは確認待ちを見られる', q.subs.length === 1 && q.reviews.length === 1, q); ok('住所から市とエリアを推測する', q.subs[0].guess.city === '大阪市' && q.subs[0].guess.area === '堀江・南船場', q.subs[0].guess);
    ok('確認待ちの件数', (await call('admin/count', undefined, owner)).j.n === 2);
    await html('/shop/' + id); // 控えを作っておく
    r = await call('admin', {type: 'review', id: q.reviews[0].id, act: 'ok'}, owner); ok('口コミを載せる', r.s === 200, r); ok('載せるとすぐ店のページに出る', (await html('/shop/' + id)).t.includes('秘密の口コミ')); ok('APIにも出る', (await call('reviews?shop=' + id)).j.reviews.length === 1);
    r = await call('admin', {type: 'sub', id: sid, act: 'ok', data: {...SHOP, name: '新しい食堂', genre: 'カレー', area: ''}}, owner); ok('エリアが空なら載せない', r.s === 400, r);
    r = await call('admin', {type: 'sub', id: sid, act: 'ok', data: {...SHOP, name: '新しい食堂', genre: 'カレー', memo: ''}}, owner); ok('店の投稿を載せる', r.s === 200, r);
    let p = await html('/shop/' + sid); ok('店ページができ、文章は口コミとして出る', p.s === 200 && p.t.includes('スパイス') && p.t.includes('ビーフカレー') && !p.t.includes('感想は準備中'), p.s); ok('エリアとジャンルのページにも出る', (await html('/area/osaka/osaka/horie/curry')).t.includes('新しい食堂'));
    r = await call('admin', {type: 'sub', id: sid, act: 'ok', data: {...SHOP, name: '二重'}}, owner); ok('二重の承認は断る', r.s === 404, r);
    await call('submit', {...SUB, name: '断る店'}); const no = db.prepare("SELECT id FROM submissions WHERE st='wait'").get().id; await call('admin', {type: 'sub', id: no, act: 'no'}, owner); ok('載せないとどこにも出ない', !(await html('/api/shops')).t.includes('断る店'));
    await call('admin', {type: 'sub', id: no, act: 'back'}, owner); ok('確認待ちに戻せる', db.prepare('SELECT st FROM submissions WHERE id=?').get(no).st === 'wait');
    r = await call('submit', {...SUB, name: 'てすと食堂（西区）', genre: 'ラーメン'}); ok('同じ店は案内を返す', r.s === 409 && r.j.same.id === id && r.j.error.includes('口コミを書きますか'), r); r = await call('submit', {...SUB, name: 'てすと食堂', other: true}); ok('別の店としてなら送れる', r.s === 200, r);
    const dup = (await call('admin', undefined, owner)).j.subs.find(s => s.name === 'てすと食堂'); ok('承認画面に同じ名前の店が出る', dup.same[0]?.id === id); await call('admin', {type: 'sub', id: dup.id, act: 'merge', shop: id}, owner); ok('今ある店の口コミとして載せられる', (await call('reviews?shop=' + id)).j.reviews.length === 2 && !(await html('/shop/' + dup.id)).t.includes('てすと'));
    r = await call('report', {kind: 'remove', shop: id, text: '掲載をやめてください 03-1234-5678', mail: 'a@example.com'}); ok('連絡を送れる', r.s === 200, r); ok('連絡はオーナーだけに見える', (await call('admin', undefined, owner)).j.reports.length === 1 && !(await html('/api/reviews?shop=' + id)).t.includes('example.com'));
    const rep = db.prepare('SELECT id FROM reports').get().id; await call('admin', {type: 'report', id: rep, act: 'ok'}, owner); ok('対応が済むと一覧から消える', !(await call('admin', undefined, owner)).j.reports.length);
    db.exec("UPDATE submissions SET st='no',done='2020-01-01'; UPDATE reports SET done='2020-01-01'; INSERT INTO hits VALUES('2020-01-01','x','shop',1); INSERT INTO salts VALUES('2020-01-01','x')"); await call('admin', undefined, owner); ok('期限が来たものは消える', ['submissions', 'reports'].every(t => !db.prepare('SELECT 1 FROM ' + t).all().length) && !db.prepare("SELECT 1 FROM hits WHERE day='2020-01-01' UNION SELECT 1 FROM salts WHERE day='2020-01-01'").all().length);
  },

  async 入力の検査({ok, call, db, raw}) {
    const id = (await call('shops/save', SHOP, {as: 'u-owner'})).j.id; let n = 0; const ip = () => '10.0.0.' + ++n;
    for (const [t, x] of [['店名なし', {name: ' '}], ['都道府県', {pref: '火星'}], ['住所なし', {address: ''}], ['ジャンル', {genre: 'x'}], ['食べたものなし', {ate: ''}], ['感想が29文字', {text: 'あ'.repeat(29)}], ['感想が空白で水増し', {text: 'あ' + ' '.repeat(50)}], ['長すぎ', {text: 'あ'.repeat(1001)}], ['行った確認なし', {visited: false}], ['同意なし', {agree: 'yes'}], ['関係なし', {rel: ''}],
      ['電話番号', {text: SUB.text + '電話は０６－１２３４－５６７８'}], ['電話番号（続けて数字）', {text: SUB.text + '090-1234-5678 2名'}], ['電話番号（空白）', {text: SUB.text + '090 1234 5678'}], ['国番号', {text: SUB.text + '+81 90-1234-5678'}], ['メール', {text: SUB.text + 'a＠b.com'}], ['URL', {text: SUB.text + 'https://a.jp'}], ['URL（http なし）', {ate: 'evil.com を見て'}], ['ニックネームに電話', {nickname: '09012345678'}], ['運営のふり', {nickname: 'おかログ運営'}], ['危険な公式サイト', {site: 'javascript:alert(1)'}], ['予算', {budget: '0円'}]]) { const r = await call('submit', {...SUB, ...x}, {ip: ip()}); ok('登録を断る：' + t, r.s === 400, r); }
    for (const [t, x] of [['価格の数字', {text: SUB.text + '1,000 1500円と2,000円。2026/08/02の11:00に行きました'}], ['郵便番号', {address: '060-0001 札幌市中央区1-1'}], ['番地', {address: '大阪市西区1丁目10番10-1001号'}], ['30文字ちょうど', {text: 'あ'.repeat(30)}]]) { const r = await call('submit', {...SUB, name: t, ...x}, {ip: ip()}); ok('登録できる：' + t, r.s === 200, r); }
    for (const [t, x] of [['空', {text: ''}], ['評価6', {rating: 6}], ['評価が文字', {rating: '5'}], ['URL', {text: 'www.a.jp'}], ['関係なし', {rel: null}], ['同意なし', {agree: false}]]) { const r = await call('reviews', {...RV, shop: id, ...x}, {ip: ip()}); ok('口コミを断る：' + t, r.s === 400, r); }
    const c = () => db.prepare('SELECT (SELECT COUNT(*) FROM submissions)+(SELECT COUNT(*) FROM reviews)+(SELECT COUNT(*) FROM reports) n').get().n, before = c();
    for (const p of ['submit', 'reviews', 'report']) ok('機械の送信は保存しない：' + p, (await call(p, {...SUB, hp: 'x'}, {ip: ip()})).s === 200 && c() === before);
    let r = await call('submit', SUB, {origin: 'https://evil.test'}); ok('ほかのサイトからは断る', r.s === 403, r); r = await call('submit', SUB, {origin: null}); ok('送り元が分からなければ断る', r.s === 403, r);
    r = await raw('/api/submit', {method: 'POST', body: '{', headers: {origin: 'https://okalog.app', 'content-type': 'application/json'}}); ok('壊れた送信は断る', r.status === 400); r = await raw('/api/submit', {method: 'POST', body: JSON.stringify(SUB), headers: {origin: 'https://okalog.app', 'content-type': 'text/plain'}}); ok('JSON以外は断る', r.status === 403);
    ok('大きすぎる送信は断る', (await call('submit', {...SUB, memo: 'あ'.repeat(13000)}, {ip: ip()})).s === 413); ok('使えない方法は断る', (await raw('/api/shops', {method: 'DELETE'})).status === 405 && (await raw('/shop/' + id, {method: 'POST'})).status === 405); ok('ない入口は404', (await call('constructor')).s === 404 && (await call('__proto__', {})).s === 404);
    r = await call('report', {kind: 'x', text: 'a'}, {ip: ip()}); ok('連絡の用件を確かめる', r.s === 400); r = await call('report', {kind: 'other', text: 'a', mail: 'x'}, {ip: ip()}); ok('連絡のメールの形を確かめる', r.s === 400);
  },

  async 上限({ok, call, db}) {
    const id = (await call('shops/save', SHOP, {as: 'u-owner'})).j.id, run = async (k, n, f, o) => { const s = []; for (let i = 0; i < n; i++) s.push((await call(k, f(i), o)).s); return s.join(); };
    ok('店の登録は1日5件まで', await run('submit', 6, i => ({...SUB, name: '店その' + i}), {ip: '203.0.113.7'}) === '200,200,200,200,200,429'); ok('口コミは1日10件まで', await run('reviews', 11, () => ({...RV, shop: id}), {ip: '203.0.113.7'}) === Array(10).fill(200).join() + ',429'); ok('連絡は1日5件まで', await run('report', 6, () => ({kind: 'other', text: 'a'}), {ip: '203.0.113.7'}) === '200,200,200,200,200,429');
    ok('ほかの回線は止まらない', (await call('submit', {...SUB, name: '別回線'}, {ip: '203.0.113.8'})).s === 200);
    ok('IPv6は末尾を変えても同じ回線', await run('report', 6, i => ({kind: 'other', text: 'a'}), {ip: '2001:db8:1:2::1'}) === '200,200,200,200,200,429' && (await call('report', {kind: 'other', text: 'a'}, {ip: '2001:0db8:1:2:9:9:9:9'})).s === 429 && (await call('report', {kind: 'other', text: 'a'}, {ip: '2001:db8:1:3::1'})).s === 200);
    ok('ログインした会員にも上限がある', await run('reviews', 11, () => ({...RV, shop: id}), {ip: '203.0.113.9', as: 'u-member'}) === Array(10).fill(200).join() + ',429'); ok('断られる送信も60回で止まる', (await run('submit', 61, () => ({...SUB, name: 'てすと食堂'}), {ip: '203.0.113.10'})).endsWith('409,429'));
    const all = JSON.stringify(['hits', 'salts', 'submissions', 'reviews', 'reports'].map(t => db.prepare('SELECT * FROM ' + t).all())); ok('IPアドレスはどこにも保存しない', !/203\.0\.113|2001:|:db8/.test(all));
    const who = db.prepare('SELECT DISTINCT who FROM hits').all().length; db.exec("UPDATE salts SET salt='別の日の乱数'"); await call('report', {kind: 'other', text: 'a'}, {ip: '203.0.113.7'}); ok('乱数が変わると同じ回線も別の値になる', db.prepare('SELECT DISTINCT who FROM hits').all().length === who + 1);
  },

  async 権限({ok, call, db, token, raw, asked}) {
    const id = (await call('shops/save', SHOP, {as: 'u-owner'})).j.id, OWN = {type: 'sub', id: 'x', act: 'no'};
    const bad = {'別プロジェクト': await token('u-owner', {project: 'okalog2-staging'}), '期限切れ': await token('u-owner', {claims: {exp: Math.floor(Date.now() / 1000) - 1}}), '偽の鍵': await token('u-owner', {wrongKey: true}), '未来の発行': await token('u-owner', {claims: {iat: Date.now() / 1000 + 900}}), '署名なし': (await token('u-owner', {head: {alg: 'none'}})).replace(/[^.]+$/, ''), 'HS256': await token('u-owner', {head: {alg: 'HS256'}}), '知らない鍵の番号': await token('u-owner', {head: {kid: 'zz'}}), '発行元だけ違う': await token('u-owner', {claims: {iss: 'https://securetoken.google.com/evil'}}), '利用者なし': await token('', {}), '番号に記号': await token('../u-owner'), 'でたらめ': 'a.b.c'};
    const good = await token('u-member'), p = good.split('.'); bad['中身の書き換え'] = [p[0], Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(p[1], 'base64url')), sub: 'u-owner'})).toString('base64url'), p[2]].join('.');
    for (const [n, t] of Object.entries(bad)) { const r = [await call('admin', undefined, {t}), await call('admin', OWN, {t}), await call('shops/delete', {id}, {t}), await call('shops/save', SHOP, {t})]; ok('断る：' + n, r.every(x => x.s === 401), r.map(x => x.s)); }
    const OPS = [['admin', undefined, 3], ['admin/count', undefined, 3], ['admin', OWN, 3], ['shops/delete', {id: 'x'}, 3], ['shops/keep', {id: 'x'}, 3], ['shops/clear', {sure: 'すべての店を消す'}, 3], ['shops/flags', undefined, 2], ['shops/save', {...SHOP, id: 'x'}, 2], ['shops/own', {id: 'x', own: 'a'}, 2], ['shops/locate', {id: 'x', lat: 1, lng: 1}, 2], ['shops/ask-delete', {id: 'x'}, 2]];
    for (const [path, b, level] of OPS) { const s = []; for (const as of [undefined, 'u-member', 'u-nobody', 'u-editor']) s.push((await call(path, b, {as})).s); ok(`${path}（${b ? '書く' : '読む'}）は${level === 3 ? 'オーナー' : '編集者以上'}だけ`, s[0] === 401 && s[1] === 403 && s[2] === 403 && (level === 3 ? s[3] === 403 : s[3] !== 403 && s[3] !== 401), s); }
    ok('断られた操作で店は変わらない', db.prepare("SELECT COUNT(*) n FROM shops WHERE st='ok'").get().n === 1);
    asked.length = 0; await call('admin', undefined, {as: 'u-owner', host: 'staging-next.okalog-ag1.pages.dev', project: 'okalog2-staging'}); ok('確認用サイトは検証用のプロジェクトを見る', asked.some(u => u.includes('/okalog2-staging/')) && !asked.some(u => u.includes('/okalog2/')), asked); ok('確認用サイトで本番のトークンは使えない', (await call('admin', undefined, {as: 'u-owner', host: 'staging-next.okalog-ag1.pages.dev'})).s === 401);
    // 削除依頼
    await call('shops/ask-delete', {id}, {as: 'u-editor'}); ok('削除依頼の印は編集者以上だけ、本人には mine', (await call('shops/flags', undefined, {as: 'u-editor'})).j.flags[0].mine === true && (await call('shops/flags', undefined, {as: 'u-owner'})).j.flags[0].mine === false); ok('公開APIに依頼した人は出ない', !/u-editor|del_by/.test(JSON.stringify((await call('shops')).j)));
    await call('shops/keep', {id}, {as: 'u-owner'}); ok('依頼を却下できる', !(await call('shops/flags', undefined, {as: 'u-owner'})).j.flags.length);
    // 口コミの本人
    db.prepare("INSERT INTO reviews(id,shop,uid,nickname,text,rating,st,at) VALUES('r1',?,'u-member','会員','前からある口コミ',5,'ok','2026-08-01T00:00:00Z')").run(id); await call('shops/locate', {id, lat: 34.6, lng: 135.4}, {as: 'u-owner'});
    const pub = (await call('reviews?shop=' + id)).j.reviews[0]; ok('公開APIに uid は出ない', pub.id === 'r1' && !('uid' in pub) && !('mine' in pub), pub); let r = (await call('reviews?shop=' + id, undefined, {as: 'u-member'})).j.reviews[0]; ok('本人には mine が付く', r.mine === true && r.can === true && !('uid' in r), r); r = (await call('reviews?shop=' + id, undefined, {as: 'u-other'})).j.reviews[0]; ok('ほかの会員には付かない', r.mine === false && r.can === false && !('uid' in r), r);
    ok('ログイン中の返事は控えに残らない', !('mine' in (await call('reviews?shop=' + id)).j.reviews[0]));
    ok('ほかの人は直せない・消せない', (await call('reviews/edit', {id: 'r1', text: 'x'}, {as: 'u-other'})).s === 404 && (await call('reviews/delete', {id: 'r1'}, {as: 'u-other'})).s === 403 && (await call('reviews/edit', {id: 'r1', text: 'x'})).s === 401 && (await call('reviews/delete', {id: 'r1'})).s === 401);
    await call('reviews/edit', {id: 'r1', text: '直した口コミ', rating: 4}, {as: 'u-member'}); ok('本人が直すと確認待ちに戻り、公開側から外れる', !(await call('reviews?shop=' + id)).j.reviews.length && (await call('reviews?shop=' + id, undefined, {as: 'u-member'})).j.reviews[0].wait && !(await call('reviews?shop=' + id, undefined, {as: 'u-other'})).j.reviews.length);
    await call('reviews/delete', {id: 'r1'}, {as: 'u-member'}); ok('本人が消すとデータも消える', !db.prepare("SELECT 1 FROM reviews WHERE id='r1'").all().length);
    r = await call('reviews', {...RV, shop: id}, {as: 'u-editor'}); ok('編集者の口コミはすぐ載る', r.j.wait === false && (await call('reviews?shop=' + id)).j.reviews.length === 1, r);
    await call('shops/delete', {id}, {as: 'u-owner'}); ok('店を消すとページもAPIも出ない', (await raw('/shop/' + id)).status === 404 && !(await call('shops')).j.shops.length && !(await call('reviews?shop=' + id)).j.reviews.length);
    await call('shops/save', SHOP, {as: 'u-owner'}); r = await call('shops/clear', {sure: 'はい'}, {as: 'u-owner'}); ok('全部消すには決まった言葉が要る', r.s === 400); r = await call('shops/clear', {sure: 'すべての店を消す'}, {as: 'u-owner'}); ok('全部消せる（オーナー）', r.j.n === 1, r);
  },

  async 文字の安全({ok, call, html, db, owner}) {
    const x = {...SHOP, name: 'N' + XSS, area: 'A' + XSS.slice(0, 30), city: 'C<b>', genre: 'G"<i>', address: XSS, own: XSS + LONG, memo: XSS, budget: '<b>', links: [{label: XSS.slice(0, 20), url: 'https://a.test/"><script>alert(1)</script>'}]};
    const id = (await call('shops/save', x, {as: 'u-owner'})).j.id; await call('reviews', {...RV, shop: id, text: XSS, nickname: '<b>"x'}, {as: 'u-editor'});
    const urls = [...new Set([...(await html('/shop/' + id)).t.matchAll(/href="(\/(?:area|genre|shop)[^"]*)"/g)].map(m => m[1]))]; ok('店ページからエリアとジャンルへ行ける', urls.length > 3, urls);
    for (const u of ['/shop/' + id, ...urls, '/sitemap.xml']) { const r = await html(u), t = r.t.replace(/<script type="application\/ld\+json">([^<]*)<\/script>/g, (m, j) => (JSON.parse(j), '')).replace(/<script type="module" src="\/shop\.js\?v=\d+"><\/script>/, ''); ok('タグとして効かない：' + u.slice(0, 40), r.s === 200 && !/<script|<img src=x|<i>|<b>"x/i.test(t), r.s); }
    ok('危険なリンクは保存しない', (await call('shops/save', {...SHOP, links: [{label: 'x', url: 'javascript:alert(1)'}]}, {as: 'u-owner'})).s === 400); db.prepare('UPDATE shops SET links=? WHERE id=?').run('[{"label":"x","url":"javascript:alert(1)"}]', id); await call('shops/keep', {id}, owner); ok('保存済みの危険なリンクも出さない', !(await html('/shop/' + id)).t.includes('javascript:'));
    const q = "x' OR '1'='1"; ok('SQLとして効かない', (await call('reviews?shop=' + encodeURIComponent(q))).s === 404 && (await html('/shop/' + encodeURIComponent(q))).s === 404 && (await call('shops/own', {id: q, own: 'a'}, {as: 'u-owner'})).s === 404);
  },

  async ページ({ok, call, html, db, raw, D1}) {
    const add = async o => (await call('shops/save', {...SHOP, ...o}, {as: 'u-owner'})).j.id, a = await add({name: '短い店', own: 'あ'.repeat(79)}), no = async u => /name="robots" content="noindex/.test((await html(u)).t), map = async () => (await html('/sitemap.xml')).t;
    ok('感想79文字は検索に出さない', await no('/shop/' + a) && !(await map()).includes(a)); await call('shops/own', {id: a, own: 'あ'.repeat(80)}, {as: 'u-owner'}); const P = await html('/shop/' + a); ok('80文字で検索に出る（控えが残らない）', !/noindex/.test(P.t) && !P.h.get('x-robots-tag') && (await map()).includes('/shop/' + a));
    ok('正式なアドレスを示す', P.t.includes(`<link rel="canonical" href="https://okalog.app/shop/${a}">`)); const memoOnly = await add({name: 'メモだけの店', own: ''}); ok('メモは店・エリア・ジャンルのページに出る', (await Promise.all(['/shop/' + a, '/shop/' + memoOnly, '/area/osaka/osaka/horie', '/genre/ramen'].map(html))).every(x => x.t.includes('百名店')));
    const ld = [...P.t.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1])); ok('構造化データは事実だけ', ld.some(x => x['@type'] === 'Restaurant' && x.address.addressLocality === '大阪市') && !/rating|review/i.test(JSON.stringify(ld)), ld);
    ok('開いただけでは地図を読み込まない', !/maps\.googleapis\.com\/maps|<iframe/.test(P.t)); ok('食べログはリンクだけ', /<a href="https:\/\/tabelog\.com\/osaka\/1\/"[^>]*nofollow/.test(P.t));
    const L = ['/area/osaka/osaka/horie', '/area/osaka/osaka/horie/ramen', '/genre/ramen'], b = await add({name: '二店目', own: LONG}); ok('2店ならエリア・ジャンルは検索に出さない', (await Promise.all(L.map(no))).every(Boolean) && !(await map()).includes('/area/')); await add({name: '三店目', own: LONG, genre: 'カレー'}); ok('3店でエリアだけ出る', !await no(L[0]) && await no(L[1]) && await no(L[2]) && (await map()).includes(L[0] + '<') && !(await map()).includes(L[1])); await add({name: '四店目', own: LONG}); ok('ジャンルも3店で出る', !await no(L[1]) && !await no(L[2]) && (await map()).includes(L[1] + '<') && (await map()).includes(L[2] + '<'));
    ok('一覧のまとめのページは検索に出さない', await no('/area') && await no('/area/osaka') && await no('/area/osaka/osaka'));
    for (const host of ['okalog-ag1.pages.dev', 'staging-next.okalog-ag1.pages.dev']) { const r = await Promise.all([...L, '/shop/' + a, '/sitemap.xml'].map(u => html(u, {host}))); ok(host + ' は必ず検索に出さない', r.every(x => x.s === 200 && x.h.get('x-robots-tag') === 'noindex') && r.slice(0, 4).every(x => /noindex/.test(x.t))); }
    // 同名エリア
    const k = {own: '', genre: 'カフェ・スイーツ'}; await add({...k, name: '堺の北', city: '堺市', area: '北区'}); await add({...k, name: '京都の北', prefecture: '京都府', city: '京都市', area: '北区'}); await add({...k, name: '神戸の北', prefecture: '兵庫県', city: '神戸市', area: '北区'}); const S = await Promise.all(['/area/osaka/sakai/kita', '/area/kyoto/kyoto/kita', '/area/hyogo/kobe/kita'].map(u => html(u))); ok('同じ名前のエリアが混ざらない', S.every((x, i) => ['堺の北', '京都の北', '神戸の北'].every((n, j) => x.t.includes(n) === (i === j))), S.map(x => x.s));
    // 表にない名前
    await add({...k, name: '未知の店', prefecture: '奈良県', city: '未知/市?#', area: '未知 エリア%', genre: '新しい・ジャンル'}); const un = [...(await html('/genre/' + (await import('./server/slug.js')).slug('genre', '新しい・ジャンル'))).t.matchAll(/href="(\/area\/nara[^"]*)"/g)][0][1]; const U = await html(un); ok('表にない名前でも開ける', U.s === 200 && U.t.includes('未知の店') && /^[\w/-]+$/.test(un), un);
    const {slug, TABLES, unslug} = await import('./server/slug.js'), {GENRES, AREA_TREE, REGIONS} = await import('./constants.js'); for (const [n, t] of Object.entries(TABLES)) { const v = Object.values(t); ok('英字の名前が重ならない：' + n, new Set(v).size === v.length && v.every(x => /^[a-z]+(-[a-z]+)*$/.test(x) && !x.startsWith('x-')), v.filter((x, i) => v.indexOf(x) !== i)); ok('元の名前に戻せる：' + n, Object.keys(t).every(x => unslug(n, slug(n, x)) === x)); }
    ok('今あるジャンル・都道府県・エリアは表にある', GENRES.every(g => TABLES.genre[g]) && REGIONS.every(r => r.prefectures.every(p => TABLES.pref[p])) && Object.values(AREA_TREE).every(c => Object.entries(c).every(([x, y]) => [x, ...y].every(z => TABLES.place[z]))));
    const old = '/genre/x-' + Buffer.from('ラーメン').toString('hex'), m = await raw(old); ok('あとで表に足しても古いURLから移る', m.status === 301 && m.headers.get('location') === 'https://okalog.app/genre/ramen'); const s = await raw('/genre/ramen/'); ok('末尾の / はそろえる', s.status === 301 && s.headers.get('location') === 'https://okalog.app/genre/ramen'); ok('よそのサイトへは移さない', new URL((await raw('//evil.test/')).headers?.get?.('location') || 'https://okalog.app/').hostname === 'okalog.app');
    for (const u of ['/shop/none', '/shop', '/shop/a/b', '/shop/%E0%A4%A', '/area/x/y/z', '/area/osaka/osaka/horie/curry/x', '/area/osaka/osaka/umeda', '/genre/none', '/genre/x-zz', '/genre/x-ff']) { const r = await html(u); ok('404：' + u, r.s === 404 && /noindex/.test(r.t), r.s); }
    // 使い回し
    const r1 = await raw('/shop/' + b), tag = r1.headers.get('etag'), r2 = await raw('/shop/' + b, {headers: {'if-none-match': 'W/' + tag}}); ok('変わっていなければ304', r2.status === 304 && tag); const q0 = D1.stat.queries; await raw('/api/shops'); await raw('/api/shops'); const q1 = D1.stat.queries; await raw('/api/shops'); ok('2回目からはD1を1回しか読まない', D1.stat.queries - q1 === 1, [q1 - q0, D1.stat.queries - q1]); ok('ブラウザには確かめてから使わせる', r1.headers.get('cache-control').includes('must-revalidate')); const h = await raw('/shop/' + b, {method: 'HEAD'}); ok('HEADで本文を返さない', h.status === 200 && !(await h.text()));
    ok('近くの店が距離つきで出る', /近くの店/.test(P.t) === false && (await html('/shop/' + b)).t.includes('約10m'));
  },

  async 設定なし({ok, raw, D1, makeDB}) {
    ok('DBがなければ503', (await raw('/api/shops', {}, {})).status === 503 && (await raw('/shop/x', {}, {})).status === 503); const {db, D1: d} = makeDB(); db.exec('DROP TABLE shops'); const e = console.error; console.error = () => {}; const r = await raw('/api/shops', {}, {DB: d}); console.error = e; const t = await r.text(); ok('中の失敗を外に見せない', r.status === 500 && !/SQL|shops|no such/i.test(t), t);
  },

  async 公開するファイル({ok}) {
    const root = path.dirname(me), out = execFileSync('sh', [path.join(root, 'build.sh')], {encoding: 'utf8'}).trim().split('\n'); ok('公開してよいものだけ', out.every(f => /\.(html|js|css|png)$/.test(f) || ['robots.txt', '_headers', 'store-template.csv'].includes(f)) && !out.some(f => /fake|harness|test|dev|server|sql|rules|README|xlsx|data/i.test(f)), out);
    const src = out.filter(f => /\.(html|js)$/.test(f)).map(f => [f, fs.readFileSync(path.join(root, 'dist', f), 'utf8')]); const miss = []; for (const [f, t] of src) for (const m of t.matchAll(/(?:from\s*|import\()\s*"\.\/([\w.-]+)"|(?:src|href)="\/?([\w-]+\.(?:js|css|png|html))[?#"]/g)) if (!out.includes(m[1] || m[2])) miss.push(f + '→' + (m[1] || m[2])); ok('読み込むファイルがそろっている', !miss.filter(x => !x.endsWith('icon-512.png')).length, miss);
    const bare = src.flatMap(([f, t]) => [...t.matchAll(/"(?:\.?\/)?[\w-]+\.(?:js|css)"/g)].filter(m => !/^https/.test(m[0])).map(m => f + m[0])), V = new Set(src.flatMap(([, t]) => [...t.matchAll(/\.(?:js|css)\?v=(\d+)/g)].map(m => m[1]))); ok('部品のアドレスには、すべて同じ番号が付く', !bare.length && V.size === 1 && fs.readFileSync(path.join(root, 'server/version.js'), 'utf8').includes([...V][0]), bare.slice(0, 5));
    ok('画面から Firestore の店・口コミを使わない', !src.some(([, t]) => /["'`](restaurants|reviews)["'`]\s*[,)]/.test(t.replace(/api\("reviews"|post\("reviews"/g, '').replace(/getElementById\("reviews"\)/g, ''))), src.filter(([, t]) => /"restaurants"/.test(t)).map(x => x[0])); ok('EmailJS は残っていない', !src.some(([, t]) => /emailjs/i.test(t)));
  },

  async 全ページ({ok, html, db, call, seed}) {
    if (!seed(db)) return ok('（飛ばした：tools/out/ がない）', true); const shops = (await call('shops')).j.shops, {shopPath, areaPath, genrePath} = await import('./server/slug.js'); ok('503店', shops.length === 503, shops.length);
    const seen = new Set(shops.map(s => shopPath(s.id))), bad = []; for (const s of shops) { const x = {pref: s.prefecture, city: s.city, area: s.area}; for (const p of [areaPath(x), areaPath(x, s.genre), genrePath(s.genre)]) if (p) seen.add(p); else bad.push(s.id); }
    const made = seen.size; let n = 0; const todo = [...seen, '/area']; while (todo.length) { const u = todo.pop(), r = await html(u); n++; if (r.s !== 200 || !/<h1>/.test(r.t)) bad.push(u + ' ' + r.s); for (const m of r.t.matchAll(/href="(\/(?:shop|area|genre)[^"#?]*)"/g)) if (!seen.has(m[1]) && m[1] !== '/area') { seen.add(m[1]); todo.push(m[1]); } } ok(`すべてのページが200（${n}ページ）`, !bad.length && n > made, bad.slice(0, 5));
    const hex = [...seen].filter(u => u.includes('x-')); ok('今あるデータのURLはすべて英字の名前', !hex.length, hex); const t = await Promise.all(shops.map(s => html(shopPath(s.id)))), plain = x => x.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), lost = shops.filter((s, i) => s.memo && !plain(t[i].t).includes(s.memo)); ok('メモが、どの店ページにも元のまま全文出る', !lost.length, lost.map(s => [s.id, s.memo.slice(0, 80)]).slice(0, 3)); ok('感想がまだない今は、すべて検索に出さない', t.every(x => /noindex/.test(x.t)) && (await html('/sitemap.xml')).t.match(/<loc>/g).length === 1); ok('口コミ7件が移る', db.prepare("SELECT COUNT(*) n FROM reviews WHERE st='ok'").get().n === 7); ok('uid は出ない', !t.some(x => db.prepare('SELECT DISTINCT uid FROM reviews').all().some(r => r.uid && x.t.includes(r.uid))));
  },
};

if (!name) {
  const t0 = Date.now(), run = g => new Promise(done => { const c = spawn(process.execPath, ['--no-warnings', me, g]); let o = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); const t = setTimeout(() => { o += '× 60秒で終わらなかった\n'; c.kill('SIGKILL'); }, 60000); c.on('close', code => { clearTimeout(t); done([g, code, o]); }); });
  const r = await Promise.all(Object.keys(GROUPS).map(run)); for (const [g, , o] of r) console.log(`\n【${g}】\n${o.trim()}`);
  const bad = r.filter(x => x[1] !== 0); console.log(`\n○ ${r.reduce((n, x) => n + (x[2].match(/^○/gm) || []).length, 0)}件　× ${r.reduce((n, x) => n + (x[2].match(/^×/gm) || []).length, 0)}件　${((Date.now() - t0) / 1000).toFixed(1)}秒　${bad.length ? '失敗：' + bad.map(x => x[0]).join('、') : 'すべて成功'}`); process.exit(bad.length ? 1 : 0);
}
const H = await import('./tools/harness.mjs'), {db, D1, stat} = H.makeDB(), env = {DB: D1}; let fail = 0; D1.stat = stat;
const ok = (n, c, x) => { if (!c) fail++; console.log(c ? '○' : '×', n, c ? '' : JSON.stringify(x)?.slice(0, 400) ?? ''); };
const raw = async (p, o = {}, e = env, host = 'okalog.app') => await H.route(new Request(`https://${host}${p}`, {redirect: 'manual', ...o}), e) ?? new Response(null, {status: 404});
const html = async (p, {host, as} = {}) => { const r = await raw(p, as ? {headers: {authorization: 'Bearer ' + await H.token(as)}} : {}, env, host); return {s: r.status, h: r.headers, t: await r.text()}; };
const call = async (p, b, {ip = '192.0.2.1', origin, as, t, host = 'okalog.app', project} = {}) => { const k = t || (as && await H.token(as, {project})); if (origin === undefined) origin = 'https://' + host;
  const r = await raw('/api/' + p, {method: b === undefined ? 'GET' : 'POST', body: b === undefined ? undefined : JSON.stringify(b), headers: {'cf-connecting-ip': ip, 'content-type': 'application/json', ...(origin ? {origin} : {}), ...(k ? {authorization: 'Bearer ' + k} : {})}}, env, host); return {s: r.status, j: await r.json()}; };
try { await GROUPS[name]({ok, call, html, raw, db, D1, owner: {as: 'u-owner'}, token: H.token, asked: H.asked, makeDB: H.makeDB, seed: H.seed}); } catch (e) { ok('途中で止まった', false, String(e.stack)); }
process.exit(fail ? 1 : 0);
