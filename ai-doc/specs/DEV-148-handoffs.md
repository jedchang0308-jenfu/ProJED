# ProJet DEV-148 跨專案交接

每節可單獨複製到對應專案。Platform 和 OrgMaster 優先並行，其餘可同步盤點。所有項目目前待交接。

## Jenfu Platform

請以 Jenfu Platform 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請主責 SSO、入口、AI 與共用資料庫管理面。先交付 v4 audience=projed 的新版對照、簽章驗證與正反例給 ProJet，並確認 OrgMaster 發布版本。保留 /api/auth/projed/*、callback、Main／Quick 全部網址。先升級接收端，嚴格綁定 issuer、client、audience、版本與服務身分，禁止任意別名。驗證錯配拒絕、重放、登入意圖、記住裝置、全域登出、撤權、AI grant 與操作去重。更新地圖、七項 PORTAL_*PROJED* 設定、共用啟動、發布與六／七站容量設定。提供既有唯讀權限可見的角色、ACL、跨契約依賴與復原缺口，勿讀其他系統核心表。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## OrgMaster

請以 OrgMaster 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請主責行政能力定義、v4/v5 命令與政策、principal 發布、目錄、私人與外部帳號准入、中央撤權。盤點 065–071 及後續相依，提供新版本契約與隔離樣本給 Platform 和 ProJet。兩代代碼映射同一身分，不能聯集權限或建立第二份授權。比對員工、外部人員、管理員、停權、已撤權與無資格者，舊碼不得繞過撤權。驗證發布版本、撤權序號、批次命令去重及回退。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## AI_PDM

請以 AI_PDM 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請盤點 config/platform、local-host-handoff、Supabase 正式及測試目標防護、shadow 與 storage 安全腳本。更新顯示名稱與可遷移代碼，保留既有受保護 ref、網址和拒絕條件。以隔離測試證明新舊名稱都不能誤寫 ProJet 正式或測試目標，回歸 PDM 登入與登出。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## JF-FMS

請以 JF-FMS 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請盤點 local-host-handoff/v1、dev072-reset-plan、AI 契約與權限投影。更新現行名稱，驗證重置計畫仍排除新舊 ProJet schema、全域角色、其他資料庫及程序。只做隔離 dry-run，回歸本機交接、登入登出及 AI 來源隔離。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## Grease Trap

請以 Grease Trap 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請在最新主線查核 README、Platform onboarding、入口及共用 SSO 引用。更新現行名稱，驗證舊書籤、匿名拒絕與跨站登出。若只有文件命中，列出證據，不為更名新增執行期依賴。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## ERP／HCM

請以 ERP／HCM 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請從實際主線補查 appKey、SSO、入口、角色目錄、AI、資料庫防護與七站容量演練。列出直接、間接與無引用結果。若有呼叫，驗證新版與既有交接格式及撤權，保持容量與 ERP 發布狀態不變。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## AI-QMS

請以 AI-QMS 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請核對現行規格、啟動路徑、共用工具與系統連結中的舊品牌。只更新仍生效的引用，保留歷史證據及原網址。若沒有執行期引用，回報查核版本與範圍即可。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## AI-Product-Nexus

請以 AI-Product-Nexus 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請核對現行規格、啟動路徑、共用工具與系統連結中的舊品牌。只更新仍生效的引用，保留歷史證據及原網址。若沒有執行期引用，回報查核版本與範圍即可。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## ai-dev-resource-governor

請以 ai-dev-resource-governor 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請核對現行規格、啟動路徑、共用工具與系統連結中的舊品牌。只更新仍生效的引用，保留歷史證據及原網址。若沒有執行期引用，回報查核版本與範圍即可。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。

## WarRoom

請以 WarRoom 專案接手 ProJet 主控 DEV-148 的配合工作。正式名稱 ProJet，代碼 projet，前綴 PROJET_。所有網址不變，保留使用者內容、ID、既有功能及歷史收據。

請核對現行規格、啟動路徑、共用工具與系統連結中的舊品牌。只更新仍生效的引用，保留歷史證據及原網址。若沒有執行期引用，回報查核版本與範圍即可。

限本專案分支開發與隔離驗證，保留其他修改。未協調前不單方切換契約。不得部署、改正式資料或 IAM／Secret、重寫已套用 migration 或停用服務。請回傳主線與候選 SHA、PR、改動與保留項、相容矩陣、測試結果、阻塞和復原方式給 ProJet DEV-148，勿附憑證。
