// サーバー（/api/…）とのやりとり。失敗したときは、そのまま画面に出せる文の Error を投げる
export async function api(path, { body, token } = {}){
  let res, data = {};
  try{
    res = await fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    data = await res.json();
  }catch(e){ /* つながらない・JSONではない */ }
  if(!res?.ok || data.error){
    const err = new Error(data.error || "通信できませんでした。電波の状態を確かめて、もう一度試してください");
    err.status = res?.status || 0; err.data = data;
    throw err;
  }
  return data;
}
