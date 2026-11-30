# ProJED / DEV-139｜主站與 Quick 工作階段授權驗收

**P2 · 本次主站與 Quick 工作階段授權驗收已結案（2026-11-30）。** ProJED 負責兩入口的工作階段、工作區／看板、私人資料及交易。中央身分由 Jenfu-Platform 交接，外部資格由 OrgMaster 核准。

## 結案紀錄

- **隔離驗收**　候選 `5f68ecf3` 的 PostgreSQL 17 與 OCI 檢查均通過。中央撤權使同帳號兩入口的舊工作階段失效，未受影響帳號仍可用。本地看板降權後，新登入保留其他獨立看板權限。主站與 Quick 的瀏覽器檢查、舊 Quick 更新及回應遺失後依原 `captureId` 讀回均已驗證。完整本機 PG18 套件在既有 Calendar 案例逾時，該套件保留原結果。[ProJED 驗收 PR #73](https://github.com/jedchang0308-jenfu/ProJED/pull/73) · [PG17 與 OCI 收據](https://github.com/jedchang0308-jenfu/ProJED/actions/runs/46354104655) · [Platform 同批驗收](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/255#issuecomment-7269849120)
- **正式發布**　沿用 2026-11-26 換址收據。當次發布讀回 generation 51，`projed-prod-00025-tnt` 承接 100% 流量，已核對原帳號、既有工作區／看板、主站重載 Session 與 Quick 本機草稿。此次雙入口隔離驗收的 PR 交付測試與證據，沿用該正式發布。[ProJED 正式換址 PR #70](https://github.com/jedchang0308-jenfu/ProJED/pull/70) · [正式切流收據](https://github.com/jedchang0308-jenfu/ProJED/blob/068803e391f55b4370eb4a7d6eebac543580ae98/ai-doc/specs/SPEC-139-projed-jenfu-platform-onboarding.md#L915)

後續登入、外部邀請或權限異動時，補驗兩入口受影響的案例。

## 架構定案

| 時點 | 行為與資料邊界 |
| --- | --- |
| 主站或 Quick 登入 | 各入口以自己的 cookie 與 callback 建立伺服器工作階段，允許兩邊登入不同帳號、各自登出。在簽發交易中，以可信 Principal 對回原帳號 UUID，核對來源准入及版本，按工作區／看板成員、繼承角色、能力矩陣與有效外部資格計算一次快照並保存。 |
| 日常讀寫 | 查詢、編輯、重載與 Quick 同步都用該入口自己的有效快照。後端同時檢查目標目前的工作區、看板及私人歸屬，日常上游授權查詢為零。外部邀請只有在相符身分接受且中央核准後才能成為指定看板成員，新增的權限於下次登入生效。 |
| 中央撤銷 | Platform 改身分世代或 OrgMaster 改 ProJED 准入時，在同一個共享 PostgreSQL 交易呼叫 `projed_contract.invalidate_google_sessions_v1(text)`，推進原帳號的授權版本。來源與版本一起提交或回滾，所有受影響的舊工作階段在下一次請求遭拒。恢復須重新登入。 |
| 本地撤權 | 移除工作區／看板成員、降低角色或縮減能力時，由 ProJED 在異動交易使含被撤權限的工作階段失效。原有私人或其他獨立授權可在重新登入後取得。普通離職或單板移除按公司／資源範圍處理；ProJED 准入被停用時只封住該應用兩入口；受控全域停用依中央契約作用於該 Principal。 |

寫入與撤權沿現有交易鎖及帳號授權版本排序。先取得鎖且通過判權的寫入可在撤權前完成；撤權已提交後才取得鎖的舊工作階段須拒絕，不能留下任務或成功回執。Quick 在本機先存草稿，只有確認該帳號的提交回執才標為已同步。逾時按原帳號與 `captureId` 查回或重送，同內容回原結果；同識別但內容不同則回衝突，換帳不得送出前一人的草稿。[ProJED / DEV-139 工作階段、交易與 Quick 回執契約](SPEC-139-projed-jenfu-platform-onboarding.md) · [中央撤銷函式](../../db/migrations/0045_central_session_revocation_v1.sql) · [本地授權快照](../../db/migrations/0047_login_permission_snapshot_v1.sql)

## 接手與驗收

1. **建立對照。** 用同一帳號從主站、Quick 各建一個 Session，另備未受影響帳號。對每個新 Session 計一次解析；查板、寫入任務及 Quick 同步各自驗零上游查權。另以兩入口不同帳號核對獨立登出及草稿歸屬。
2. **分兩類異動。** 在隔離候選先從 OrgMaster 正常入口停用／恢復 ProJED 准入，驗兩入口舊 Session 持續失效、恢復後只有新登入可用。再從 ProJED 分享或成員入口移除單一看板角色，驗兩入口原有的該板授權消失、其他獨立授權及未受影響者依然正確。用已核准且已接受的外部成員和待核准者對照。[ProJED / DEV-139 外部協作者](SPEC-139-projed-jenfu-platform-onboarding.md#dev139-external-access)
3. **驗提交邊界。** 在任務專屬 PostgreSQL 核對兩種先後順序、業務紀錄及回執數。對 Quick 已提交但回應遺失的案例，用原識別重送，確認只產生一筆；尚未獲准提交的草稿可保留並重開。記錄受測版本、入口及結果，沿既有 Vite／PWA 與 ProJED 獨立本地入口執行。

正式主站／Quick 的原帳號、草稿及換址驗收沿用既有紀錄；中央撤銷與本地降權分別對回對應版本的收據。Portal 入口與身分交接由 Jenfu-Platform / DEV-007 承接。[ProJED / DEV-139 正式換址紀錄](SPEC-139-projed-jenfu-platform-onboarding.md#dev139-guided-origin-switch) · [Jenfu-Platform / DEV-007 接入契約](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/33071534/ai-doc/specs/DEV-007-projed-onboarding.md)
