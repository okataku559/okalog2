// ============================================================================
// account.js
// アカウントまわりの共通処理（index / mypage / notifications で使用）
//
// データの持ち方：
//   users/{uid}      … メールアドレス・権限など。本人とオーナーだけが読める
//   shareIds/{共有ID} … { uid, displayName } だけ。共有IDを知っている人が1件ずつ引ける（一覧は不可）
//   settings/owners  … { uids } オーナーへの通知の宛先。メールアドレスは入れない
// ============================================================================
import { db } from "./firebase-init.js";
import {
  doc, getDoc, setDoc, updateDoc, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export function generateShareId(){
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 紛らわしい文字(0,O,1,I等)を除外
  let id = "";
  for(let i=0;i<6;i++) id += chars[Math.floor(Math.random()*chars.length)];
  return id;
}

export async function ensureUserDoc(user){
  const ref = doc(db, "users", user.uid);
  let snap = await getDoc(ref);
  if(!snap.exists()){
    await setDoc(ref, {
      email: user.email, displayName: user.displayName || "名無しさん",
      role: "member", shareId: generateShareId(), createdAt: new Date().toISOString(),
    });
    snap = await getDoc(ref);
  }
  const data = snap.data();
  // ここから先の失敗でログイン自体を止めない
  try{ data.shareId = await ensureShareId(user.uid, data); }
  catch(e){ console.error("共有IDの登録に失敗しました", e); }
  if(data.role === "owner"){
    try{ await ensureOwnerListed(user.uid); }
    catch(e){ console.error("オーナーの通知先の登録に失敗しました", e); }
  }
  return data;
}

async function ensureShareId(uid, data){
  let shareId = data.shareId;
  for(let i=0; i<5; i++){
    if(!shareId){
      shareId = generateShareId();
      await updateDoc(doc(db,"users",uid), { shareId });
    }
    const ref = doc(db, "shareIds", shareId);
    const snap = await getDoc(ref);
    if(!snap.exists()){
      await setDoc(ref, { uid, displayName: data.displayName || "名無しさん" });
      return shareId;
    }
    if(snap.data().uid === uid){
      if(snap.data().displayName !== data.displayName) await updateDoc(ref, { displayName: data.displayName || "名無しさん" });
      return shareId;
    }
    shareId = ""; // 他の人と同じ番号だったので作り直す
  }
  return shareId;
}

async function ensureOwnerListed(uid){
  const uids = await getOwnerUids();
  if(!uids.includes(uid)) await setDoc(doc(db,"settings","owners"), { uids: arrayUnion(uid) }, { merge: true });
}

export async function getOwnerUids(){
  const snap = await getDoc(doc(db,"settings","owners"));
  return snap.exists() ? (snap.data().uids || []) : [];
}

export async function saveDisplayName(uid, shareId, displayName){
  await updateDoc(doc(db,"users",uid), { displayName });
  if(shareId) await updateDoc(doc(db,"shareIds",shareId), { displayName });
}

// 共有IDから相手を探す。見つからなければ null
export async function findByShareId(shareId){
  if(!/^[A-Z0-9]{4,12}$/.test(shareId)) return null;
  const snap = await getDoc(doc(db,"shareIds",shareId));
  return snap.exists() ? snap.data() : null;
}
