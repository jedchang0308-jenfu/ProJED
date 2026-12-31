# DEV-144 AI 連線與原生工作階段

[本站任務](../dev_task.md#dev-144) · [授權與撤回](SPEC-151-external-acceptance.md#autonomy-p0)

## 邀請與身分

來源 [JENFU/DEV-023#snapshot](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/4773b960/ai-doc/specs/DEV-023-unified-ai-access.md#snapshot)。沿用 DEV-144 測試與原生接線。P0-1 在同一交易內以一次集合查詢讀取所有候選邀請，每筆仍由 OrgMaster v1 函式確認，保留本人、邀請、看板、角色、有效狀態及唯一結果比對。管理員沿用原核定能力，略過未使用的逐能力計算。

- 隔離驗證入口為 `verify:dev-144:unit`、`verify:dev-144:pg`、`verify:dev-144:effects`。比對 0、1、10、128 筆，拒絕缺失、重複、錯人、錯板、錯角色及停用資格。另驗行事曆讀取與撤銷。只在受信任本機候選設定 `DEV023_PLATFORM_QA_ROOT` 執行同程序整合，預設不載入。

## 交易與鎖定

- 依序取得 runtime 共用鎖、同一 AI connection 的獨占鎖、原生帳號共用鎖。準備登入意圖只取第一把鎖，不含網路交換。所有鎖隨交易釋放。一般讀取共用，真人登入、改權、中央失效及單一連線撤銷沿用全站獨占。資格採既有權限與邀請上限交集，提前跳過必被排除的能力，仍執行原生判權。
- 0069 同步修正 0057 登入意圖與 0063 工作階段兩處 INSERT 觸發器。僅改應用的初次並行準備在 0057 因升鎖死結，已將兩處納入同一次前向遷移。中央撤銷寫入仍需獨占，登入時照常核對 cursor。禁止先用舊版應用承接 71 列。未來發布先讓相容執行檔在 70 列使用舊獨占模式，備妥可接受 71 列的回復版本再遷移。演練範圍與交付狀態見[原任務](../dev_task.md#dev-144)。
- 執行 `DEV023_LOCK_QA=1` 搭配 `npm run verify:dev-144:pg`，測 0、1、10、128 筆已接受邀請，驗同一 intent 競爭只生效一次、在途建連與撤銷、改權等待後可見集合縮減，以及新舊鎖 SQL 分支。CI 同步執行。舊分支用不存在的版本測鎖，未實際啟動舊映像。完整輸出含 queue、lock、boards、qualification、commit，單位毫秒。

## 70 與 71 列相容回復

相容版本維持 #147 的 70 列來源、既有獨占寫入與舊操作端點。只新增一個可接受的完整校驗集合，為既有 70 列後接 #149 的 `0069_ai_admission_fence_v1` 原始 LF 版本。缺列、錯版、錯雜湊、額外列仍拒絕。Windows 取出 0069 時固定 LF，避免換行轉換造成不同校驗值。不得對已套用的遷移改寫或刪除。

`DEV-139 isolated validation` 的 `admission-recovery` 工作從三份固定提交讀取實際後端，搭配當前 71 列候選執行 `verify-isolated.ps1 -AdmissionRecoveryOnly`。專用的暫時 PostgreSQL 先驗既有 61→70 路徑，再使用 #149 migrator 前進及重播至 71。每次以該來源自己的 runtime、原生判權、簽章 HTTP 和 readiness 驗證。資格為合成，無真實登入或正式服務。比較舊版拒絕、跨版任務資料與命令回執、私人看板拒絕、跨版撤銷，以及讓不同版本先持鎖的兩種排隊順序。報告中 elapsedMs 是整筆本機建連時間，不是純鎖等待或正式延遲。

本演練不生成正式映像或指定回復 digest。正式操作仍須由 owner 依既有發布契約，先確認受保護來源、回復成品及相容證據。若待用來源改變，先確認輸入等價或以新來源重驗。

[跨站驗證、升級順序與原量測](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L20-L44)
