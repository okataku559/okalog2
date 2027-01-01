// 口コミの一覧と投稿欄。トップの一覧と店のページの両方で使う
import { api } from "./api.js";
import { escapeHtml as e } from "./safe.js";

const stars = n => n > 0 ? `<span class="stars" role="img" aria-label="5点中${n}点">${"★".repeat(n)}${"☆".repeat(5-n)}</span>` : "";
const date = t => { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleDateString("ja-JP", { year:"numeric", month:"long", day:"numeric" }); };
const ratings = now => `<option value="">評価しない</option>` + [5,4,3,2,1].map(n=> `<option value="${n}"${n===now?" selected":""}>${"★".repeat(n)}（${n}）</option>`).join("");

// who：ログイン中なら { token(), nickname }、していなければ null
export async function mountReviews(box, shopId, who){
  const token = async ()=> who ? await who.token() : undefined;
  let list = [];
  async function load(){
    list = (await api("reviews?shop=" + encodeURIComponent(shopId), { token: await token() })).reviews;
    render();
  }
  function render(){
    box.innerHTML = `
      ${list.length ? `<ul class="rv">${list.map(r=> `<li data-id="${e(r.id)}">
        <p class="by"><b>${e(r.nickname || "名無しさん")}</b>${r.rel === "staff" ? `<span class="tag">お店の関係者</span>` : ""}${stars(r.rating)}<time>${date(r.at)}</time>${r.mine ? `<span class="tag">自分の投稿</span>` : ""}${r.wait ? `<span class="tag">確認待ち</span>` : ""}</p>
        ${r.ate ? `<p>食べたもの：${e(r.ate)}</p>` : ""}<p class="say">${e(r.text)}</p>
        ${r.can ? `<p class="ops"><button type="button" data-do="edit">直す</button><button type="button" data-do="delete">削除する</button></p>` : ""}</li>`).join("")}</ul>`
        : `<p>まだ口コミがありません。</p>`}
      <details class="write"><summary>口コミを書く</summary>
      <form class="form" novalidate>
        <label>口コミ<textarea name="text" rows="4" maxlength="1000" required></textarea></label>
        <label>評価（任意）<select name="rating">${ratings()}</select></label>
        <label>ニックネーム（任意）<input name="nickname" maxlength="20" autocomplete="nickname" value="${e(who?.nickname || "")}"></label>
        <label>お店との関係<select name="rel"><option value="">選んでください</option><option value="guest">客として行った</option><option value="staff">お店の関係者</option></select></label>
        <label class="hp" aria-hidden="true">この欄は空のままにしてください<input name="hp" tabindex="-1" autocomplete="off"></label>
        <label class="check"><input type="checkbox" name="visited"><span>自分で行ったお店です</span></label>
        <label class="check"><input type="checkbox" name="agree"><span><a href="/terms" target="_blank">利用規約</a>に同意します（文章をサイトに載せること、他のサイトの文章を写していないこと）</span></label>
        <p class="note">運営が確認してから載せます。電話番号、メールアドレス、URLは書けません。</p>
        <p class="msg" role="status"></p>
        <button class="btn" type="submit">送る</button>
      </form></details>`;
    box.querySelector("form").addEventListener("submit", send);
    box.querySelectorAll("[data-do]").forEach(b=> b.addEventListener("click", ()=> act(b.dataset.do, list.find(r=> r.id === b.closest("li").dataset.id), b.closest("li"))));
  }
  async function send(ev){
    ev.preventDefault();
    const f = ev.target, msg = f.querySelector(".msg"), btn = f.querySelector("button");
    btn.disabled = true; msg.textContent = "送っています…";
    try{
      const r = await api("reviews", { token: await token(), body: {
        shop: shopId, text: f.text.value, rating: f.rating.value ? Number(f.rating.value) : null, nickname: f.nickname.value,
        rel: f.rel.value, visited: f.visited.checked, agree: f.agree.checked, hp: f.hp.value } });
      if(!r.wait || who) await load();
      const d = box.querySelector(".write");
      d.open = true;
      d.innerHTML = `<summary>口コミを書く</summary><p class="msg ok" role="status">${r.wait ? "受け付けました。運営が確認してから載せます。" : "載せました。"}</p>`;
    }catch(err){ msg.textContent = err.message; btn.disabled = false; }
  }
  async function act(what, r, li){
    if(what === "delete"){
      if(!confirm("この口コミを削除します。元に戻せません。よろしいですか？")) return;
      try{ await api("reviews/delete", { token: await token(), body: { id: r.id } }); await load(); }catch(err){ alert(err.message); }
      return;
    }
    li.innerHTML = `<form class="form"><label>口コミ<textarea name="text" rows="4" maxlength="1000">${e(r.text)}</textarea></label><label>評価（任意）<select name="rating">${ratings(r.rating)}</select></label>
      <p class="note">自分の口コミを直すと、運営の確認が終わるまで一覧から外れます。</p><p class="msg" role="status"></p><p class="ops"><button class="btn" type="submit">保存する</button><button type="button" data-do="cancel">やめる</button></p></form>`;
    li.querySelector('[data-do="cancel"]').addEventListener("click", render);
    li.querySelector("form").addEventListener("submit", async ev=>{
      ev.preventDefault(); const f = ev.target;
      try{ await api("reviews/edit", { token: await token(), body: { id: r.id, text: f.text.value, rating: f.rating.value ? Number(f.rating.value) : null } }); await load(); }
      catch(err){ f.querySelector(".msg").textContent = err.message; }
    });
  }
  await load();
}
