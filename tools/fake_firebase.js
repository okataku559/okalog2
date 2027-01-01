// 手元の確認だけで使う、Firebase のまね（dev.mjs --fake）。公開はされない。データはこの端末の localStorage に入る
const KEY = "__fake_db", load = ()=> JSON.parse(localStorage.getItem(KEY) || "{}"), save = d => localStorage.setItem(KEY, JSON.stringify(d));
const USERS = { "u-owner":"owner", "u-editor":"editor", "u-member":"member" };
// アプリ・解析
export const initializeApp = c => c, getFirestore = ()=> ({}), getAnalytics = ()=> null, isSupported = async ()=> false, logEvent = ()=>{};
// ログイン
const uid = ()=> localStorage.getItem("__fake_uid") || "";
const user = ()=> uid() ? { uid:uid(), email:uid() + "@example.test", displayName:uid(), getIdToken: async ()=> (await fetch("/__token?uid=" + uid())).text() } : null;
export const getAuth = ()=> { const a = { get currentUser(){ return user(); }, onAuthStateChanged: cb => { const t = setTimeout(()=> cb(user())); return ()=> clearTimeout(t); } }; return a; };
export class GoogleAuthProvider {}
export const onAuthStateChanged = (a, cb)=> a.onAuthStateChanged(cb);
const become = v => { v ? localStorage.setItem("__fake_uid", v) : localStorage.removeItem("__fake_uid"); location.reload(); };
export const signInWithPopup = async ()=> become("u-owner"), signOut = async ()=> become("");
if(!document.getElementById("__fake")){
  const s = document.createElement("select"); s.id = "__fake"; s.style.cssText = "position:fixed;right:4px;bottom:4px;z-index:99;font-size:12px;background:#ff0";
  s.innerHTML = ["", ...Object.keys(USERS)].map(v=> `<option value="${v}"${v === uid() ? " selected" : ""}>${v || "ログアウト"}</option>`).join(""); s.onchange = ()=> become(s.value); document.body.append(s);
}
// Firestore
const seedUsers = ()=>{ const d = load(); for(const [k, role] of Object.entries(USERS)) d["users/" + k] ||= { role, displayName:k, email:k + "@example.test", shareId:"TEST" + k.slice(2, 4).toUpperCase() }; d["settings/owners"] ||= { uids:["u-owner"] }; save(d); }; seedUsers();
const id = ()=> Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
export const collection = (_, ...p)=> ({ path:p.join("/") });
export const doc = (a, ...p)=> { const path = a.path && !p.length ? a.path + "/" + id() : p.join("/"); return { path, id:path.split("/").pop() }; };
const stop = p => { if(/^(restaurants|reviews)(\/|$)/.test(p)) throw new Error("お店と口コミは Firestore を使わない決まりです：" + p); };
const snap = (path, v)=> ({ id:path.split("/").pop(), exists:()=> v !== undefined, data:()=> v });
export const getDoc = async r => { stop(r.path); return snap(r.path, load()[r.path]); };
export const where = (k, op, v)=> ({ t:"w", k, op, v }), orderBy = (k, dir)=> ({ t:"o", k, dir }), limit = n => ({ t:"l", n }), query = (c, ...q)=> ({ path:c.path, q });
export const getDocs = async c => { stop(c.path);
  let list = Object.entries(load()).filter(([p])=> p.startsWith(c.path + "/") && p.split("/").length === c.path.split("/").length + 1).map(([p, v])=> snap(p, v));
  for(const q of c.q || []) if(q.t === "w") list = list.filter(d=> q.op === "==" && d.data()[q.k] === q.v); else if(q.t === "o") list.sort((a, b)=> String(a.data()[q.k]).localeCompare(String(b.data()[q.k])) * (q.dir === "desc" ? -1 : 1)); else list = list.slice(0, q.n);
  return { docs:list, empty:!list.length }; };
const change = (path, fn)=> { stop(path); const d = load(); d[path] = fn(d[path]); if(d[path] === undefined) delete d[path]; save(d); };
export const setDoc = async (r, v, o)=> change(r.path, x => o?.merge ? { ...x, ...v } : v), updateDoc = async (r, v)=> change(r.path, x => ({ ...x, ...v })), deleteDoc = async r => change(r.path, ()=> undefined);
export const addDoc = async (c, v)=> { const r = doc(c); await setDoc(r, v); return r; };
export const arrayUnion = (...v)=> v, onSnapshot = (r, cb)=> { (r.id ? getDoc(r) : getDocs(r)).then(cb); return ()=>{}; };
