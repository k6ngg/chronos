# AGENTS.md — Guia de Engenharia do Chronos

Este arquivo define as regras arquiteturais, invariantes de segurança e padrões de código obrigatórios para qualquer agente ou pessoa contribuindo no repositório **Chronos**.

---

## 1. Visão Geral & Arquitetura Local-First

O **Chronos** é um planner, to-do list e calendário **Local-First (PWA)** construído em monorepo `pnpm`:

- `packages/shared` (`@chronos/shared`): Schemas Zod e tipos compartilhados (`auth`, `entities`, `sync`). **Exporta de `./dist/index.js`** — precisa ser compilado antes de outros pacotes consumirem alterações.
- `apps/api` (`@chronos/api`): API Hono + Drizzle ORM (`postgres`), hash de senhas **Argon2id**, JWT assimétrico **`EdDSA` (`Ed25519`)** com JWKS em `/.well-known/jwks.json` e endpoint transacional `POST /api/sync/upload`.
- `apps/web` (`@chronos/web`): React 19 + Vite + Tailwind CSS v4 + `vite-plugin-pwa` + `@powersync/web` (SQLite WASM em OPFS) + `@powersync/drizzle-driver`.
- `docker/`: Infraestrutura local com PostgreSQL 17 (`wal_level=logical`, publication `powersync`) e PowerSync Service (`service.yaml` e `sync-config.yaml` Edition 3).

### Regra Áurea: Zero REST para CRUD de Domínio
- **Nunca** crie endpoints REST tradicionais (`GET/POST/PATCH/DELETE /api/tasks`, `/api/projects`, etc.) para dados do usuário.
- Toda leitura e escrita de entidades de domínio no frontend **deve** ocorrer localmente no SQLite OPFS via `localDb` (`apps/web/src/db/powersync.ts`) e `useQuery` (`@powersync/react`).
- O envio ao servidor é feito automaticamente em segundo plano pelo `ChronosBackendConnector` (`apps/web/src/db/connector.ts`) via `POST /api/sync/upload`, e o retorno de dados ocorre via PowerSync Sync Streams.
- HTTP direto é permitido **apenas** para `/api/auth/*`, `/health` e `/.well-known/jwks.json`.

---

## 2. Ambiente, Toolchain & Comandos

- **Gerenciador exclusivo**: `pnpm@10.6.1` (Node `>=22.0.0`). **Nunca** execute `npm install` ou `yarn`; nunca gere `package-lock.json` ou `yarn.lock`.
- **Ordem de build**: Sempre compile `@chronos/shared` antes de rodar `typecheck` ou testes em outros pacotes quando alterar schemas.

```bash
# Instalar dependências
pnpm install --frozen-lockfile

# Compilar pacote compartilhado (obrigatório após editar packages/shared)
pnpm --filter @chronos/shared build

# Verificação de tipos e testes (unitários + integração PGlite, sem precisar de Docker)
pnpm typecheck
pnpm test

# Build completo de produção (Shared + API + Web PWA)
pnpm build

# Subir infraestrutura completa (PostgreSQL 17 + API + PowerSync)
pnpm docker:up

# Rodar frontend em desenvolvimento
pnpm dev:web

# Rodar E2E Playwright (requer docker:up ativo e build prévio)
pnpm --filter @chronos/web test:e2e
```

---

## 3. Contrato de Evolução de Schema (Checklist Obrigatório)

Todas as 7 tabelas sincronizadas (`user_preferences`, `projects`, `tasks`, `subtasks`, `events`, `tags`, `task_tags`) precisam estar alinhadas entre PostgreSQL, PowerSync, API e SQLite local. Ao criar ou alterar qualquer tabela/coluna sincronizada, atualize **todos** os 6 pontos abaixo:

1. `packages/shared/src/schemas/entities.ts` (e `sync.ts` se for nova tabela).
2. `apps/api/src/db/schema.ts` (schema Drizzle PostgreSQL).
3. `apps/api/src/db/initSql.ts` (DDL idempotente + inclusão na `PUBLICATION powersync`).
4. `apps/api/src/sync/normalizer.ts` (`TABLE_SPECS`) e `apps/api/src/routes/sync.ts` (`SYNC_TABLE_MAP` e `assertParentOwnership`).
5. `docker/powersync/sync-config.yaml` (stream com filtro obrigatório `WHERE user_id = auth.user_id()`).
6. `apps/web/src/db/schema.ts` (schema Drizzle SQLite: use `text` para UUIDs/datas ISO/JSON, `integer` `0`/`1` para booleanos e `crypto.randomUUID()` para novos IDs).

> **Proibição absoluta**: A tabela `users` **nunca** deve ser adicionada a `SYNC_TABLE_NAMES`, `sync-config.yaml` ou `apps/web/src/db/schema.ts`.

---

## 4. Invariantes de Segurança, Auth e Multi-Tenancy

- **Isolamento estrito por `user_id`**:
  - O `user_id` vem exclusivamente do JWT verificado (`authUser.userId`), nunca do cliente.
  - Em `normalizeSyncColumns`, qualquer `opData.user_id` divergente de `authUserId` deve retornar `403`.
  - Toda FK (`project_id`, `task_id`, `tag_id`) deve ser validada contra o `authUserId` via `assertParentOwnership`.
  - Todo `UPSERT` (`onConflictDoUpdate`), `PATCH` e `DELETE` deve incluir `eq(table.user_id, authUserId)` e retornar `403` em caso de conflito de posse.
- **Idempotência**: Retries de rede na fila `ps_crud` podem reenviar o mesmo `PUT`. O `onConflictDoUpdate` não deve sobrescrever `created_at`.
- **Offline-First na Sessão**:
  - Se o navegador estiver offline (`!navigator.onLine`), mantenha a sessão local e o banco OPFS abertos mesmo que o `accessToken` tenha expirado.
  - Só execute `resetAndDisconnectSyncEngine()` (`disconnectAndClear()`) em logout explícito. Nunca descarte mutações pendentes em `ps_crud` por expiração temporária de token.

---

## 5. Padrões de Código & Sistema de Design ("Tactile Chronograph")

- **TypeScript & ESM**:
  - `strict: true`, `noUncheckedIndexedAccess: true`, `isolatedModules: true`.
  - Use extensões `.js` em imports relativos (`./app.js`), conforme `moduleResolution: "Bundler"` / Node ESM.
- **Idioma**:
  - Interface do usuário (labels, placeholders, datas `pt-BR`) e mensagens de erro/validação de API voltadas ao usuário em **português (pt-BR)**.
  - Nomes de arquivos, símbolos, tabelas, colunas e mensagens de commit (Conventional Commits) em **inglês**.
- **Design System (`apps/web/src/index.css`)**:
  - Use exclusivamente os tokens CSS semânticos (`--surface-deep`, `--surface-page`, `--surface-card`, `--surface-raised`, `--hairline`, `--hairline-strong`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--sem-positive`, `--sem-warning`, `--sem-negative`).
  - Tipografia: `IBM Plex Sans` para UI e `IBM Plex Mono` com `tabular-nums` para horários, durações, contadores e métricas.
  - Ícones: `lucide-react` com `strokeWidth={1.5}`.
  - Acessibilidade e testes: use a classe `.chronos-focus` em controles interativos e preserve os atributos `data-testid` usados pela suíte E2E (`sync-status-badge`, `pending-mutations-count`, `input-new-task`, `btn-add-task`, `task-item`, etc.).

---

## 6. Estado Atual do Produto (Pós-Fase 2 + Compromissos & Lembretes)

- **Já implementado e ativo na UI**: Autenticação (`AuthScreen`), `DayChronographBar`, CRUD completo de `tasks` (com `TaskDetailDrawer`, `notes`, `due_date`, `scheduled_start`, `duration_minutes`, `is_daily_focus`), checklist de `subtasks`, CRUD/ordenação de `projects`, sistema de `tags` / `task_tags`, views inteligentes (`Caixa de entrada`, `Hoje`, `Próximos 7 dias`, `Agenda`, `Lembretes`), CRUD completo de compromissos (`events` via `EventDetailDrawer` e `AgendaView`), motor Local-First de lembretes (`remind_at` / `reminded_at` com notificações nativas PWA e `ReminderToastStack` com adiamento `+10m`/`+1h`), busca rápida `⌘K` (`CommandSearchModal`), tema `dark`/`light` e `SyncStatusBadge`.
- **Já sincronizado no banco, aguardando UI (próximas fases)**: `recurrence_rule` em `tasks`, `external_id` / `calendar_source` em `events` (integração de calendário externo) e painel editável para `work_day_start_hour`, `work_day_end_hour`, `default_task_duration` e `weekly_goals` em `user_preferences`. Não recrie essas tabelas — apenas construa as interfaces sobre o schema existente.
