// ============================================================================
// safe.js
// 利用者が入力した文字やURLを、画面に安全に表示するための共通処理。
// innerHTML に入れる文字は必ず escapeHtml を、リンク先は safeUrl / safeLink を通す。
// ============================================================================
export function escapeHtml(str){
  return String(str ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
// 外部リンク：http / https 以外（javascript: など）は無効にする
export function safeUrl(url){
  try{
    const u = new URL(String(url ?? "").trim());
    return (u.protocol === "http:" || u.protocol === "https:") ? u.href : "";
  }catch(e){ return ""; }
}
// 通知のリンク：おかログ内のページだけを許可する
export function safeLink(link){
  return /^(index|mypage|notifications)\.html([?#].*)?$/.test(String(link ?? "")) ? link : "";
}
