#!/usr/bin/env bash
# Actualiza SheetJS a la 0.20.3 (la 0.18.5 de npm tiene avisos de seguridad conocidos).
# Baja el bundle oficial, lo copia a public/vendor/ y recalcula el SRI en src/lib/xlsxLoader.js.
# Uso (desde la raíz del repo): bash scripts/actualizar-sheetjs.sh
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-0.20.3}"
URL="https://cdn.sheetjs.com/xlsx-${VERSION}/package/dist/xlsx.full.min.js"
DEST="public/vendor/xlsx.full.min.js"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

echo "Bajando $URL"
curl -fsSL "$URL" -o "$TMP"
grep -q "XLSX" "$TMP" || { echo "El archivo bajado no parece SheetJS"; exit 1; }

HASH="sha384-$(openssl dgst -sha384 -binary "$TMP" | openssl base64 -A)"
mkdir -p public/vendor
cp "$TMP" "$DEST"

# Reemplaza la línea del SRI (mantiene el comentario con la versión).
sed -i -E "s|^const SRI_XLSX = '[^']*'.*$|const SRI_XLSX = '${HASH}' // SheetJS ${VERSION}|" src/lib/xlsxLoader.js
grep -n "^const SRI_XLSX" src/lib/xlsxLoader.js

echo "Listo: SheetJS ${VERSION} en ${DEST}."
echo "Ahora corré: npm test && npm run build, probá subir un Excel en la app y commiteá."
