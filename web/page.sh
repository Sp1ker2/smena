#!/bin/sh
# Builds the version without a server into web/dist/page/browser. It needs npm ci and uv.
set -eu
cd "$(dirname "$0")"
uv run --frozen --project ../planner python page.py
${NG:-npx ng} build --configuration page
cp dist/page/browser/index.html dist/page/browser/404.html # links to departments open it too
