// ログインしていない人の「お気に入り」と「行った店」。この端末の中だけに保存する
const read = k => { try{ const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; }catch(e){ return []; } };
const write = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } };
const FAV = "okalog_favorites", WENT = "okalog_visited";

export const localFavorites = ()=> read(FAV).filter(x=> typeof x === "string");
export const localVisited = ()=> read(WENT).filter(x=> x && typeof x.id === "string");
export function setLocalFavorite(id, on){
  return write(FAV, [...localFavorites().filter(x=> x !== id), ...(on ? [id] : [])]);
}
export function setLocalVisited(shop, on){
  return write(WENT, [...localVisited().filter(x=> x.id !== shop.id), ...(on ? [{ id:shop.id, name:shop.name, area:shop.area, genre:shop.genre, at:new Date().toISOString() }] : [])]);
}
