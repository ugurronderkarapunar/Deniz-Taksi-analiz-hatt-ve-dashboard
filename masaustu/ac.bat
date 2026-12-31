@echo off
cd /d "%~dp0\.."
if not exist node_modules npm install
set MASAUSTU_AC=1
npx tsx masaustu/sunucu.ts
