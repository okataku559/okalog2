// 店のページ：お気に入り・行った店・地図・口コミ
import { session } from "./session.js";
import { mountReviews } from "./reviews.js";
import { loadMaps } from "./maps.js";
import { localFavorites, localVisited, setLocalFavorite, setLocalVisited } from "./local.js";

const root = document.getElementById("shop"), { id, name, area, genre } = root.dataset;
const fav = document.getElementById("fav"), went = document.getElementById("went");
const show = (btn, on, yes, no) => { btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? yes : no; };
const showFav = on => show(fav, on, "お気に入りに入れました", "お気に入りに入れる");
const showWent = on => show(went, on, "行った店に記録しました", "行った店に記録する");

// ログイン中は Firebase、していなければこの端末の中に保存する
const ready = (async ()=>{
  const me = await session().catch(err=>{ console.error(err); return null; });
  let store;
  if(me){
    const [{ db }, fs] = await Promise.all([import("./firebase-init.js"), import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")]);
    const f = fs.doc(db, "favorites", `${me.uid}_official_${id}`), v = fs.doc(db, "visited", `${me.uid}_${id}`), at = ()=> new Date().toISOString();
    const has = async (col, test) => (await fs.getDocs(fs.query(fs.collection(db, col), fs.where("uid", "==", me.uid)))).docs.some(d=> test(d.data()));
    const user = await fs.getDoc(fs.doc(db, "users", me.uid)).catch(()=> null);
    me.nickname = user?.exists() ? user.data().displayName || "" : "";
    store = {
      fav: await has("favorites", d=> d.targetType === "official" && d.targetId === id), went: await has("visited", d=> d.restaurantId === id),
      setFav: on => on ? fs.setDoc(f, { uid:me.uid, targetType:"official", targetId:id, createdAt:at() }) : fs.deleteDoc(f),
      setWent: on => on ? fs.setDoc(v, { uid:me.uid, restaurantId:id, storeName:name, area, genre, markedAt:at() }) : fs.deleteDoc(v),
    };
  }else{
    const keep = ok => { if(!ok) throw new Error("この端末では保存できませんでした"); };
    store = { fav: localFavorites().includes(id), went: localVisited().some(x=> x.id === id),
      setFav: on => keep(setLocalFavorite(id, on)), setWent: on => keep(setLocalVisited({ id, name, area, genre }, on)) };
  }
  showFav(store.fav); showWent(store.went);
  return { me, store };
})();
function toggle(btn, key, set, draw){
  btn.addEventListener("click", async ()=>{
    btn.disabled = true;
    try{ const { store } = await ready; await store[set](!store[key]); store[key] = !store[key]; draw(store[key]); }
    catch(err){ console.error(err); alert("保存できませんでした。時間をおいて試してください。"); }
    btn.disabled = false;
  });
}
toggle(fav, "fav", "setFav", showFav);
toggle(went, "went", "setWent", showWent);

ready.catch(()=> ({ me:null })).then(({ me })=> mountReviews(document.getElementById("reviews"), id, me)).then(()=>{
  if(location.hash === "#write"){ const d = document.querySelector(".write"); d.open = true; d.scrollIntoView(); }
}).catch(err=> console.error(err));

document.getElementById("map-open")?.addEventListener("click", async ev=>{
  const btn = ev.target, box = document.getElementById("map"), position = { lat:Number(root.dataset.lat), lng:Number(root.dataset.lng) };
  btn.disabled = true; btn.textContent = "地図を読み込んでいます…";
  try{
    const maps = await loadMaps(); await maps.importLibrary("maps"); await maps.importLibrary("marker");
    box.replaceChildren();
    const map = new maps.Map(box, { center:position, zoom:16, mapId:"OKALOG_MAP" });
    new maps.Marker({ position, map, title:name });
  }catch(err){ btn.disabled = false; btn.textContent = "地図を読み込めませんでした。もう一度試す"; }
});
