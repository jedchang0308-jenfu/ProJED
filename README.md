# ProJED

ProJED is a WBS/project planning application.

AI-facing project context, architecture rules, validation plans, and Supabase/Gemini migration notes are consolidated in `.ai-docs/`.

Start with:

- `.ai-docs/00_DOCS_INDEX.md`
- `.ai-docs/11_SUPABASE_GEMINI_MIGRATION_TASK.md`
- `.ai-docs/10_P8_PRODUCTION_CUTOVER_EXECUTION.md`

## Development

```bash
npm install
npm run dev
npm run dev:local
npm run verify:daily
npm run build
npm run preview
npm run lint
```

The fixed local browser test environment is available at `http://localhost:1040/`.
Use `npm run dev:local` to start or reuse the managed Vite test server. The server
binds to loopback for local-only access; `localhost:1040` is the canonical URL for
browser tests, auth callbacks, and local QA evidence.

### Docker-free daily workflow

日常開發固定使用 `npm run dev:local`；它啟動的是 local-test Vite server，
不會啟動 Docker 或本機 Supabase stack。提交前使用 `npm run verify:daily`，
它會先檢查日常命令相依圖沒有混入 Docker，再執行完整的 source verification。

只有需要驗證本機 Supabase 整合時，才明確執行下列按需例外：

- `npm run verify:docker:dev-123-auth-storage`
- `npm run verify:docker:dev-123-control-api`
- `npm run verify:docker:dev-045-calendar-db`
- `npm run verify:docker:dev-047-backup`

這些例外不屬於 `dev:local` 或 `verify:daily`。遠端 parity／release 驗證仍須依
ADR-037 使用 `ProJED-TEST`、備份與 cleanup gate；不得自動改用 production。

## Supabase Migration

Current Supabase/PostgreSQL migration references:

- `supabase/migrations/202605140001_initial_projed_schema.sql`
- `.ai-docs/04_SUPABASE_MIGRATION_PLAN.md`
- `.ai-docs/10_P8_PRODUCTION_CUTOVER_EXECUTION.md`
- `.ai-docs/11_SUPABASE_GEMINI_MIGRATION_TASK.md`
- `src/services/supabase/`

Historical phase notes are archived under `.ai-docs/archive/`.

Use `VITE_DATA_BACKEND=firebase` for the current safe default, or `VITE_DATA_BACKEND=supabase` to exercise the Supabase adapter. Supabase mode also requires `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_AUTH_REDIRECT_URL`, the P3 migration applied, and an auth path compatible with RLS.

Browser diagnostics must stay disabled unless running the P8 manual OAuth smoke:

```bash
VITE_ENABLE_SUPABASE_DIAGNOSTICS=true
```

Production Supabase cutover remains blocked until P8 production readiness passes.

### DEV-021 local modes

- `npm run dev:local -- solo` uses the existing standalone local host at `http://localhost:1041`.
- `npm run dev:local -- joint` uses the integrated host at `http://127.0.0.1:1040`. Supply the existing Portal binding as private `.local-host.integrated.local.json`, or set `PROJED_LOCAL_PORTAL_BINDING`. `PROJED_LOCAL_PORT` still overrides the port.
- No argument keeps the legacy Vite test entry on 1040. Stop that entry normally before using joint; both cannot share 1040. Existing legacy data is retained. The new modes use the existing local-host data configuration and never migrate legacy data automatically.
- `npm run verify:dev-local` checks dispatch, port/binding options and supervisor shutdown without starting the app or database.

日常共用 PostgreSQL 首次初始化使用 `npm run local:data-service:install` 後，執行 `npm run local:prepare -- <absolute-owner-connection.json> --daily`。私人檔包含原 native cluster 的 `connection` 與 exact `managedBindingFile`；工具驗本機 owned `shared-daily` marker、實際資料目錄、loopback／port／`jenfu_local_shared_daily`，只操作本 App 原 SQL／migration，保留既存資料及原53461隔離測具行為。產生的 `.projed-local.env` 讓 solo／joint 自動使用同一 native backend；runtime 使用原NOLOGIN runtime role及獨立local connection login。上游 OrgMaster projection 未就緒時明列 APP_SCHEMA_PREPARED_OWNER_PROJECTION_REQUIRED，先交付自身producer讓owner依原契約補齊，完成後重跑讀回，不造授權資料。
