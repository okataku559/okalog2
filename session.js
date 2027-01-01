// 店のページなどで使うログインの確認。ログインしたことのある端末だけ Firebase を読み込む
export async function session({ force = false } = {}){
  let known = false;
  try{ known = localStorage.getItem("okalog_login") === "1"; }catch(e){}
  if(!known && !force) return null;
  const { auth } = await import("./firebase-init.js");
  const { onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
  const user = await new Promise(done=>{ const stop = onAuthStateChanged(auth, u=>{ done(u); queueMicrotask(()=> stop()); }); });
  return user ? { uid:user.uid, user, token: ()=> user.getIdToken() } : null;
}
