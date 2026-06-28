# Ambiente de desenvolvimento local

Sobe a stack completa (**Postgres + API + frontend**) na sua máquina para você
testar tudo no `http://localhost:3000` antes de mandar para produção.

## Pré-requisitos
- **Node 22+** e **pnpm 10+** (`npm i -g pnpm`)
- **Docker** (recomendado — sobe o Postgres pra você)
  - Sem Docker? Tenha um PostgreSQL 16 local com database `managereafc`,
    role `dev` e senha `dev`.

## Subir tudo (um comando)
```bash
./scripts/dev/up.sh
```
Depois abra **http://localhost:3000**.

O script:
1. Sobe o Postgres (Docker) na 5432
2. Instala dependências se faltarem
3. Builda e sobe a **API** na 8000 (roda as migrations no boot)
4. Sobe o **frontend** (Vite, HMR) na 3000 com proxy `/api → 8000`

`Ctrl+C` encerra o frontend. Para derrubar tudo (API + banco):
```bash
./scripts/dev/down.sh
```

## Chaves opcionais
O núcleo (auth, carreiras de manager e de jogador, partidas, atributos) funciona
**sem nenhuma chave externa**. Defina só se for testar o recurso específico:

| Variável | Recurso |
|---|---|
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Geração de notícias / IA |
| `STRIPE_SECRET_KEY` + `STRIPE_PUBLISHABLE_KEY` | Pagamentos |
| `R2_*` | Upload de imagem (notícias) |
| `API_FOOTBALL_KEY` | Dados de clubes/jogadores reais |

Exporte antes de rodar `up.sh`, por exemplo:
```bash
export GEMINI_API_KEY=...; ./scripts/dev/up.sh
```

## Gates de pré-produção (rode antes de cada push)
```bash
# build de produção (o mesmo que o Railway executa)
BASE_PATH=/ pnpm --filter @workspace/fc-career-manager run build

# typecheck (opcional — hoje há erros de tipo legados que não quebram o build)
pnpm --filter @workspace/fc-career-manager run typecheck
```

## Acessar o Modo Jogador
1. Faça login normalmente (ou use a conta demo).
2. Na tela de seleção de carreiras, clique em **🎮 Modo Jogador**
   (botão no rodapé da sidebar no desktop / barra inferior no mobile).
