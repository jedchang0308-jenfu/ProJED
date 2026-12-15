import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectMeetingSynthesisDraft} from '../../src/utils/meetingSynthesisProjection.js';
import {appendMeetingTaskQuickNoteToRecordContent,appendMeetingTaskQuickNoteMetadata,validateMeetingTaskQuickNoteAggregate,reconcileMeetingTaskQuickNoteMetadata,parseMeetingTaskQuickNotesMetadata} from '../../src/utils/meetingTaskQuickNotes.js';
import type {MeetingSynthesisResponse} from '../../src/utils/meetingRecordSynthesis.js';

test('shared UI projection preserves full human evidence, protected block, quick-note links and recoverable original trace',()=>{
 const human='人類明確說明需保留的細節。\n'+'完整原稿內容。'.repeat(2000)+'\n人類原稿尾端唯一資訊。\n[專案變化匯入開始]\n保護區塊原文不可遺失。\n[專案變化匯入結束]';
 const appended=appendMeetingTaskQuickNoteToRecordContent(human,'task-fixture','會議追蹤','這是人類任務補記',Date.parse('2026-12-01T01:00:00Z'),'note-fixture');assert.ok(appended);
 const metadata=appendMeetingTaskQuickNoteMetadata({originalMetadata:'preserved'},appended.entry);assert.equal(metadata.status,'appended');
 const result:MeetingSynthesisResponse={content:'1. 本次會議總結\n- 討論了追蹤事項。\n\n2. 任務討論與結論\n2.1 @[會議追蹤](task:task-fixture)\n後續安排依人類原稿。',warnings:[],linkedTaskIds:['task-fixture'],provider:'tool-owned',model:'own-account',contractVersion:'meeting-synthesis-v2',functionVersion:'fixture',runId:'projection-fixture',generatedAt:'2026-12-06T00:00:00Z',normalization:{receivedActivityCount:0,acceptedActivityCount:0,droppedActivityCount:0},quality:{passed:true,checks:[],violations:[]}};
 const original={content:appended.content,metadata:metadata.metadata,taskLinks:[{nodeId:'task-fixture',role:'related' as const}],legacyTaskLinkNodeIds:['task-fixture']};
 const {draft}=projectMeetingSynthesisDraft(original,appended.content,result);
 assert.ok(draft.content.includes('人類原稿尾端唯一資訊'));assert.ok(draft.content.includes('保護區塊原文不可遺失'));assert.ok(draft.content.includes('這是人類任務補記'));assert.equal(draft.metadata.originalMetadata,'preserved');assert.equal(validateMeetingTaskQuickNoteAggregate(draft.content,draft.metadata).valid,true);
 assert.equal(draft.metadata.meetingSynthesis.sourceContent,appended.content);assert.equal(draft.metadata.meetingSynthesis.outputContent,draft.content);assert.equal(draft.metadata.meetingSynthesis.provider,'tool-owned');assert.ok(draft.taskLinks.some(x=>x.nodeId==='task-fixture'));
});

test('native numbered and legacy quick-note anchors retain identity and reject wrong task / duplicate ambiguity',()=>{
 const source='## 任務討論\n- 09:00 @[會議追蹤](task:task-fixture)：原始補記';
 const appended=appendMeetingTaskQuickNoteToRecordContent('', 'task-fixture','會議追蹤','原始補記',Date.parse('2026-12-01T01:00:00Z'),'note-fixture')!;
 const metadata=appendMeetingTaskQuickNoteMetadata({},appended.entry).metadata;
 for(const heading of ['## 任務討論','### 任務討論','2. 任務討論與結論']){
  const content=heading+'\n2.1 @[會議追蹤](task:task-fixture)\n- 09:00 @[會議追蹤](task:task-fixture)：原始補記';
  const reconciled=reconcileMeetingTaskQuickNoteMetadata(source,content,metadata);assert.deepEqual(reconciled.detachedIds,[]);assert.equal(validateMeetingTaskQuickNoteAggregate(content,reconciled.metadata).valid,true);
 }
 for(const content of ['2. 任務討論與結論\n- 09:00 @[其他](task:wrong-task)：原始補記','2. 任務討論與結論\n- 09:00 @[會議追蹤](task:task-fixture)：原始補記\n- 09:00 @[會議追蹤](task:task-fixture)：原始補記'])assert.deepEqual(reconcileMeetingTaskQuickNoteMetadata(source,content,metadata).detachedIds,['note-fixture']);
});

test('duplicate note IDs are rejected without changing valid original metadata',()=>{
 const appended=appendMeetingTaskQuickNoteToRecordContent('', 'task-fixture','會議追蹤','原始補記',Date.parse('2026-12-01T01:00:00Z'),'same-note-id')!;
 const valid=appendMeetingTaskQuickNoteMetadata({},appended.entry).metadata;
 assert.equal(parseMeetingTaskQuickNotesMetadata(valid).status,'valid');
 const duplicate={meetingTaskQuickNotes:{schemaVersion:1,entries:[appended.entry,{...appended.entry,text:'另一補記但重複ID'}]}};
 assert.equal(parseMeetingTaskQuickNotesMetadata(duplicate).status,'invalid');
 assert.equal(reconcileMeetingTaskQuickNoteMetadata(appended.content,appended.content,duplicate).status,'invalid');
 assert.equal(parseMeetingTaskQuickNotesMetadata(valid).status,'valid');
});
