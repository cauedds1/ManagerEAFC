#!/usr/bin/env bash
#
# Encerra o ambiente de desenvolvimento local (API, frontend e Postgres).
#
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

echo "▸ Encerrando processos da API e do Vite…"
pkill -f "dist/index.mjs" 2>/dev/null || true
pkill -f "vite --config" 2>/dev/null || true

if docker info >/dev/null 2>&1; then
  echo "▸ Parando o Postgres (Docker)…"
  docker compose -f scripts/dev/docker-compose.yml down
fi

echo "Pronto."
