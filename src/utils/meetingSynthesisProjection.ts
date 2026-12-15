import type {MeetingSynthesisResponse} from './meetingRecordSynthesis.js';
import {extractTaskMentionIds,syncTaskLinksFromRecordContent,type DraftTaskLink} from './recordContentMentions.js';
import {mergeHumanDraftWithAiSynthesis} from './humanDraftSynthesisMerge.js';
import {reconcileMeetingTaskQuickNoteMetadata} from './meetingTaskQuickNotes.js';

export const createMeetingSynthesisTraceMetadata = (
  result: MeetingSynthesisResponse,
  sourceContent: string,
  outputContent: string,
) => ({
  runId: result.runId,
  contractVersion: result.contractVersion,
  functionVersion: result.functionVersion,
  provider: result.provider,
  model: result.model,
  generatedAt: result.generatedAt,
  normalization: result.normalization,
  quality: result.quality,
  warnings: result.warnings,
  sourceContent,
  outputContent,
});


export const getMeetingSynthesisMergeViolations = (aiContent: string, mergedContent: string) => {
  const violations: string[] = [];
  for (const heading of ['1. 本次會議總結', '2. 任務討論與結論', '3. 其他']) {
    if (!aiContent.includes(heading)) continue;
    const occurrenceCount = mergedContent.split(heading).length - 1;
    if (occurrenceCount !== 1) violations.push(`SECTION_COUNT:${heading}:${occurrenceCount}`);
  }
  const mergedTaskIds = new Set(extractTaskMentionIds(mergedContent));
  if (extractTaskMentionIds(aiContent).some(taskId => !mergedTaskIds.has(taskId))) {
    violations.push('TASK_MENTION_LOST');
  }
  if (/^2\.\d+(?:\.\d+)*\s+/m.test(mergedContent) && !mergedContent.includes('2. 任務討論與結論')) {
    violations.push('ORPHAN_TASK_HEADING');
  }
  return violations;
};

export function projectMeetingSynthesisDraft<T extends {content:string;metadata?:Record<string,unknown>;taskLinks:DraftTaskLink[];legacyTaskLinkNodeIds?:string[]}>(preserved:T,sourceContent:string,result:MeetingSynthesisResponse){
 const mergedContent=mergeHumanDraftWithAiSynthesis(result.content,sourceContent);
 const violations=getMeetingSynthesisMergeViolations(result.content,mergedContent);
 if(violations.length)throw new Error('AI 整理結果在合併後未通過完整性檢查，原始草稿已保留，請重試。');
 const quick=reconcileMeetingTaskQuickNoteMetadata(sourceContent,mergedContent,preserved.metadata);
 if(quick.status==='invalid'||quick.detachedIds.length)throw new Error('AI 整理結果無法唯一重定位任務會議補記，原始草稿已保留，請重試。');
 const legacyTaskLinkNodeIds=Array.from(new Set([...(preserved.legacyTaskLinkNodeIds??[]),...result.linkedTaskIds]));
 const draft={...preserved,status:'draft' as const,content:mergedContent,metadata:{...(preserved.metadata??{}),...quick.metadata,meetingSynthesis:createMeetingSynthesisTraceMetadata(result,sourceContent,mergedContent)},legacyTaskLinkNodeIds,taskLinks:syncTaskLinksFromRecordContent(mergedContent,preserved.taskLinks,legacyTaskLinkNodeIds)};
 return {draft,mergedContent};
}
