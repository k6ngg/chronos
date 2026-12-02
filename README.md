<p align="center">
  <img src="./apps/web/public/icon.svg" alt="Logo do Chronos" width="72" height="72" />
</p>

<h1 align="center">Chronos</h1>

<p align="center">
  Local-First Planner, To-Do List &amp; Calendário
</p>

---

Aplicativo organizacional **Local-First** (PWA) onde leituras e escritas ocorrem instantaneamente em um banco **SQLite WASM (OPFS)** no navegador, sincronizado em segundo plano com **PostgreSQL 17 (Logical Replication)** via **PowerSync Service** e uma API leve em **Hono + Drizzle ORM**.

## Arquitetura do Monorepo

- `packages/shared` (`@chronos/shared`): Schemas Zod e tipos compartilhados (Auth, Entidades e lotes CRUD de sincronização).
- `apps/api` (`@chronos/api`): API Hono com Drizzle ORM (`postgres`), hash de senhas **Argon2id**, JWT assimétrico **`EdDSA` (`Ed25519`)** exposto em `/.well-known/jwks.json` e endpoint transacional `POST /api/sync/upload` com isolamento estrito por `user_id`.
- `apps/web` (`@chronos/web`): React 19 + Vite + Tailwind CSS v4 + `vite-plugin-pwa` + `@powersync/web` + `@powersync/drizzle-driver`.
- `docker/`: Scripts de inicialização do PostgreSQL (`powersync_storage`) e manifestos do PowerSync Service (`service.yaml` e Sync Streams `sync-config.yaml`).

## Como Executar (Fase 1)

### 1. Subir todo o Backend (PostgreSQL 17 + API + PowerSync)

```bash
docker compose up -d --build
```

Verifique o status dos serviços:

```bash
docker compose ps
curl http://localhost:3000/health
curl http://localhost:3000/.well-known/jwks.json
```

### 2. Rodar o Frontend PWA

```bash
pnpm install
pnpm --filter @chronos/shared build
pnpm dev:web
```

Acesse `http://localhost:5173` em dois navegadores (ou janela normal + janela anônima) para validar a sincronização em tempo real e em modo offline.

### 3. Executar Testes Automatizados

```bash
# Testes unitários (@chronos/shared) e integração PostgreSQL WASM (@chronos/api)
pnpm test

# Build de produção (API + PWA Service Worker)
pnpm build

# Teste E2E Playwright (2 navegadores + modo avião + reload offline, requer docker compose up)
pnpm --filter @chronos/web test:e2e
```
