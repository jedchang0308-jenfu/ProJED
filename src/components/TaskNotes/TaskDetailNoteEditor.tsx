import React from 'react';
import TaskPurposeGuidance from './TaskPurposeGuidance';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  FORMAT_TEXT_COMMAND,
  INSERT_LINE_BREAK_COMMAND,
  KEY_DOWN_COMMAND,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  UNDO_COMMAND,
  type EditorState,
  type TextFormatType,
} from 'lexical';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListItemNode,
  ListNode,
  REMOVE_LIST_COMMAND,
} from '@lexical/list';
import { $isLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import {
  $createHeadingNode,
  $isHeadingNode,
  HeadingNode,
} from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import { mergeRegister } from '@lexical/utils';
import {
  ALargeSmall,
  Bold,
  Italic,
  Link,
  List,
  ListOrdered,
  Plus,
  Redo2,
  RemoveFormatting,
  Trash2,
  Undo2,
  Underline,
} from 'lucide-react';
import type { TaskDetailNote } from '../../types';
import { TaskDetailSectionAction, TaskDetailSectionActions, TaskDetailSectionHeader } from '../TaskDetailSectionHeader';
import { TASK_NOTE_CONTENT_SURFACE_CLASS_NAME } from './TaskNoteContentSurface';
import {
  createTaskNoteRichContent,
  getTaskNoteEditorStateJson,
  sanitizeTaskNoteUrl,
  taskNoteRichContentToPlainText,
} from '../../utils/taskNoteRichContent';

type TaskDetailNoteDetailsEditorProps = {
  variant?: 'details';
  canEdit: boolean;
  accountId: string | null;
  taskId: string;
  isDescription: boolean;
  note: TaskDetailNote;
  titleEditable?: boolean;
  onAdd: () => void;
  onDelete: () => void;
  onSave: () => void;
  onUpdate: (updates: Partial<TaskDetailNote>) => void;
};

type TaskDetailNoteCellEditorProps = {
  variant: 'cell';
  canEdit: boolean;
  taskId: string;
  note: TaskDetailNote;
  onUpdate: (updates: Pick<TaskDetailNote, 'content' | 'richContent'>) => void;
  onCommit: (intent: 'enter' | 'blur' | 'save') => void;
  onCancel: () => void;
};

type TaskDetailNoteEditorProps =
  | TaskDetailNoteDetailsEditorProps
  | TaskDetailNoteCellEditorProps;

const TASK_NOTE_EDITOR_HEIGHTS_KEY = 'projed.taskDetailNote.heights.v2';
const TASK_NOTE_EDITOR_MIN_HEIGHT = 36;
const TASK_NOTE_EDITOR_MAX_HEIGHT = 960;
const TASK_NOTE_EDITOR_KEYBOARD_RESIZE_STEP = 12;

const clampTaskNoteEditorHeight = (value: number) => Math.min(
  TASK_NOTE_EDITOR_MAX_HEIGHT,
  Math.max(TASK_NOTE_EDITOR_MIN_HEIGHT, Math.round(value)),
);

const getTaskNoteEditorHeightScopeKey = (
  accountId: string | null,
  taskId: string,
  noteId: string,
): string | null => {
  if (!accountId || !taskId || !noteId) return null;
  return [accountId, taskId, noteId].map(encodeURIComponent).join(':');
};

const readTaskNoteEditorHeight = (scopeKey: string | null): number | null => {
  if (!scopeKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TASK_NOTE_EDITOR_HEIGHTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = Number(parsed[scopeKey]);
    return Number.isFinite(value) ? clampTaskNoteEditorHeight(value) : null;
  } catch {
    return null;
  }
};

const writeTaskNoteEditorHeight = (scopeKey: string | null, height: number) => {
  if (!scopeKey || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(TASK_NOTE_EDITOR_HEIGHTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const heights = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
    heights[scopeKey] = clampTaskNoteEditorHeight(height);
    window.localStorage.setItem(TASK_NOTE_EDITOR_HEIGHTS_KEY, JSON.stringify(heights));
  } catch {
    // Layout preferences are best-effort and must not block editing.
  }
};

const editorTheme = {
  heading: {
    h3: 'mb-1 mt-2 text-sm font-semibold leading-6 text-slate-900',
  },
  link: 'break-all text-blue-600 underline decoration-blue-300 underline-offset-2',
  list: {
    listitem: 'ml-5 pl-0.5',
    ol: 'list-decimal',
    ul: 'list-disc',
  },
  paragraph: 'min-h-6',
  text: {
    bold: 'font-semibold',
    italic: 'italic',
    strikethrough: 'line-through',
    underline: 'underline underline-offset-2',
    underlineStrikethrough: 'underline line-through underline-offset-2',
  },
};

// Goal table cells use the same 20px rhythm as their read-only surface.
// Keep the full note editor's roomier paragraph spacing unchanged.
const cellEditorTheme = {
  ...editorTheme,
  heading: {
    h3: 'text-sm font-semibold leading-5 text-slate-900',
  },
  paragraph: 'min-h-5 leading-5',
};

const initializeLegacyContent = (content: string) => () => {
  const root = $getRoot();
  root.clear();
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach(line => {
    const paragraph = $createParagraphNode();
    if (line) paragraph.append($createTextNode(line));
    root.append(paragraph);
  });
};

const EditorEditablePlugin: React.FC<{ editable: boolean }> = ({ editable }) => {
  const [editor] = useLexicalComposerContext();
  React.useLayoutEffect(() => editor.setEditable(editable), [editable, editor]);
  return null;
};

const LinkSafetyPlugin: React.FC = () => {
  const [editor] = useLexicalComposerContext();

  React.useEffect(() => editor.registerNodeTransform(LinkNode, linkNode => {
    if (sanitizeTaskNoteUrl(linkNode.getURL())) return;
    linkNode.getChildren().forEach(child => linkNode.insertBefore(child));
    linkNode.remove();
  }), [editor]);

  return null;
};

interface ToolbarState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  heading: boolean;
  bullet: boolean;
  number: boolean;
  link: boolean;
}

const EMPTY_TOOLBAR_STATE: ToolbarState = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  heading: false,
  bullet: false,
  number: false,
  link: false,
};

const ToolbarButton: React.FC<{
  active?: boolean;
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  wide?: boolean;
}> = ({ active = false, children, label, onClick, wide = false }) => (
  <button
    type="button"
    onMouseDown={event => event.preventDefault()}
    onPointerDown={event => event.preventDefault()}
    onClick={onClick}
    aria-label={label}
    aria-pressed={active}
    title={label}
    className={[
      'inline-flex h-9 shrink-0 items-center justify-center rounded-md border text-slate-600 transition md:h-8',
      wide ? 'min-w-11 px-2 text-xs font-medium md:min-w-10' : 'w-9 md:w-8',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200',
      active
        ? 'border-blue-200 bg-blue-50 text-blue-700'
        : 'border-transparent bg-transparent hover:bg-slate-100 hover:text-slate-900',
    ].join(' ')}
  >
    {children}
  </button>
);

const StrikethroughFormatIcon: React.FC = () => (
  <span
    className="relative inline-flex h-4 w-4 items-center justify-center"
    aria-hidden="true"
    data-task-note-strikethrough-icon="aa-line"
  >
    <ALargeSmall size={17} strokeWidth={1.8} />
    <span className="pointer-events-none absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-current" />
  </span>
);

const findSelectionState = (): ToolbarState => {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return EMPTY_TOOLBAR_STATE;

  let currentNode = selection.anchor.getNode();
  let heading = false;
  let bullet = false;
  let number = false;
  let link = false;
  while (currentNode && currentNode.getType() !== 'root') {
    if ($isHeadingNode(currentNode)) heading = currentNode.getTag() === 'h3';
    if ($isListNode(currentNode)) {
      bullet = currentNode.getListType() === 'bullet';
      number = currentNode.getListType() === 'number';
    }
    if ($isLinkNode(currentNode)) link = true;
    const parent = currentNode.getParent();
    if (!parent) break;
    currentNode = parent;
  }

  return {
    bold: selection.hasFormat('bold'),
    italic: selection.hasFormat('italic'),
    underline: selection.hasFormat('underline'),
    strikethrough: selection.hasFormat('strikethrough'),
    heading,
    bullet,
    number,
    link,
  };
};

const unwrapSelectedLinks = () => {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  const links = new Map<string, LinkNode>();
  selection.getNodes().forEach(node => {
    let current = node;
    while (current && current.getType() !== 'root') {
      if ($isLinkNode(current)) links.set(current.getKey(), current);
      const parent = current.getParent();
      if (!parent) break;
      current = parent;
    }
  });
  links.forEach(linkNode => {
    linkNode.getChildren().forEach(child => linkNode.insertBefore(child));
    linkNode.remove();
  });
};

const NoteToolbarPlugin: React.FC<{
  canEdit: boolean;
  noteTitle: string;
  onSave: () => void;
  onBeforeMutation: () => void;
  showToolbar?: boolean;
}> = ({ canEdit, noteTitle, onSave, onBeforeMutation, showToolbar = true }) => {
  const [editor] = useLexicalComposerContext();
  const [isOpen, setIsOpen] = React.useState(false);
  const [state, setState] = React.useState<ToolbarState>(EMPTY_TOOLBAR_STATE);
  const [linkError, setLinkError] = React.useState('');

  const updateToolbar = React.useCallback(() => {
    setState(findSelectionState());
  }, []);

  React.useEffect(() => mergeRegister(
    editor.registerUpdateListener(({ editorState }) => {
      editorState.read(updateToolbar);
    }),
    editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        updateToolbar();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    ),
  ), [editor, updateToolbar]);

  const requestLink = React.useCallback(() => {
    const enteredUrl = window.prompt('輸入連結網址；留空可移除連結', 'https://');
    if (enteredUrl === null) return;
    if (!enteredUrl.trim()) {
      onBeforeMutation();
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
      setLinkError('');
      return;
    }
    const safeUrl = sanitizeTaskNoteUrl(enteredUrl);
    if (!safeUrl) {
      setLinkError('僅支援 http、https、mailto 或 tel 連結。');
      return;
    }
    setLinkError('');
    onBeforeMutation();
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, safeUrl);
  }, [editor, onBeforeMutation]);

  React.useEffect(() => editor.registerCommand(
    KEY_DOWN_COMMAND,
    event => {
      if (event.isComposing || event.keyCode === 229 || editor.isComposing()) return false;
      const target = event.target as HTMLElement | null;
      if (!target || !editor.getRootElement()?.contains(target)) return false;
      const systemKey = event.ctrlKey || event.metaKey;
      const shortcut = event.key.toLowerCase();

      if (systemKey && shortcut === 'k') {
        event.preventDefault();
        event.stopPropagation();
        requestLink();
        return true;
      }
      if (systemKey && shortcut === 's') {
        event.preventDefault();
        event.stopPropagation();
        onSave();
        return true;
      }
      if (systemKey && ['a', 'b', 'i', 'u', 'z', 'y'].includes(shortcut)) {
        if (shortcut !== 'a') onBeforeMutation();
        event.stopPropagation();
      }
      return false;
    },
    COMMAND_PRIORITY_HIGH,
  ), [editor, onBeforeMutation, onSave, requestLink]);

  const formatText = (format: TextFormatType) => {
    onBeforeMutation();
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, format);
  };
  const setParagraph = () => {
    onBeforeMutation();
    editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    editor.update(() => $setBlocksType($getSelection(), () => $createParagraphNode()));
  };
  const setHeading = () => {
    onBeforeMutation();
    editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    editor.update(() => $setBlocksType(
      $getSelection(),
      () => state.heading ? $createParagraphNode() : $createHeadingNode('h3'),
    ));
  };
  const setList = (kind: 'bullet' | 'number') => {
    onBeforeMutation();
    const active = kind === 'bullet' ? state.bullet : state.number;
    editor.dispatchCommand(
      active
        ? REMOVE_LIST_COMMAND
        : kind === 'bullet' ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
      undefined,
    );
  };
  const clearFormatting = () => {
    onBeforeMutation();
    editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      selection.getNodes().forEach(node => {
        if ($isTextNode(node)) {
          node.setFormat(0);
          node.setStyle('');
        }
      });
      unwrapSelectedLinks();
      $setBlocksType(selection, () => $createParagraphNode());
    });
  };

  if (!canEdit) return null;

  // Cell editing keeps the same keyboard commands and URL safety checks, but
  // intentionally has no persistent details toolbar/card chrome.
  if (!showToolbar) return null;

  return (
    <div className="inline-flex h-full w-7 shrink-0 md:relative" data-task-note-format-control="true">
      <TaskDetailSectionAction
        onMouseDown={event => event.preventDefault()}
        onPointerDown={event => event.preventDefault()}
        onClick={() => {
          setLinkError('');
          setIsOpen(current => !current);
        }}
        aria-label={'文字格式：' + (noteTitle || '未命名備註')}
        aria-expanded={isOpen}
        aria-haspopup="true"
        title="文字格式"
        className="rounded-l-[5px]"
        data-task-note-format-toggle="true"
      >
        <span aria-hidden="true" className="text-sm font-semibold leading-none underline decoration-1 underline-offset-2">A</span>
      </TaskDetailSectionAction>
      {isOpen ? (
        <div
          role="toolbar"
          aria-label={'文字格式工具：' + (noteTitle || '未命名備註')}
          className="absolute left-0 top-full z-40 mt-1 w-full max-w-xl overflow-x-auto overscroll-x-contain rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl md:left-auto md:right-8 md:top-1/2 md:mt-0 md:w-max md:max-w-[calc(60pt+1.75rem)] md:-translate-y-1/2"
          data-task-note-toolbar-popover="true"
          data-task-note-toolbar-placement="anchored-below-mobile-desktop-left"
          data-task-note-toolbar-persistence="toggle-only"
        >
          <div className="flex w-max items-center gap-0.5">
            <ToolbarButton label="復原" onClick={() => { onBeforeMutation(); editor.dispatchCommand(UNDO_COMMAND, undefined); }}>
              <Undo2 size={15} />
            </ToolbarButton>
            <ToolbarButton label="重做" onClick={() => { onBeforeMutation(); editor.dispatchCommand(REDO_COMMAND, undefined); }}>
              <Redo2 size={15} />
            </ToolbarButton>
            <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
            <ToolbarButton active={!state.heading && !state.bullet && !state.number} label="本文" onClick={setParagraph} wide>
              本文
            </ToolbarButton>
            <ToolbarButton active={state.heading} label="小標題" onClick={setHeading} wide>
              小標題
            </ToolbarButton>
            <ToolbarButton active={state.bold} label="粗體" onClick={() => formatText('bold')}>
              <Bold size={15} />
            </ToolbarButton>
            <ToolbarButton active={state.italic} label="斜體" onClick={() => formatText('italic')}>
              <Italic size={15} />
            </ToolbarButton>
            <ToolbarButton active={state.underline} label="底線" onClick={() => formatText('underline')}>
              <Underline size={15} />
            </ToolbarButton>
            <ToolbarButton active={state.strikethrough} label="刪除線" onClick={() => formatText('strikethrough')}>
              <StrikethroughFormatIcon />
            </ToolbarButton>
            <ToolbarButton active={state.bullet} label="項目清單" onClick={() => setList('bullet')}>
              <List size={15} />
            </ToolbarButton>
            <ToolbarButton active={state.number} label="編號清單" onClick={() => setList('number')}>
              <ListOrdered size={15} />
            </ToolbarButton>
            <ToolbarButton active={state.link} label="連結" onClick={requestLink}>
              <Link size={15} />
            </ToolbarButton>
            <ToolbarButton label="清除格式" onClick={clearFormatting}>
              <RemoveFormatting size={15} />
            </ToolbarButton>
          </div>
          {linkError ? (
            <p className="px-1 pt-1 text-xs text-red-600" role="alert">{linkError}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

const NoteChangePlugin: React.FC<{
  onUpdate: (updates: Partial<TaskDetailNote>) => void;
  userMutationPendingRef: React.MutableRefObject<boolean>;
}> = ({ onUpdate, userMutationPendingRef }) => {
  const [editor] = useLexicalComposerContext();
  const initializedRef = React.useRef(false);

  React.useEffect(() => {
    initializedRef.current = true;
  }, []);

  React.useEffect(() => {
    const markUserMutation = (event: Event) => {
      // Lexical handles deletion on keydown and prevents the native input
      // events. Mark it before Lexical runs so the resulting state is saved.
      if (event instanceof KeyboardEvent && (
        !['Backspace', 'Delete'].includes(event.key) || event.isComposing || event.keyCode === 229
      )) return;
      const root = editor.getRootElement();
      if (root && event.target instanceof Node && root.contains(event.target)) {
        userMutationPendingRef.current = true;
      }
    };
    const eventTypes = ['keydown', 'beforeinput', 'input', 'paste', 'cut', 'drop', 'compositionend'] as const;
    eventTypes.forEach(type => document.addEventListener(type, markUserMutation, true));
    return () => eventTypes.forEach(type => document.removeEventListener(type, markUserMutation, true));
  }, [editor, userMutationPendingRef]);

  const handleChange = React.useCallback((editorState: EditorState) => {
    // Lexical may emit an initialization update. It is not a user edit and
    // must not lazy-upgrade a legacy note or create an Undo entry.
    if (!initializedRef.current || !userMutationPendingRef.current) return;
    userMutationPendingRef.current = false;
    const richContent = createTaskNoteRichContent(editorState.toJSON());
    onUpdate({
      richContent,
      content: taskNoteRichContentToPlainText(richContent),
    });
  }, [onUpdate, userMutationPendingRef]);

  return (
    <OnChangePlugin
      ignoreHistoryMergeTagChange
      ignoreSelectionChange
      onChange={handleChange}
    />
  );
};

const CellEditorInteractionPlugin: React.FC<{
  onCommit: (intent: 'enter' | 'save') => void;
  onCancel: () => void;
}> = ({ onCommit, onCancel }) => {
  const [editor] = useLexicalComposerContext();

  React.useEffect(() => editor.registerCommand(
    KEY_DOWN_COMMAND,
    event => {
      if (event.isComposing || event.keyCode === 229) return false;
      const target = event.target as HTMLElement | null;
      if (!target || !editor.getRootElement()?.contains(target)) return false;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return true;
      }
      if (event.key.toLowerCase() === 's' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        onCommit('save');
        return true;
      }
      if (event.key === 'Enter' && (event.altKey || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        editor.dispatchCommand(INSERT_LINE_BREAK_COMMAND, true);
        return true;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        onCommit('enter');
        return true;
      }
      return false;
    },
    COMMAND_PRIORITY_HIGH,
  ), [editor, onCancel, onCommit]);

  return null;
};

const TaskDetailNoteEditor: React.FC<TaskDetailNoteEditorProps> = ({
  ...props
}) => {
  const isCellVariant = props.variant === 'cell';
  const canEdit = props.canEdit;
  const accountId = props.variant === 'cell' ? null : props.accountId;
  const taskId = props.taskId;
  const note = props.note;
  const titleEditable = props.variant === 'cell' ? false : props.titleEditable ?? true;
  const onAdd = props.variant === 'cell' ? () => undefined : props.onAdd;
  const onDelete = props.variant === 'cell' ? () => undefined : props.onDelete;
  const onSave = props.variant === 'cell' ? () => props.onCommit('save') : props.onSave;
  const cellCommit = props.variant === 'cell' ? props.onCommit : null;
  const cellCancel = props.variant === 'cell' ? props.onCancel : null;
  const onUpdate = React.useCallback((updates: Partial<TaskDetailNote>) => {
    if (props.variant === 'cell') {
      props.onUpdate({
        content: updates.content ?? note.content,
        richContent: updates.richContent,
      });
      return;
    }
    props.onUpdate(updates);
  }, [note.content, props]);
  const contentEditableRef = React.useRef<HTMLDivElement | null>(null);
  const userMutationPendingRef = React.useRef(false);
  const markUserMutation = React.useCallback(() => {
    userMutationPendingRef.current = true;
  }, []);
  const resizeFrameRef = React.useRef<number | null>(null);
  const heightPreferenceScopeKey = React.useMemo(
    () => getTaskNoteEditorHeightScopeKey(accountId, taskId, note.id),
    [accountId, note.id, taskId],
  );
  const preferredHeightRef = React.useRef<number | null>(readTaskNoteEditorHeight(heightPreferenceScopeKey));
  const intrinsicHeightRef = React.useRef(TASK_NOTE_EDITOR_MIN_HEIGHT);
  const resizeStartRef = React.useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);
  const pendingHeightRef = React.useRef<number | null>(null);
  const [editorHeight, setEditorHeight] = React.useState(TASK_NOTE_EDITOR_MIN_HEIGHT);
  const notePlaceholder = '';
  const noteLabel = note.id === 'note_default' ? '目的/目標' : (note.title || '備註');

  const autoSizeContent = React.useCallback(() => {
    if (isCellVariant) return;
    if (resizeFrameRef.current !== null) window.cancelAnimationFrame(resizeFrameRef.current);
    resizeFrameRef.current = window.requestAnimationFrame(() => {
      resizeFrameRef.current = null;
      const element = contentEditableRef.current;
      if (!element) return;
      element.style.height = 'auto';
      const intrinsicHeight = Math.max(TASK_NOTE_EDITOR_MIN_HEIGHT, Math.ceil(element.getBoundingClientRect().height));
      intrinsicHeightRef.current = intrinsicHeight;
      const nextHeight = preferredHeightRef.current === null
        ? intrinsicHeight
        : clampTaskNoteEditorHeight(preferredHeightRef.current);
      element.style.height = `${nextHeight}px`;
      setEditorHeight(nextHeight);
    });
  }, [isCellVariant]);

  React.useLayoutEffect(() => {
    if (isCellVariant) return;
    preferredHeightRef.current = readTaskNoteEditorHeight(heightPreferenceScopeKey);
    autoSizeContent();
  }, [autoSizeContent, heightPreferenceScopeKey, isCellVariant]);

  React.useLayoutEffect(() => {
    if (isCellVariant) return;
    autoSizeContent();
  }, [autoSizeContent, isCellVariant, note.content, note.richContent]);

  React.useEffect(() => () => {
    if (resizeFrameRef.current !== null) window.cancelAnimationFrame(resizeFrameRef.current);
  }, []);

  const applyPreferredHeight = React.useCallback((height: number, persist = false) => {
    if (isCellVariant) return;
    const nextHeight = clampTaskNoteEditorHeight(height);
    preferredHeightRef.current = nextHeight;
    pendingHeightRef.current = persist ? null : nextHeight;
    const element = contentEditableRef.current;
    if (element) element.style.height = `${nextHeight}px`;
    setEditorHeight(nextHeight);
    if (persist) writeTaskNoteEditorHeight(heightPreferenceScopeKey, nextHeight);
  }, [heightPreferenceScopeKey, isCellVariant]);

  const finishPointerResize = React.useCallback(() => {
    if (isCellVariant) return;
    if (!resizeStartRef.current) return;
    resizeStartRef.current = null;
    if (pendingHeightRef.current !== null) {
      writeTaskNoteEditorHeight(heightPreferenceScopeKey, pendingHeightRef.current);
      pendingHeightRef.current = null;
    }
  }, [heightPreferenceScopeKey, isCellVariant]);

  const handleResizePointerDown = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!canEdit || event.button !== 0) return;
    const element = contentEditableRef.current;
    if (!element) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeStartRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: element.getBoundingClientRect().height,
    };
  }, [canEdit]);

  const handleResizePointerMove = React.useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const start = resizeStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    event.preventDefault();
    applyPreferredHeight(start.startHeight + event.clientY - start.startY);
  }, [applyPreferredHeight]);

  const handleResizeKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    let delta = 0;
    if (event.key === 'ArrowUp') delta = -TASK_NOTE_EDITOR_KEYBOARD_RESIZE_STEP;
    if (event.key === 'ArrowDown') delta = TASK_NOTE_EDITOR_KEYBOARD_RESIZE_STEP;
    if (event.key === 'PageUp') delta = -TASK_NOTE_EDITOR_KEYBOARD_RESIZE_STEP * 4;
    if (event.key === 'PageDown') delta = TASK_NOTE_EDITOR_KEYBOARD_RESIZE_STEP * 4;
    if (event.key === 'Home') {
      event.preventDefault();
      applyPreferredHeight(intrinsicHeightRef.current, true);
      return;
    }
    if (!delta) return;
    event.preventDefault();
    applyPreferredHeight(editorHeight + delta, true);
  }, [applyPreferredHeight, editorHeight]);

  const [initialConfig] = React.useState(() => ({
    namespace: 'ProJEDTaskDetailNote-' + note.id,
    editable: canEdit,
    nodes: [HeadingNode, ListNode, ListItemNode, LinkNode],
    editorState: getTaskNoteEditorStateJson(note) || initializeLegacyContent(note.content),
    onError(error: Error) {
      throw error;
    },
    theme: isCellVariant ? cellEditorTheme : editorTheme,
  }));

  React.useLayoutEffect(() => {
    if (!isCellVariant) return undefined;
    contentEditableRef.current?.focus({ preventScroll: true });
    return undefined;
  }, [isCellVariant]);

  const handleCellBlur = React.useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    if (!isCellVariant) return;
    const relatedTarget = event.relatedTarget;
    const shell = event.currentTarget.closest('[data-goal-cell-editor="true"]');
    if (relatedTarget instanceof Node && shell?.contains(relatedTarget)) return;
    cellCommit?.('blur');
  }, [cellCommit, isCellVariant]);

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div
        className={isCellVariant ? 'contents' : 'relative min-w-0'}
        data-task-detail-note-card={isCellVariant ? undefined : 'true'}
        data-goal-cell-editor={isCellVariant ? 'true' : undefined}
        data-inline-editor={isCellVariant ? 'true' : undefined}
        data-task-note-editor-loaded="true"
      >
        {!isCellVariant ? <TaskDetailSectionHeader
          data-task-detail-note-header="true"
          titleAccessory={props.isDescription ? <TaskPurposeGuidance /> : undefined}
          titleContent={titleEditable ? (
            <input
              type="text"
              value={note.title}
              onChange={event => onUpdate({ title: event.target.value })}
              disabled={!canEdit}
              className="h-full w-full min-w-0 border-0 bg-transparent px-0 text-sm font-semibold text-inherit outline-none transition hover:bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:text-slate-400"
              placeholder="備註"
              data-task-detail-note-title-input="true"
            />
          ) : (
            <span className="flex h-full w-full items-center" data-task-detail-note-title="true">
              {noteLabel}
            </span>
          )}
        >
          <TaskDetailSectionActions data-task-detail-note-actions="true">
            <TaskDetailSectionAction
              onClick={onAdd}
              disabled={!canEdit}
              className="rounded-l-[5px]"
              title="新增備註欄"
              aria-label="新增備註欄"
              data-task-detail-note-add="true"
            >
              <Plus size={14} aria-hidden="true" />
            </TaskDetailSectionAction>
            <NoteToolbarPlugin canEdit={canEdit} noteTitle={noteLabel} onSave={onSave} onBeforeMutation={markUserMutation} showToolbar={!isCellVariant} />
            <TaskDetailSectionAction
              tone="danger"
              onClick={onDelete}
              disabled={!canEdit}
              className="rounded-r-[5px]"
              title="刪除此備註欄"
              aria-label={'刪除備註欄：' + noteLabel}
              data-task-detail-note-delete="true"
            >
              <Trash2 size={14} aria-hidden="true" />
            </TaskDetailSectionAction>
          </TaskDetailSectionActions>
        </TaskDetailSectionHeader> : null}
        <div className={isCellVariant ? 'min-w-0' : 'relative min-w-0'} data-task-note-resize-frame={isCellVariant ? undefined : 'true'}>
          <RichTextPlugin
            contentEditable={(
              <ContentEditable
                ref={contentEditableRef}
                onBlur={isCellVariant ? handleCellBlur : undefined}
                className={[
                  isCellVariant
                    ? 'min-h-0 w-full max-w-full whitespace-pre-wrap break-words bg-transparent text-xs leading-5 text-slate-700 outline-none'
                    : `${TASK_NOTE_CONTENT_SURFACE_CLASS_NAME} border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)]`,
                  isCellVariant ? '' : 'resize-none',
                  'aria-disabled:cursor-default aria-disabled:border-slate-200/50 aria-disabled:text-slate-400',
                ].join(' ')}
                aria-label={'備註內容：' + noteLabel}
                aria-placeholder={notePlaceholder}
                placeholder={<span />}
                data-task-detail-note-content-input="true"
              />
            )}
            placeholder={notePlaceholder ? (
              <div
                className="pointer-events-none absolute left-2 top-1.5 text-sm leading-6 text-slate-300"
                data-task-detail-note-placeholder="true"
              >
                {notePlaceholder}
              </div>
            ) : null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          {!isCellVariant && canEdit ? (
            <div
              role="separator"
              tabIndex={0}
                aria-label={'調整備註高度：' + noteLabel}
              aria-orientation="horizontal"
              aria-valuemin={TASK_NOTE_EDITOR_MIN_HEIGHT}
              aria-valuemax={Math.max(TASK_NOTE_EDITOR_MAX_HEIGHT, editorHeight)}
              aria-valuenow={editorHeight}
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={finishPointerResize}
              onPointerCancel={finishPointerResize}
              onLostPointerCapture={finishPointerResize}
              onKeyDown={handleResizeKeyDown}
              className="group absolute inset-x-0 -bottom-1 z-10 h-2 cursor-row-resize touch-none rounded-b-md focus:outline-none"
              data-task-note-resize-handle="bottom-edge"
              data-task-note-resize-axis="vertical"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-[3px] h-[2px] rounded-full bg-transparent transition-colors group-hover:bg-blue-300 group-focus-visible:bg-blue-400 group-active:bg-blue-500"
              />
            </div>
          ) : null}
        </div>
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin validateUrl={url => Boolean(sanitizeTaskNoteUrl(url))} />
        <LinkSafetyPlugin />
        <EditorEditablePlugin editable={canEdit} />
        <NoteChangePlugin onUpdate={onUpdate} userMutationPendingRef={userMutationPendingRef} />
        {isCellVariant && cellCommit && cellCancel ? <CellEditorInteractionPlugin onCommit={cellCommit} onCancel={cellCancel} /> : null}
      </div>
    </LexicalComposer>
  );
};

export default TaskDetailNoteEditor;
