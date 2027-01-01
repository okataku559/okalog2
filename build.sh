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
ls dist
