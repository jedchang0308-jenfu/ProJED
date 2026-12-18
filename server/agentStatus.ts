import {createServiceIdentityTokenProvider} from './serviceIdentityToken.js'
import {proJetSetting} from './proJetSetting.js'
const portal = 'https://jenfu-platform-prod-9536592944.asia-east1.run.app'

export async function agentStatus(principalId:string, employeeId:string|null) {
  if (!principalId || !((process.env.PORTAL_AI_ENVIRONMENT ?? 'production') === 'production' && proJetSetting(process.env,'AI_ENABLED') === '1' && proJetSetting(process.env,'AI_PLATFORM_ORIGIN') === portal)) throw Error('agent_unavailable')
  const token = await createServiceIdentityTokenProvider({brokerOrigin:portal})(portal)
  const response = await fetch(portal+'/api/ai/v1/site-status', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(6000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({appKey:'projed',principalId,employeeId})
  })
  if (!response.ok) throw Error('agent_unavailable')
  const data = await response.json() as {status?:unknown}
  if (data.status !== 'ready' && data.status !== 'recent' && data.status !== 'empty') throw Error('agent_unavailable')
  return {status:data.status}
}
