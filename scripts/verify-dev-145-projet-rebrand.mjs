import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

const results = [];
const check = (id, passed, detail = '') => {
  results.push({ id, passed: Boolean(passed), detail });
  if (!passed) console.error(`[FAIL] ${id}${detail ? `: ${detail}` : ''}`);
  else console.log(`[PASS] ${id}`);
};

const rootManifest = JSON.parse(read('public/manifest.webmanifest'));
const quickManifest = JSON.parse(read('public/quick-task/manifest.webmanifest'));
const indexHtml = read('index.html');
const quickHtml = read('quick-task/index.html');
const pwaEntry = read('scripts/pwa-version-entry.mjs');
const brandConstants = read('src/constants/brand.ts');
const authGate = read('src/components/AuthGate.tsx');
const installAssistant = read('src/components/AppInstallAssistant.tsx');
const quickMain = read('src/quickTask/main.ts');
const quickInstall = read('src/features/quickTaskCapture/install.ts');
const originGuide = read('src/features/originSwitch/OriginSwitchGuide.tsx');
const serverHttp = read('server/http.ts');

check(
  'R01-brand-constants-pure',
  brandConstants.includes("APP_BRAND_NAME = 'ProJet'")
    && brandConstants.includes("QUICK_APP_BRAND_NAME = 'ProJet-快記'")
    && !/^\s*import\s+/m.test(brandConstants),
  'src/constants/brand.ts must stay pure and define ProJet / ProJet-快記',
);

check(
  'R02-root-manifest-rebrand-and-identity',
  rootManifest.id === '/'
    && rootManifest.start_url === '/'
    && rootManifest.scope === '/'
    && rootManifest.display === 'standalone'
    && rootManifest.name === 'ProJet'
    && rootManifest.short_name === 'ProJet'
    && rootManifest.shortcuts?.[0]?.name === 'ProJet-快記'
    && rootManifest.shortcuts?.[0]?.short_name === 'ProJet-快記'
    && rootManifest.shortcuts?.[0]?.url === '/quick-task/',
  'root manifest must rename cleanly to ProJet / ProJet-快記 while preserving identity',
);

check(
  'R03-quick-manifest-rebrand-and-identity',
  quickManifest.id === '/quick-task/'
    && quickManifest.start_url === '/quick-task/'
    && quickManifest.scope === '/quick-task/'
    && quickManifest.display === 'standalone'
    && quickManifest.name === 'ProJet-快記'
    && quickManifest.short_name === 'ProJet-快記',
  'quick manifest must rename cleanly to ProJet-快記 while preserving identity',
);

check(
  'R04-html-entries-no-legacy-brand-or-transition-hint',
  indexHtml.includes('<title>ProJet 破界 | 匯流想法，推進目標</title>')
    && !indexHtml.includes('ProJED')
    && quickHtml.includes('<title>ProJet-快記</title>')
    && quickHtml.includes('content="ProJet-快記"')
    && quickHtml.includes('<h1>ProJet-快記</h1>')
    && quickHtml.includes('前往ProJet-主程式')
    && !quickHtml.includes('ProJED'),
  'HTML entrypoints must render ProJet / ProJet-快記 without legacy ProJED text',
);

check(
  'R05-pwa-version-entry-brand-and-storage-keys',
  pwaEntry.includes('ProJet 載入未完成')
    && pwaEntry.includes("'ProJet-快記'")
    && pwaEntry.includes("'ProJet'")
    && !pwaEntry.includes('正在載入 ProJED')
    && pwaEntry.includes("const tabKey = 'projed:pwa:tab-version:v1';")
    && pwaEntry.includes("const adoptedKey = 'projed:pwa:adopted-version:v1';")
    && pwaEntry.includes("const navigationKey = 'projed:pwa:version-navigation:v1';"),
  'pwa-version-entry must show ProJet while keeping projed storage keys intact',
);

check(
  'R06-visible-ui-and-server-rebrand',
  authGate.includes('APP_BRAND_NAME')
    && !authGate.includes('>ProJED<')
    && installAssistant.includes("name: 'ProJet 主程式'")
    && installAssistant.includes("name: 'ProJet-快記'")
    && !installAssistant.includes('ProJED')
    && quickMain.includes('登入 ProJet 帳號')
    && !quickMain.includes('ProJED')
    && quickInstall.includes('從 Chrome 安裝 ProJet-快記')
    && !quickInstall.includes('ProJED')
    && originGuide.includes('ProJet-快記')
    && !originGuide.includes('ProJED')
    && serverHttp.includes('<title>ProJet 登入</title>')
    && serverHttp.includes('開啟快記'),
  'user-visible UI and server login fallback must consistently display ProJet / ProJet-快記',
);

check(
  'R07-no-legacy-transition-banner',
  ![indexHtml, quickHtml, authGate, installAssistant, quickMain, originGuide].some((text) =>
    text.includes('原 ProJED') || text.includes('原ProJED'),
  ),
  'must not add legacy transition notice per user decision',
);

const failed = results.filter((item) => !item.passed);
console.log(`DEV-145 rebrand static verification: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
