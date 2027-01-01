#!/bin/sh
# Corre las pruebas locales de sincronización segura. No usa red ni Supabase.
cd "$(dirname "$0")/.." || exit 1
node test/safe_sync_test.js
node test/hygiene_test.js
node test/plus_test.js
