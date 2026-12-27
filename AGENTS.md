# ProJet 工作指引

- 新增或修改業務功能時，遵循 [Jenfu-Platform AI 操作設計原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/contracts/ai-app/v1/README.md#design-principles-for-ai-operations)，確保資訊充分、結果可靠、設計精簡，沿用原生業務規則與權限，避免重複控制。
- 遵循 [Platform 雲端原生維運規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#雲端原生維運)，優先沿用原生工具，避免重複驗證及業務對發布工具的非必要依賴。
- 依[七站最高架構原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#architecture-principles)落實唯一權威、最小相依、獨立自治及安全一致。見[本站任務](ai-doc/specs/SPEC-151-external-acceptance.md#autonomy-p0)。
- 開發、合併與發布依 [Platform 共同驗收規則（方案 D）](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)選測，依 [STG 與 PROD 功能等效規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#stg-prod-parity)核對受影響行為。本站任務見 [DEV-151](ai-doc/specs/SPEC-151-external-acceptance.md)，沿用本站發布與回復流程。


角色與任用依 [七站共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#role-authority) 及 [本站驗收](ai-doc/specs/SPEC-151-external-acceptance.md)，已生效角色不重複採用。
