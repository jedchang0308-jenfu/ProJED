// Existing production workloads only. These public identity pins confer no IAM
// grant and are deliberately separate from represented-user authorization.
export const PROJED_AI_PRODUCTION = Object.freeze({
  origin: 'https://projed-prod-9536592944.asia-east1.run.app',
  platformOrigin: 'https://jenfu-platform-prod-9536592944.asia-east1.run.app',
  platformSubject: '101029748006912113815',
  platformEmail: 'platform-prod-runtime@jenfu-platform-prod.iam.gserviceaccount.com',
});

export function productionAiEnvironment(mode) {
  if (!['enabled','disabled'].includes(mode)) throw Error('Invalid production AI connection mode');
  return Object.entries({
    PROJED_AI_ENABLED: mode === 'enabled' ? '1' : '0',
    PORTAL_AI_ENVIRONMENT: 'production',
    PROJED_AI_PLATFORM_ORIGIN: PROJED_AI_PRODUCTION.platformOrigin,
    PROJED_AI_PLATFORM_SERVICE_SUBJECT: PROJED_AI_PRODUCTION.platformSubject,
    PROJED_AI_PLATFORM_SERVICE_EMAIL: PROJED_AI_PRODUCTION.platformEmail,
  }).map(([name,value])=>({name,value}));
}
