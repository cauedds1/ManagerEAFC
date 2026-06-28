#!/usr/bin/env bash
#
# Sobe o ambiente de desenvolvimento local completo:
#   - PostgreSQL 16 (via Docker, se disponível)
#   - API server na porta 8000 (roda as migrations no boot)
#   - Frontend Vite na porta 3000 (HMR, proxy /api -> 8000)
#
# Uso:
#   ./scripts/dev/up.sh
#
# Depois abra:  http://localhost:3000
#
# Ctrl+C encerra o frontend; a API e o Postgres seguem rodando em background.
# Para parar tudo:  ./scripts/dev/down.sh
#
set -euo pipefail

# Raiz do repositório (este script está em scripts/dev/)
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

# ── Configuração (sobrescreva exportando antes de rodar) ──────────────
export NODE_ENV="${NODE_ENV:-development}"
export PORT="${PORT:-8000}"
export DATABASE_URL="${DATABASE_URL:-postgresql://dev:dev@127.0.0.1:5432/managereafc}"
export JWT_SECRET="${JWT_SECRET:-dev-local-secret}"
export MIGRATIONS_PATH="${MIGRATIONS_PATH:-$ROOT/lib/db/migrations}"
WEB_PORT="${WEB_PORT:-3000}"

echo "▸ Repo:          $ROOT"
echo "▸ API:           http://localhost:$PORT"
echo "▸ Frontend:      http://localhost:$WEB_PORT"
echo "▸ DATABASE_URL:  $DATABASE_URL"
echo

# ── 1. Postgres ───────────────────────────────────────────────────────
if docker info >/dev/null 2>&1; then
  echo "▸ Subindo Postgres via Docker…"
  docker compose -f scripts/dev/docker-compose.yml up -d
  echo "  aguardando o banco ficar pronto…"
  for _ in $(seq 1 30); do
    if docker exec managereafc-dev-db pg_isready -U dev -d managereafc >/dev/null 2>&1; then
      echo "  banco pronto ✓"; break
    fi
    sleep 1
  done
else
  echo "⚠ Docker não disponível — usando o Postgres já instalado em 127.0.0.1:5432."
  echo "  Garanta que existe o database 'managereafc' e o role 'dev' (senha 'dev')."
fi

# ── 2. Dependências ───────────────────────────────────────────────────
if [ ! -d node_modules ]; then
  echo "▸ Instalando dependências (pnpm install)…"
  pnpm install
fi

# ── 3. API server (background) ────────────────────────────────────────
echo "▸ Buildando + iniciando a API…"
( cd artifacts/api-server && pnpm run build >/dev/null 2>&1 && \
  node --enable-source-maps ./dist/index.mjs ) &
API_PID=$!
echo "  API rodando (pid $API_PID) — migrations rodam no boot."

# espera a API responder
for _ in $(seq 1 30); do
  if curl -sS --max-time 2 -o /dev/null "http://127.0.0.1:$PORT/api/auth/demo" 2>/dev/null; then
    echo "  API respondendo ✓"; break
  fi
  sleep 1
done

# ── 4. Frontend (foreground) ──────────────────────────────────────────
echo "▸ Iniciando o frontend (Ctrl+C para encerrar)…"
echo "  abra  →  http://localhost:$WEB_PORT"
cd artifacts/fc-career-manager
# `env -u *_proxy`: em ambientes com proxy de saída (corporativo / sandbox),
# o dev-proxy do Vite herda https_proxy e quebra o encaminhamento /api -> API
# com "socket hang up". Limpar essas vars só para o processo do Vite resolve;
# é inofensivo numa máquina sem proxy. Alvo em 127.0.0.1 evita resolver IPv6 (::1).
env -u https_proxy -u HTTPS_PROXY -u http_proxy -u HTTP_PROXY \
  PORT="$WEB_PORT" VITE_API_URL="http://127.0.0.1:$PORT" pnpm run dev

# Ao encerrar o Vite, derruba a API também.
kill "$API_PID" 2>/dev/null || true
