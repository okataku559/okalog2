// 手元での確認用サーバー： node dev.mjs [ポート]   保存はメモリの中だけで、止めると消える
// 店のデータは tools/out/（tools/export_d1.py で作る）があれば読み込む
// --fake を付けると、ログインと Firestore もまねる（検証用の Firebase へ書き込まずに管理の画面を試せる）
//   画面の右下の選択で、オーナー・編集者・会員・ログアウトを切り替える
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
import {makeDB, seed, route, token, ROOT} from './tools/harness.mjs';
const fake = process.argv.includes('--fake'), port = +process.argv.slice(2).find(a => /^\d+$/.test(a)) || 4193;
execFileSync('sh', [path.join(ROOT, 'build.sh')], {stdio: 'ignore'});
const {db, D1} = makeDB(), n = seed(db), env = {DB: D1}, dist = path.join(ROOT, 'dist');
const T = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', xml: 'text/xml', txt: 'text/plain; charset=utf-8', csv: 'text/csv'};
const swap = t => fake ? t.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-\w+\.js/g, '/__fake.js') : t;
http.createServer(async (q, s) => {
  const host = q.headers.host || 'localhost:' + port, u = new URL(q.url, 'http://' + host), send = (code, head, body) => { s.writeHead(code, head); s.end(q.method === 'HEAD' ? undefined : body); };
  try {
    if (fake && u.pathname === '/__fake.js') return send(200, {'content-type': T.js}, fs.readFileSync(path.join(ROOT, 'tools/fake_firebase.js')));
    if (fake && u.pathname === '/__token') return send(200, {'content-type': T.txt}, await token(u.searchParams.get('uid'), {project: 'okalog2-staging'}));
    const body = []; for await (const c of q) body.push(c);
    const r = await route(new Request(u, {method: q.method, headers: {...q.headers, 'cf-connecting-ip': q.socket.remoteAddress}, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(body)}), env);
    if (r) return send(r.status, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
    // Cloudflare Pages と同じく .html を省いたアドレスにそろえる
    const p = decodeURIComponent(u.pathname);
    if (/(^|\/)index\.html$/.test(p)) return send(308, {location: p.replace(/index\.html$/, '') + u.search});
    if (p.endsWith('.html')) return send(308, {location: p.slice(0, -5) + u.search});
    const f = [p === '/' ? '/index.html' : p, p + '.html'].map(x => path.join(dist, x)).find(x => x.startsWith(dist + path.sep) && fs.existsSync(x) && fs.statSync(x).isFile());
    const file = f || path.join(dist, '404.html'), ext = file.split('.').pop(), data = fs.readFileSync(file);
    send(f ? 200 : 404, {'content-type': T[ext] || 'application/octet-stream', 'cache-control': 'no-cache'}, ['html', 'js'].includes(ext) ? swap(data.toString()) : data);
  } catch (e) { console.error(e); send(500, {'content-type': T.txt}, 'error'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}  店のデータ：${n ? '読み込み済み' : 'なし'}${fake ? '（ログインはまね）' : ''}`));
