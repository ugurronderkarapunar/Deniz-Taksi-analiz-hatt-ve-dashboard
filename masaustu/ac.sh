#!/bin/sh
cd "$(dirname "$0")/.."
if [ ! -d node_modules ]; then npm install; fi
npx tsx masaustu/sunucu.ts
