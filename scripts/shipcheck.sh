#!/bin/sh
# Pre-release gate for domovyk: Go build/vet/test + ShipCheck scan.
# Runs locally before tagging a release. Does not modify CI (keeps Go CI lean).
set -e

echo "== go build =="
go build ./cmd/domovyk

echo "== go vet =="
go vet ./...

echo "== go test =="
go test ./...

echo "== ShipCheck =="
SHIPCHECK_BIN="${SHIPCHECK_BIN:-/Users/yegor/Developer/ShipCheck/bin/shipcheck.mjs}"
if [ ! -x "$SHIPCHECK_BIN" ]; then
  echo "ShipCheck binary not found at $SHIPCHECK_BIN (skip); set SHIPCHECK_BIN to override."
else
  node "$SHIPCHECK_BIN" "$(pwd)" --with-native --no-save
fi

echo "== pre-release gate passed =="
