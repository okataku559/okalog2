// お問い合わせ
import { api } from "./api.js";
const f = document.getElementById("contact"), msg = f.querySelector(".msg"), btn = f.querySelector("button"), about = document.getElementById("about");
const shop = new URLSearchParams(location.search).get("shop") || "";
if(/^[\w-]{1,64}$/.test(shop)){
  about.hidden = false; about.textContent = "このお店についての連絡として送ります。";
  const a = document.createElement("a"); a.href = "/shop/" + shop; a.textContent = "お店のページを確かめる"; about.append(a);
}
f.addEventListener("submit", async ev=>{
  ev.preventDefault(); btn.disabled = true; msg.textContent = "送っています…";
  try{
    await api("report", { body: { kind:f.kind.value, shop, text:f.text.value, mail:f.mail.value, hp:f.hp.value } });
    f.hidden = true; document.getElementById("done").hidden = false; window.scrollTo(0, 0);
  }catch(err){ msg.textContent = err.message; btn.disabled = false; }
});
