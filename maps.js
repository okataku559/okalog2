// Googleマップの読み込み。使うときに初めて呼ぶ（開いただけでは読み込まない）
export const GOOGLE_MAPS_API_KEY = "AIzaSyCnVGWGUIUMgqOw2UbjeAWKfJRsoOkgIkw";

let loading = null;
export function loadMaps(){
  return loading ||= new Promise((resolve, reject)=>{
    window.__okalogMaps = ()=> resolve(window.google.maps);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&loading=async&language=ja&region=JP&callback=__okalogMaps`;
    s.async = true;
    s.onerror = ()=>{ loading = null; s.remove(); reject(new Error("地図を読み込めませんでした")); };
    document.head.appendChild(s);
  });
}
// 店名の候補入力に使う Places
export async function loadPlaces(){
  const maps = await loadMaps();
  await maps.importLibrary("places");
  return maps.places;
}

// 住所 → 位置と地域名。同じ住所は聞き直さない
const asked = new Map();
export async function geocode(address){
  if(!address) return { ok:false, status:"EMPTY" };
  if(asked.has(address)) return asked.get(address);
  let maps;
  try{ maps = await loadMaps(); await maps.importLibrary("geocoding"); }catch(e){ return { ok:false, status:"NO_MAPS" }; }
  const r = await new Promise(done=>{
    new maps.Geocoder().geocode({ address }, (results, status)=>{
      if(status !== "OK" || !results[0]) return done({ ok:false, status });
      const l = results[0].geometry.location, comp = results[0].address_components || [];
      const find = t => comp.find(c=> c.types.includes(t))?.long_name || "";
      done({ ok:true, lat:l.lat(), lng:l.lng(), prefecture:find("administrative_area_level_1"), city:find("locality"), ward:find("sublocality_level_1") });
    }).catch(()=>{});
  });
  if(r.ok) asked.set(address, r);
  return r;
}
