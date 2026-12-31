#!/bin/sh
# 公開するファイルだけを dist に集める（管理用の表やルールは公開しない）
set -e
cd "$(dirname "$0")"
rm -rf dist
mkdir dist
cp *.html *.js logo.png store-template.csv _headers dist/
ls dist
