#!/usr/bin/env python3
"""Firestore の公開データ（お店・口コミ）を読み、D1 に入れる SQL を tools/out/ に作る。

  python3 tools/export_d1.py               本番の Firestore から読む（読むだけ。1回で約510件の読み取り）
  python3 tools/export_d1.py --json FILE   保存してある {"r":[...],"w":[...]} から作る

できるファイルは、1つが1文（80KB以下）。D1 の画面に 01 から順に貼って実行する。
同じ番号の行がもうあるときは上書きしないので、もう一度実行しても D1 側の編集は消えない。
tools/out/ は公開リポジトリに入れない。
"""
import argparse, json, pathlib, re, subprocess

BASE = "https://firestore.googleapis.com/v1/projects/okalog2/databases/(default)/documents/"
OUT = pathlib.Path(__file__).resolve().parent / "out"
LIMIT = 80_000  # D1 の1文の上限は100KB


def value(x):
    k, y = next(iter(x.items()))
    if k == "arrayValue": return [value(a) for a in y.get("values", [])]
    if k == "mapValue": return {a: value(b) for a, b in y.get("fields", {}).items()}
    if k in ("integerValue", "doubleValue"): return float(y)
    return y


def pull(name):
    out, token = [], ""
    while True:
        url = f"{BASE}{name}?pageSize=300" + (f"&pageToken={token}" if token else "")
        d = json.loads(subprocess.check_output(["curl", "-sSf", "-m", "30", url]))
        out += [{**{k: value(v) for k, v in e.get("fields", {}).items()}, "_id": e["name"].split("/")[-1]} for e in d.get("documents", [])]
        token = d.get("nextPageToken")
        if not token: return out


def q(v):
    """SQL の値。画面に貼ったときに文が途中で切れないよう、「;」と改行は char() で書く"""
    if v is None: return "NULL"
    if isinstance(v, bool): return str(int(v))
    if isinstance(v, (int, float)): return repr(int(v) if float(v).is_integer() else v)
    s = "'" + str(v).replace("\x00", "").replace("\r\n", "\n").replace("'", "''") + "'"
    return s.replace(";", "'||char(59)||'").replace("\n", "'||char(10)||'")


js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
t = lambda v: "" if v is None else str(v).strip()


def shop(r):
    links = [{"label": t(l.get("label")), "url": t(l.get("url"))} for l in r.get("links") or [] if l.get("url")]
    if not links and r.get("url"): links = [{"label": "食べログ" if "tabelog.com" in r["url"] else "外部リンク", "url": t(r["url"])}]
    h = r.get("businessHours") or {}
    return {"id": r["_id"], "no": int(r.get("curationNo") or 0), "name": t(r.get("name")), "genre": t(r.get("genre")), "pref": t(r.get("prefecture")), "city": t(r.get("city")), "area": t(r.get("area")),
            "address": t(r.get("address")), "lat": r.get("lat"), "lng": r.get("lng"), "budget": t(r.get("budget")), "taste": int(r.get("taste") or 0), "scenes": js(r.get("scenes") or []),
            "hours": js({k: t(h.get(k)) for k in ("start1", "end1", "start2", "end2")}), "closed": js(r.get("closedDays") or []), "links": js(links), "memo": t(r.get("features")), "own": "",
            "del_by": t(r.get("deleteRequestedBy")) if r.get("deleteRequested") else "", "del_at": t(r.get("deleteRequestedAt")) if r.get("deleteRequested") else "", "updated": t(r.get("updatedAt"))}


def review(r):
    return {"id": r["_id"], "shop": t(r.get("restaurantId")), "uid": t(r.get("authorUid")), "nickname": t(r.get("nickname")), "text": t(r.get("text")),
            "rating": int(r["rating"]) if r.get("rating") else None, "rel": "guest", "st": "ok", "at": t(r.get("createdAt")), "done": ""}


def files(table, rows):
    head = f"INSERT OR IGNORE INTO {table}({','.join(rows[0])}) VALUES"
    part, size = [], len(head)
    for r in rows:
        v = "(" + ",".join(map(q, r.values())) + ")"; n = len(v.encode()) + 2
        if part and size + n > LIMIT: yield head + ",\n".join(part) + ";\n"; part, size = [], len(head)
        part.append(v); size += n
    if part: yield head + ",\n".join(part) + ";\n"


def main():
    a = argparse.ArgumentParser(); a.add_argument("--json"); a.add_argument("--out", default=str(OUT)); a = a.parse_args()
    d = json.load(open(a.json, encoding="utf-8")) if a.json else {"r": pull("restaurants"), "w": pull("reviews")}
    shops, reviews = [shop(r) for r in sorted(d["r"], key=lambda r: (r.get("curationNo") or 0, r["_id"]))], [review(r) for r in d["w"]]
    for x in shops:
        if not x["name"] or not re.fullmatch(r"[\w-]{1,64}", x["id"]): raise SystemExit(f"店名か番号がおかしい行があります：{x['id']}")
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("[0-9][0-9]_*.sql"): f.unlink()
    sql = [("shops", s) for s in files("shops", shops)] + ([("reviews", s) for s in files("reviews", reviews)] if reviews else []) + [("fresh", "UPDATE meta SET v=v+1 WHERE k='ver';\n")]
    for i, (name, s) in enumerate(sql, 1): (out / f"{i:02}_{name}.sql").write_text(s, encoding="utf-8")
    print(f"お店 {len(shops)}件、口コミ {len(reviews)}件 → {out} に {len(sql)}ファイル")
    print("入れたあとの確認： SELECT (SELECT COUNT(*) FROM shops), (SELECT COUNT(*) FROM reviews);")


if __name__ == "__main__": main()
