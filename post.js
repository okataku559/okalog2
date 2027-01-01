// お店の登録（ログインなし）
import { api } from "./api.js";
import { escapeHtml as e } from "./safe.js";
import { GENRES, SCENES, REGIONS, BUDGET_RANGES } from "./constants.js";

const f = document.getElementById("post"), msg = f.querySelector(".msg"), same = document.getElementById("same"), btn = f.querySelector("button");
const opt = v => `<option value="${e(v)}">${e(v)}</option>`, first = t => `<option value="">${t}</option>`;
f.pref.innerHTML = first("選んでください") + REGIONS.map(r=> `<optgroup label="${e(r.name)}">${r.prefectures.map(opt).join("")}</optgroup>`).join("");
f.genre.innerHTML = first("選んでください") + GENRES.map(opt).join("");
f.budget.innerHTML = first("未設定") + BUDGET_RANGES.map(opt).join("");
document.getElementById("scenes").innerHTML = SCENES.map(s=> `<label class="check"><input type="checkbox" name="scene" value="${e(s)}"><span>${e(s)}</span></label>`).join("");
const count = ()=>{ document.getElementById("count").textContent = `${[...f.text.value.trim()].length}文字`; };
f.text.addEventListener("input", count); count();

async function send(other){
  btn.disabled = true; same.hidden = true; msg.textContent = "送っています…";
  try{
    await api("submit", { body: {
      name:f.name.value, pref:f.pref.value, address:f.address.value, genre:f.genre.value, ate:f.ate.value, text:f.text.value, rel:f.rel.value,
      budget:f.budget.value, scenes:[...f.querySelectorAll("[name=scene]:checked")].map(x=> x.value), site:f.site.value, nickname:f.nickname.value,
      visited:f.visited.checked, agree:f.agree.checked, hp:f.hp.value, other } });
    f.hidden = true; document.getElementById("done").hidden = false; window.scrollTo(0, 0);
  }catch(err){
    btn.disabled = false; msg.textContent = err.message;
    const s = err.data?.same; if(!s) return;
    msg.textContent = "";
    same.hidden = false;
    same.innerHTML = `<p><b>${e(s.name)}</b>${s.area ? `（${e(s.area)}）` : ""}は、すでに登録があります。口コミを書きますか？</p>
      <div class="acts"><a class="btn" href="/shop/${encodeURIComponent(s.id)}#write">口コミを書く</a><button type="button" class="btn line">別のお店として送る</button></div>`;
    same.querySelector("button").addEventListener("click", ()=> send(true));
    same.scrollIntoView({ block:"center" });
  }
}
f.addEventListener("submit", ev=>{ ev.preventDefault(); send(false); });
