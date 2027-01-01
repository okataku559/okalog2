#!/bin/sh
# 公開するファイルだけを dist に集める。ここに書いたもの以外（管理用の表、ルール、SQL、試験、server/）は公開しない
# functions/ は Cloudflare Pages がリポジトリの直下から読むので、dist には入れない
set -e
cd "$(dirname "$0")"
rm -rf dist
mkdir dist
cp index.html mypage.html notifications.html wishlist.html decide.html import.html guide.html \
  post.html contact.html admin.html terms.html privacy.html 404.html \
  account.js admin.js api.js constants.js contact.js firebase-init.js local.js maps.js post.js reviews.js safe.js session.js shop.js \
  parts.css site.css logo.png store-template.csv robots.txt _headers dist/
# 部品（js・css）のアドレスに、中身から作った番号を付ける。古い部品がブラウザーに残っていても、新しい画面と混ざらない
v=$(cat *.js *.css | cksum | cut -d' ' -f1)
for f in dist/*.html dist/*.js; do
  sed -E -e "s#(from|import) ?\"(\./[a-z-]+\.js)\"#\1 \"\2?v=$v\"#g" -e "s#import\(\"(\./[a-z-]+\.js)\"\)#import(\"\1?v=$v\")#g" -e "s#(src|href)=\"(/?[a-z-]+\.(js|css))\"#\1=\"\2?v=$v\"#g" "$f" > dist/.tmp
  cat dist/.tmp > "$f"
done
rm dist/.tmp
printf "// build.sh が書き換える。手で直さない\nexport const V = '%s';\n" "$v" > server/version.js
ls dist
