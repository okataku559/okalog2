// 承認画面（オーナー専用）。権限はサーバー側で確かめる。この画面はその結果を出すだけ
import { api } from "./api.js";
import { session } from "./session.js";
import { geocode } from "./maps.js";
import { escapeHtml as e, safeUrl } from "./safe.js";
import { GENRES, BUDGET_RANGES } from "./constants.js";

const state = document.getElementById("state"), app = document.getElementById("app"), login = document.getElementById("login");
let me = null, data = null, shops = [];
const call = async (path, body) => api(path, { body, token: await me.token() });
const when = t => new Date(t).toLocaleString("ja-JP", { dateStyle:"medium", timeStyle:"short" });
const shopLink = (id, name) => `<a href="/shop/${encodeURIComponent(id)}" target="_blank">${e(name || "削除された店")}</a>`;
const rel = r => r === "staff" ? "お店の関係者" : "客";
const opts = (list, now) => [...new Set([...list, ...(now ? [now] : [])])].map(v=> `<option${v === now ? " selected" : ""}>${e(v)}</option>`).join("");
const ops = list => `<p class="ops">${list.map(([act, label, main])=> `<button type="button" data-act="${act}"${main ? ' class="btn"' : ""}>${label}</button>`).join("")}</p>`;

login.addEventListener("click", async ()=>{
  try{
    const [{ auth, googleProvider }, { signInWithPopup }] = await Promise.all([import("./firebase-init.js"), import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")]);
    await signInWithPopup(auth, googleProvider); start();
  }catch(err){ state.textContent = `ログインできませんでした（${err.code || err.message}）`; }
});

async function start(){
  login.hidden = true; state.textContent = "確認しています…";
  try{ me = await session({ force:true }); }catch(err){ state.textContent = "ログインの確認ができませんでした。電波の状態を確かめてください。"; return; }
  if(!me){ state.textContent = "オーナーのアカウントでログインしてください。"; login.hidden = false; return; }
  await load();
}
async function load(){
  try{ [data, { shops }] = await Promise.all([call("admin"), api("shops")]); }
  catch(err){ state.textContent = err.message; app.hidden = true; return; }
  state.textContent = ""; app.hidden = false; render();
}

const sub = s => `<article class="box" data-type="sub" data-id="${e(s.id)}">
  <p class="by"><b>${e(s.name)}</b><span class="tag">${rel(s.rel)}</span><span>${e(s.nickname || "名無しさん")}</span><time>${when(s.at)}</time></p>
  <p>食べたもの：${e(s.ate)}</p><p class="say">${e(s.text)}</p>
  ${safeUrl(s.site) ? `<p>公式サイト：<a href="${e(safeUrl(s.site))}" target="_blank" rel="noopener nofollow">${e(s.site)}</a></p>` : ""}
  ${s.same.length ? `<p class="msg">同じ名前の店があります。同じ店なら、その店の口コミとして載せてください。</p>${s.same.map(x=> `<p class="ops">${shopLink(x.id, x.name)}<span>${e(x.address)}</span><button type="button" data-act="merge" data-shop="${e(x.id)}">この店の口コミとして載せる</button></p>`).join("")}` : ""}
  <details class="write" open><summary>お店の情報を確かめて載せる</summary><div class="form">
    <label>店名<input data-k="name" value="${e(s.name)}"></label><label>都道府県<input data-k="prefecture" value="${e(s.pref)}"></label>
    <label>市区町村<input data-k="city" value="${e(s.guess.city)}"></label><label>エリア<input data-k="area" value="${e(s.guess.area)}" list="areas"></label>
    <label>住所<input data-k="address" value="${e(s.address.startsWith(s.pref) ? s.address : s.pref + s.address)}"></label>
    <label>ジャンル<select data-k="genre">${opts(GENRES, s.genre)}</select></label>
    <label>予算<select data-k="budget"><option value="">未設定</option>${opts(BUDGET_RANGES, s.budget)}</select></label>
    <label>おかログの感想（任意）<small>投稿した人の文章は口コミとして載ります。ここには運営の感想だけを書きます</small><textarea data-k="own" rows="4"></textarea></label>
    <p class="msg" role="status"></p>${ops([["ok", "お店と口コミを載せる", 1]])}</div></details>
  ${ops([["no", "載せない"]])}</article>`;
const review = r => `<article class="box" data-type="review" data-id="${e(r.id)}"><p class="by">${shopLink(r.shop, r.name)}<span class="tag">${rel(r.rel)}</span><span>${e(r.nickname || "名無しさん")}${r.member ? "（ログイン済み）" : ""}</span>${r.rating ? `<span>評価${r.rating}</span>` : ""}<time>${when(r.at)}</time></p><p class="say">${e(r.text)}</p>${ops([["ok", "載せる", 1], ["no", "載せない"]])}</article>`;
const KIND = { wrong:"お店の情報が違う", remove:"掲載をやめてほしい", other:"その他" };
const report = r => `<article class="box" data-type="report" data-id="${e(r.id)}"><p class="by"><b>${KIND[r.kind]}</b>${r.shop ? shopLink(r.shop, r.name) : ""}<time>${when(r.at)}</time></p><p class="say">${e(r.text)}</p>${r.mail ? `<p>返信先：${e(r.mail)}</p>` : ""}${ops([["ok", "対応が済んだ", 1]])}</article>`;
const part = (title, list, draw, none) => `<section><h2>${title}（${list.length}件）</h2>${list.length ? list.map(draw).join("") : `<p class="note">${none}</p>`}</section>`;

function render(){
  const is = st => x => x.st === st, no = [...data.subs.filter(is("no")).map(x=> ({ ...x, type:"sub" })), ...data.reviews.filter(is("no")).map(x=> ({ ...x, type:"review" }))];
  app.innerHTML = `<datalist id="areas">${[...new Set(shops.map(s=> s.area))].map(a=> `<option value="${e(a)}">`).join("")}</datalist>
    ${part("お店の登録", data.subs.filter(is("wait")), sub, "確認待ちはありません。")}
    ${part("口コミ", data.reviews.filter(is("wait")), review, "確認待ちはありません。")}
    ${part("連絡", data.reports, report, "新しい連絡はありません。")}
    ${data.dels.length ? part("削除依頼", data.dels, s=> `<article class="box" data-type="shop" data-id="${e(s.id)}"><p>${shopLink(s.id, s.name)}（${e(s.area)}）</p>${ops([["delete", "お店を削除する"], ["keep", "削除しない"]])}</article>`) : ""}
    ${data.low.length ? part("評価の低い口コミが続いている店", data.low, s=> `<p>${shopLink(s.id, s.name)}　平均${s.avg}（${s.n}件）</p>`) : ""}
    <section id="own"><h2>おかログの感想を書く</h2><p class="note">80文字以上の感想がある店だけが検索に出ます。今は${shops.filter(s=> [...s.own.trim()].length >= 80).length}店です。</p>
      <label for="find">店名かエリアで探す</label><input id="find" class="find" type="search" autocomplete="off"><div id="found"></div></section>
    ${no.length ? part("載せなかったもの（30日で消えます）", no, x=> `<article class="box" data-type="${x.type}" data-id="${e(x.id)}"><p><b>${e(x.name || "")}</b></p><p class="say">${e(x.text)}</p>${ops([["back", "確認待ちに戻す"]])}</article>`) : ""}`;
  document.getElementById("find").addEventListener("input", find);
}
function find(){
  const q = document.getElementById("find").value.trim().toLowerCase(), box = document.getElementById("found");
  const hit = q ? shops.filter(s=> `${s.name} ${s.area} ${s.genre}`.toLowerCase().includes(q)) : [];
  box.innerHTML = q ? `<p class="note">${hit.length}件${hit.length > 20 ? "（はじめの20件を出しています）" : ""}</p>` + hit.slice(0, 20).map(s=> `<details class="write" data-type="own" data-id="${e(s.id)}"><summary>${e(s.name)}（${e(s.area)}）　${[...s.own.trim()].length}文字</summary><div class="form">
    ${s.memo ? `<p class="note">メモ：${e(s.memo)}</p>` : ""}<label>感想<textarea rows="6" maxlength="4000">${e(s.own)}</textarea></label><p class="msg" role="status"></p>${ops([["save", "保存する", 1]])}</div></details>`).join("") : "";
}

app.addEventListener("click", async ev=>{
  const btn = ev.target.closest("[data-act]"); if(!btn) return;
  const box = btn.closest("[data-type]"), { type, id } = box.dataset, act = btn.dataset.act, msg = box.querySelector("[role=status]");
  if(act === "delete" && !confirm("このお店を削除します。一覧とお店のページから消えます。よろしいですか？")) return;
  btn.disabled = true;
  try{
    if(type === "own"){
      const own = box.querySelector("textarea").value, s = shops.find(x=> x.id === id);
      await call("shops/own", { id, own }); s.own = own.trim();
      box.querySelector("summary").textContent = `${s.name}（${s.area}）　${[...s.own].length}文字`; msg.textContent = "保存しました。"; btn.disabled = false; return;
    }
    if(type === "shop") await call("shops/" + act, { id });
    else if(act === "ok" && type === "sub"){
      const s = data.subs.find(x=> x.id === id), d = Object.fromEntries([...box.querySelectorAll("[data-k]")].map(x=> [x.dataset.k, x.value]));
      msg.textContent = "住所から地図の位置を調べています…";
      const geo = await geocode(d.address);
      await call("admin", { type, id, act, data:{ ...d, scenes:s.scenes, links:s.site ? [{ label:"公式サイト", url:s.site }] : [], lat:geo.ok ? geo.lat : null, lng:geo.ok ? geo.lng : null } });
      if(!geo.ok) alert("載せました。地図の位置は分からなかったので、あとでトップの一覧から「位置情報を再取得」を押してください。");
    }else await call("admin", { type, id, act, shop:btn.dataset.shop });
    await load();
  }catch(err){ btn.disabled = false; if(msg) msg.textContent = err.message; else alert(err.message); }
});
start();
