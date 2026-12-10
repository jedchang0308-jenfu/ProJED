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

日常固定 `npm run dev:local`，無參數等同 solo，使用既有 PostgreSQL local host（`http://localhost:1041`）。明確 joint 才接 Portal（`http://127.0.0.1:1040`）。不重置資料庫或搬移舊 browser localStorage。

### Docker-free daily workflow

日常入口不啟動 Docker 或本機 Supabase stack。提交前用 `npm run verify:daily`，先檢查 Docker-free 命令圖，再執行 source verification。原 `dev:test:*`／`scripts/local-test-server.ps1` 留供 local-test 回歸及 watcher 維護；舊 `http://localhost:1040/` browser storage 保留。若原 watcher 佔用 joint 的 1040，由其原 owner 正常停止，不會自動接管。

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

預設 solo 1041；joint 1040。讀取既有私人 `.projed-local.env`。joint 須有 `.local-host.integrated.local.json` 或 `PROJED_LOCAL_PORTAL_BINDING`；`PROJED_LOCAL_PORT` 可覆寫埠。缺設定直接失敗，沒有舊 Vite fallback。

```powershell
npm run dev:local                    # default solo, foreground
npm run dev:local solo
npm run dev:local joint
npm run dev:local -- --status          # solo only
npm run dev:local joint -- --status
npm run dev:local -- --stop            # solo only
npm run dev:local joint -- --stop
```

六站共用模式加旗標：`npm run dev:local solo -- --status`／`solo -- --stop`；省略模式預設 solo，joint 同樣適用。既有 `start|stop|status [solo|joint]` 僅作相容別名。Windows 可執行 `啟動本系統.bat [solo|joint]`、`停止本系統.bat [solo|joint]`、`查看本系統狀態.bat [solo|joint]`，全部預設 solo。start 留在前景顯示 log；另個終端執行 stop。BAT 從自己的目錄執行，保留退出碼，不開瀏覽器。

控制通道綁定真實工作樹、模式與 launcher instance。stop 只送正常 IPC shutdown，等子程序完成 native cleanup／lease release 並退出才回應，沒有 PID／埠號 kill；不接管直接 local:host／其他主控啟動的實例。重複 start 回報同 owner supervisor。status 的 running 只證明 supervisor 存活，實際就緒另查 `/health/ready`；stopped 只表示沒有此入口的 supervisor，不表示埠上沒有其他 runtime。stop 逾時不強殺，查 log／status，待初始化完成後再查。外部 PostgreSQL 由原 owner 管理。保留資料、私人設定及仍有呼叫端的測試工具。

`npm run verify:dev-local` 以隔離 stub 驗無參數／solo／joint、實際 npm、Windows BAT、模式隔離、未知 owner／過期 instance 拒絕及正常關閉；不連日常 DB，不代表登入態驗收。此指令不代替日常 runtime 的登入驗收，主控已另完成下述 strict solo HTTP 驗收。

外層 `C:\VIBE CODING\ProJED` 的同名 BAT 與 `npm run dev:local` 轉送內層，參數相同。

#### 主控 native solo 驗收交接

- Origin 預設 `http://localhost:1041`，依實際啟動 log／`PROJED_LOCAL_PORT` 覆寫值；先查 `GET /health/ready`。匿名 `GET /api/v1/session` 應為 401。
- 登入：同 Origin `POST /api/local-host/login`，`Content-Type: application/json`，body `{"person":"admin"}`；亦有 `viewer`／`outsider` 測具。cookie 留在原 context，不輸出至紀錄。
- 讀取：攜 cookie `GET /api/v1/session`；原種子看板為 `GET /api/v1/workspaces/64d753a4-7471-45eb-9ec1-8ba0907755a1/boards/64d753a4-7471-45eb-9ec1-8ba0907755a2/tasks`。實際資料沿原 workspace／board ID；outsider 讀該種子看板應 403／404。
- 登出：同 Origin `POST /api/v1/session/logout`，攜 cookie、`x-projed-expected-account-id=data.localUserId`、`x-projed-expected-context-id=data.authContextId`（session 回傳值），之後舊 cookie 讀 session 應 401。
- 既有 `scripts/local-host/verify.mjs`：PowerShell 先設 `$env:PROJED_LOCAL_TEST_ORIGIN='<origin>'`，再 `npm run verify:local-host`。涵蓋登入、授權、拒絕、登出與持久化，會建立 task，只供主控授權的隔離測試資料，不能當日常只讀 smoke。另有 `verify:application-administration:local`；`scripts/local-host/verify-principal-fence-owned.mjs` 會啟動自己的隔離 runtime／DB。這些會寫入的驗收腳本本次未執行；只讀登入驗收另見以下紀錄。

日常共用 PostgreSQL 首次初始化使用 `npm run local:data-service:install` 後，執行 `npm run local:prepare -- <absolute-owner-connection.json> --daily`。私人檔包含原 native cluster 的 `connection` 與 exact `managedBindingFile`；工具驗本機 owned `shared-daily` marker、實際資料目錄、loopback／port／`jenfu_local_shared_daily`，只操作本 App 原 SQL／migration，保留既存資料及原53461隔離測具行為。產生的 `.projed-local.env` 讓 solo／joint 自動使用同一 native backend；runtime 使用原NOLOGIN runtime role及獨立local connection login。上游 OrgMaster projection 未就緒時明列 APP_SCHEMA_PREPARED_OWNER_PROJECTION_REQUIRED，先交付自身producer讓owner依原契約補齊，完成後重跑讀回，不造授權資料。

2026-12-09 live 首敗：主控回報 solo ready PID 25176 後 exit 0，1041 refused／status stopped，未算驗收完成。已確認 Vite 的 stdin EOF handler 直接 process.exit；launcher 改持有子程序 stdin pipe、轉送資料但不轉送父端 EOF，保留 stdin stop 與 IPC cleanup。以隨機埠真 Vite 隔離回歸驗存活／HTTP 與停止；後續主控三次新程序的 strict solo 登入／讀取／重整／登出／舊會話拒絕與停止均已通過。


本機 API 使用獨立子程序，前端 Vite 冷編譯不再共用登入交易的事件迴圈。子程序沿原 `loadRuntimeConfig`、migration ledger／runtime role 邊界、`createKernelHttpServer` 及 `createLocalAuth`，只監聽 loopback 隨機埠；公開 1041／1040 仍由原 Vite proxy 提供。正常停止等待原 API shutdown／連線池關閉，再釋放本次資料服務需求；父程序斷線時子程序自行關閉。不更改 PG idle／transaction 5000 ms、statement 2000 ms、request 10000 ms，沒有放寬權限或登入重試。

2026-12-09 效果確認：同程序時 PG 留有 idle-in-transaction FATAL，phase 記錄一次交易 12264 ms、event-loop lag 最大 3150 ms；分離後同一正常登入交易 284 ms、lag 16 ms。預熱候選曾耗時 191461 ms，未採用，沒有 `LOCAL_HOST_WARMING` gate。三次新程序各在其他五站關閉下完成正常登入、受保護看板讀取／重整、登出、舊 cookie 401 及停止；後兩輪診斷關閉。此為本機原生測試身分的 HTTP 驗收，非正式 Google／瀏覽器端到端驗收；未建立任務或修改業務資料。

需要主控有界 cold trial 的 phase 證據時，明確設定 `$env:PROJED_LOCAL_TRACE_PHASES='1'` 後沿正常入口啟動；只記 SQL 階段分類、耗時／間隔、backend PID 與 event-loop lag，不記 SQL、參數、身分或 session 值。完成後移除該環境變數即可沿同一來源恢復預設關閉。關閉時直接使用原 client、noop finish，不建立 Proxy／event-loop monitor，也沒有 first-transaction 預設報告。

診斷 helper 的聚焦檢查：`node --import tsx --test scripts/local-host/auth-phase.test.ts`；不連資料庫。六站實際結果與首敗見 Platform `output/dev021-entry-retirement-20261209/strict-solo-accepted-six.json`／`readback.json`。

最後回歸：`npm run verify:dev-local` 已納入原入口19項、native kernel生命週期5項及診斷3項，共27/27通過；`node node_modules/typescript/bin/tsc -p tsconfig.local-host.json`與相關來源lint通過。生命週期案例保留正常清理完成標記、PID消失及原埠可重新綁定斷言；父端CPU阻塞5500 ms期間，獨立子程序回應9～15 ms。父端IPC中斷會正常收掉API及自己的Vite/lease。首輪disconnect未完成清理保留，已在原生owner補上disconnect處理，不放寬驗收。
