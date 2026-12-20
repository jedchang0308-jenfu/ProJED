import { readDraftGuardState } from './useRecordDraftGuard';
import { forceFlushMeetingDraft } from './useMeetingDraftRecovery';

export const useMeetingModeExitGuard = () => requestExitMeetingMode;

async function requestExitMeetingMode() {
  const { isMeetingMode, isDirty, closePanel, nodes, saveDraft, showActionDialog } = readDraftGuardState();
  if (!isMeetingMode) return;

  if (!isDirty) {
    closePanel();
    return;
  }

  if (await forceFlushMeetingDraft()) {
    closePanel();
    return;
  }

  const choice = await showActionDialog({
    title: '尚未完成本機保存',
    message: '目前內容尚未完成裝置保存，請先重試保護或存成草稿。',
    actions: [
      {
        id: 'retry_flush',
        label: '重試保護',
        description: '完成本機保存後離開，不會發布。',
        variant: 'primary',
      },
      {
        id: 'save_and_exit',
        label: '存草稿後離開',
        description: '以正式草稿保存目前內容後離開。',
        variant: 'secondary',
      },
      {
        id: 'cancel',
        label: '取消',
        variant: 'secondary',
      },
    ],
  });

  if (choice === 'retry_flush') {
    if (await forceFlushMeetingDraft()) closePanel();
    return;
  }

  if (choice === 'save_and_exit') {
    const saved = await saveDraft({ nodes });
    if (saved) closePanel();
  }
}
