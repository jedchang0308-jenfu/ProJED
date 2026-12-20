import useBoardStore from '../store/useBoardStore';
import useDialogStore from '../store/useDialogStore';
import useRecordStore from '../store/useRecordStore';
import { useWbsStore } from '../store/useWbsStore';
import { getMeetingRecordActionState, getRecordDraftSignature } from '../utils/meetingRecordWorkflow';
import { forceFlushMeetingDraft } from './useMeetingDraftRecovery';

type GuardOptions = {
  title?: string;
  message?: string;
  clearsLocalRecovery?: boolean;
};

export function readDraftGuardState() {
  const { activeWorkspaceId, activeBoardId } = useBoardStore.getState();
  const { draft, saving, isMeetingMode, meetingActivities, meetingSynthesisStatus,
    meetingSynthesisError, draftBaselineSignature, lastSaveFeedback, saveDraft, closePanel } = useRecordStore.getState();
  const isDirty = draft && (isMeetingMode && draft.type === 'meeting'
    ? getMeetingRecordActionState({
        draft, activeWorkspaceId, activeBoardId, saving, meetingSynthesisStatus, meetingSynthesisError,
        meetingActivityCount: meetingActivities.length, draftBaselineSignature, lastSaveFeedback,
      }).isDirty
    : getRecordDraftSignature(draft) !== draftBaselineSignature);
  return { draft, isDirty, isMeetingMode, closePanel, saveDraft, nodes: useWbsStore.getState().nodes,
    showActionDialog: useDialogStore.getState().showActionDialog };
}

export const useRecordDraftGuard = () => guardRecordDraft;

async function guardRecordDraft(action: () => void | Promise<void>, options: GuardOptions = {}) {
  const { draft, isDirty, nodes, saveDraft, showActionDialog } = readDraftGuardState();
  if (!draft || !isDirty) {
    await action();
    return true;
  }

  if (draft.type === 'meeting' && !options.clearsLocalRecovery) {
    if (await forceFlushMeetingDraft()) {
      await action();
      return true;
    }

    const recoveryChoice = await showActionDialog({
      title: '尚未完成本機保存',
      message: '目前會議內容尚未完成裝置保存，請先重試保護或存成草稿。',
      actions: [
        {
          id: 'retry_flush',
          label: '重試保護',
          description: '完成本機保存後繼續目前操作。',
          variant: 'primary',
        },
        {
          id: 'save_and_continue',
          label: '存草稿後繼續',
          description: '以正式草稿保存目前內容後繼續。',
          variant: 'secondary',
        },
        {
          id: 'cancel',
          label: '繼續編輯',
          variant: 'secondary',
        },
      ],
    });
    if (recoveryChoice === 'retry_flush') {
      if (!(await forceFlushMeetingDraft())) return false;
      await action();
      return true;
    }
    if (recoveryChoice === 'save_and_continue') {
      const saved = await saveDraft({ nodes });
      if (!saved) return false;
      await action();
      return true;
    }
    return false;
  }

  const choice = await showActionDialog({
    title: options.title ?? '目前紀錄有未儲存變更',
    message: options.message ?? '繼續操作會離開或替換目前草稿。你可以先存草稿，或不儲存新變更後繼續。',
    actions: [
      {
        id: 'save_and_continue',
        label: '存草稿後繼續',
        description: '保存目前內容為草稿，不會發布。',
        variant: 'primary',
      },
      {
        id: 'continue_without_saving',
        label: '不儲存，繼續',
        description: '不保存新變更；既有已保存草稿不會被刪除。',
        variant: 'danger',
      },
      {
        id: 'cancel',
        label: '取消',
        variant: 'secondary',
      },
    ],
  });

  if (choice === 'save_and_continue') {
    const saved = await saveDraft({ nodes });
    if (!saved) return false;
    await action();
    return true;
  }

  if (choice === 'continue_without_saving') {
    await action();
    return true;
  }

  return false;
}
