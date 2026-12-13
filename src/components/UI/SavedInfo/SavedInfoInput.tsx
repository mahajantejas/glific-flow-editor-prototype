// A text input that shows saved info as chips. The value going in and out is the plain Glific expression string,
// so anything that reads or writes the flow is unaffected.
//   - type @ (or press the button) to open the picker
//   - click a chip to change its settings
//   - the code button switches to the raw text, for people who want to type functions or paste expressions
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { t } from 'i18next';
import {
  $createLineBreakNode, $createParagraphNode, $createTextNode, $getNodeByKey, $getRoot, $getSelection, $isElementNode, $isLineBreakNode, $isNodeSelection, $isRangeSelection, $isTextNode,
  COMMAND_PRIORITY_HIGH, KEY_ENTER_COMMAND, PASTE_COMMAND, type LexicalEditor, type LexicalNode, type NodeKey,
} from 'lexical';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { PlainTextPlugin } from '@lexical/react/LexicalPlainTextPlugin';
import { ADD_SAVED_INFO_LABEL } from '../../../common/constants';
import { makeReference, parseSavedInfo, resolveReference, type SavedInfoCatalogue, type SavedInfoReference } from '../../../common/SavedInfo';
import { Icon } from '../UI';
import { $createSavedInfoNode, $isSavedInfoNode, SavedInfoInputContext, SavedInfoNode } from './SavedInfoNode';
import { SavedInfoOptions } from './SavedInfoOptions';
import { SavedInfoPicker } from './SavedInfoPicker';
import { Tray } from './Tray';
import { useSavedInfo } from './useSavedInfo';

export interface SavedInfoInputProps {
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  /** Shows a character count against this limit. */
  max?: number;
  ariaLabel?: string;
  /** Hide the built-in "Add saved info" button when a toolbar above the input already has one. */
  hideButton?: boolean;
  /** Start in the raw text view, for inputs that hold code such as a JSON body. */
  code?: boolean;
  /** For narrow inputs such as a table cell: the buttons only appear while the input is hovered or in use. */
  compact?: boolean;
}
export interface SavedInfoInputHandle {
  focus: () => void;
  insertText: (text: string) => void;
  /** Put a formatting mark on both sides of the selection, e.g. `*` for bold. */
  wrapSelection: (mark: string) => void;
  openPicker: (anchor?: HTMLElement) => void;
}

/* ---------- text <-> editor ---------- */
const $nodesFromText = (text: string): LexicalNode[] =>
  parseSavedInfo(text).flatMap((segment): LexicalNode[] =>
    typeof segment !== 'string' ? [$createSavedInfoNode(segment)] : segment.split('\n').flatMap((line, i) => [...(i ? [$createLineBreakNode()] : []), ...(line ? [$createTextNode(line)] : [])]));

function $setText(text: string) {
  const paragraph = $createParagraphNode().append(...$nodesFromText(text));
  $getRoot().clear().append(paragraph);
}
const $readText = (): string =>
  $getRoot().getChildren().map((block) => ($isElementNode(block) ? block.getChildren().map((n) => ($isLineBreakNode(n) ? '\n' : n.getTextContent())).join('') : block.getTextContent())).join('\n');

/** Where the caret was when the picker opened, so the chip lands there even though focus moved to the search box. */
type Caret = { key: NodeKey; offset: number; typedAt: boolean };
type Open =
  | { kind: 'picker'; anchor: DOMRect; caret: Caret | null; replace?: NodeKey }
  | { kind: 'chip'; anchor: DOMRect; key: NodeKey };

const caretRect = (editor: LexicalEditor): DOMRect => {
  const selection = window.getSelection();
  const rect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
  return rect && (rect.width || rect.height) ? rect : editor.getRootElement()!.getBoundingClientRect();
};
const $caret = (typedAt: boolean): Caret | null => {
  const selection = $getSelection();
  return $isRangeSelection(selection) ? { key: selection.focus.key, offset: selection.focus.offset, typedAt } : null;
};

/* ---------- the pieces that live inside the editor ---------- */
interface BridgeProps extends Pick<SavedInfoInputProps, 'value' | 'onChange' | 'multiline'> {
  catalogue: SavedInfoCatalogue;
  handle: React.ForwardedRef<SavedInfoInputHandle>;
  open: Open | null;
  setOpen: (open: Open | null) => void;
}

const Bridge = ({ value, onChange, multiline, catalogue, handle, open, setOpen }: BridgeProps) => {
  const [editor] = useLexicalComposerContext();
  const last = useRef(value);

  // value in: only when it changed outside this input (the assistant wrote a draft, a template was picked…)
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    editor.update(() => $setText(value));
  }, [editor, value]);

  // value out, and the @ that opens the picker
  useEffect(() => editor.registerUpdateListener(({ editorState, prevEditorState, dirtyLeaves }) => {
    const text = editorState.read($readText);
    if (text === last.current) return;
    last.current = text;
    onChange(text);
    editorState.read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || !selection.isCollapsed() || !dirtyLeaves.has(selection.focus.key)) return;
      const node = selection.focus.getNode();
      if (!$isTextNode(node)) return;
      const now = node.getTextContent();
      const at = selection.focus.offset;
      const before = prevEditorState.read(() => $getNodeByKey(node.getKey())?.getTextContent());
      const justTyped = now.length > (before?.length ?? 0);
      if (justTyped && now[at - 1] === '@' && !/\w/.test(now[at - 2] ?? '')) {
        const caret: Caret = { key: node.getKey(), offset: at, typedAt: true };
        requestAnimationFrame(() => setOpen({ kind: 'picker', anchor: caretRect(editor), caret }));
      }
    });
  }), [editor, onChange, setOpen]);

  useEffect(() => editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
    const selection = $getSelection();
    const chip = $isNodeSelection(selection) ? selection.getNodes().find($isSavedInfoNode) : undefined;
    if (chip) { // Enter on a selected chip opens its settings
      event?.preventDefault();
      const el = editor.getElementByKey(chip.getKey());
      if (el) setOpen({ kind: 'chip', anchor: el.getBoundingClientRect(), key: chip.getKey() });
      return true;
    }
    if (multiline) return false;
    event?.preventDefault();
    return true;
  }, COMMAND_PRIORITY_HIGH), [editor, multiline, setOpen]);

  // pasted text is read for references, so an expression copied from anywhere arrives as a chip
  useEffect(() => editor.registerCommand(PASTE_COMMAND, (event) => {
    const text = 'clipboardData' in event ? event.clipboardData?.getData('text/plain') : null;
    const selection = $getSelection();
    if (text == null || !$isRangeSelection(selection)) return false;
    event.preventDefault();
    selection.insertNodes($nodesFromText(multiline ? text.replace(/\r\n?/g, '\n') : text.replace(/\s*[\r\n]+\s*/g, ' ')));
    return true;
  }, COMMAND_PRIORITY_HIGH), [editor, multiline]);

  const insertAtCaret = useCallback((nodes: () => LexicalNode[], caret?: Caret | null) => {
    editor.update(() => {
      const target = caret ? $getNodeByKey(caret.key) : null;
      const selection = $isTextNode(target) || $isElementNode(target) ? target.select(caret!.offset - (caret!.typedAt ? 1 : 0), caret!.offset) : $getSelection();
      ($isRangeSelection(selection) ? selection : $getRoot().selectEnd()).insertNodes(nodes());
    });
    editor.focus();
  }, [editor]);

  useImperativeHandle(handle, () => ({
    focus: () => editor.focus(),
    insertText: (text) => insertAtCaret(() => $nodesFromText(text)),
    wrapSelection: (mark) => editor.update(() => {
      const selection = $getSelection();
      const range = $isRangeSelection(selection) ? selection : $getRoot().selectEnd();
      range.insertNodes($nodesFromText(`${mark}${range.getTextContent() || t('text')}${mark}`));
    }),
    openPicker: (anchor) => setOpen({ kind: 'picker', anchor: anchor?.getBoundingClientRect() ?? caretRect(editor), caret: editor.getEditorState().read(() => $caret(false)) }),
  }), [editor, insertAtCaret, setOpen]);

  const close = useCallback(() => {
    const caret = open?.kind === 'picker' ? open.caret : null;
    setOpen(null);
    editor.update(() => { const node = caret ? $getNodeByKey(caret.key) : null; if ($isTextNode(node) || $isElementNode(node)) node.select(caret!.offset, caret!.offset); });
    editor.focus();
  }, [editor, open, setOpen]);

  if (!open) return null;

  if (open.kind === 'picker') {
    const insert = (reference: SavedInfoReference) => {
      const { caret, replace } = open;
      setOpen(null);
      if (replace) { editor.update(() => { const node = $getNodeByKey(replace); if ($isSavedInfoNode(node)) node.replace($createSavedInfoNode(reference)).selectNext(); }); editor.focus(); }
      else insertAtCaret(() => [$createSavedInfoNode(reference), $createTextNode(' ')], caret);
    };
    return <Tray anchor={open.anchor} label={ADD_SAVED_INFO_LABEL} onClose={close}><SavedInfoPicker catalogue={catalogue} onInsert={insert} onClose={close} /></Tray>;
  }

  return <ChipSettings editor={editor} nodeKey={open.key} anchor={open.anchor} catalogue={catalogue} onClose={() => setOpen(null)} onReplace={() => setOpen({ kind: 'picker', anchor: open.anchor, caret: null, replace: open.key })} />;
};

/** The panel behind a chip: the same settings as before inserting, plus where it comes from and how it is stored. */
const ChipSettings = ({ editor, nodeKey, anchor, catalogue, onClose, onReplace }: { editor: LexicalEditor; nodeKey: NodeKey; anchor: DOMRect; catalogue: SavedInfoCatalogue; onClose: () => void; onReplace: () => void }) => {
  const [reference, setReference] = useState<SavedInfoReference | null>(() => editor.getEditorState().read(() => { const node = $getNodeByKey(nodeKey); return $isSavedInfoNode(node) ? node.getReference() : null; }));
  if (!reference) return null;
  const found = resolveReference(reference, catalogue);
  const change = (patch: Partial<Pick<SavedInfoReference, 'mode' | 'fallback'>>) => {
    const next = makeReference(reference.path, patch.mode ?? reference.mode, patch.fallback ?? reference.fallback);
    setReference(next);
    editor.update(() => { const node = $getNodeByKey(nodeKey); if ($isSavedInfoNode(node)) node.setReference(next); });
  };
  // Enter and Esc close the panel when the key is released: by then the key press is over and cannot land in the text
  const isCloseKey = (key: string) => key === 'Enter' || key === 'Escape';
  const done = () => { onClose(); editor.focus(); };
  const remove = () => { editor.update(() => $getNodeByKey(nodeKey)?.remove()); done(); };
  const lifetime = found.item?.lifetime === 'contact' ? t('Saved on the contact’s profile') : found.item?.lifetime === 'conversation' ? t('Kept for this conversation only') : found.item ? t('Filled in by Glific') : '';
  return (
    <Tray anchor={anchor} label={t('Settings for {{label}}', { label: found.label })} onClose={onClose} width={320}>
      <div className="flex flex-col gap-3 overflow-auto p-3" data-testid="saved-info-chip-settings" onKeyDown={(e) => { if (isCloseKey(e.key)) { e.preventDefault(); e.stopPropagation(); } }} onKeyUp={(e) => { if (isCloseKey(e.key)) done(); }}>
        <div className="text-[14px] font-semibold">{found.label}</div>
        {found.status === 'broken' ? (
          <div className="flex items-start gap-1.5 rounded-lg bg-red/10 px-2 py-1.5 text-[12px] text-red"><Icon name="TriangleAlert" size={13} className="mt-0.5 shrink-0" /><span>{found.reason} <button type="button" className="font-semibold underline" onClick={onReplace} data-testid="saved-info-replace">{t('Choose something else')}</button></span></div>
        ) : (
          <>
            {found.status !== 'ok' && <div className="flex items-start gap-1.5 rounded-lg bg-amber/10 px-2 py-1.5 text-[12px]"><Icon name="CircleAlert" size={13} className="mt-0.5 shrink-0 text-amber" />{t('{{reason}}, so it can be empty here. Add a fallback below.', { reason: found.reason })}</div>}
            <SavedInfoOptions item={found.item} mode={reference.mode} fallback={reference.fallback} onMode={(mode) => change({ mode })} onFallback={(fallback) => change({ fallback })} />
            {found.item && <div className="text-[12px]"><div className="font-semibold">{t('Where it comes from')}</div><div className="text-mute">{found.item.source}. {lifetime}.</div></div>}
          </>
        )}
        <div className="text-[12px]"><div className="font-semibold">{t('Stored as (advanced)')}</div><code className="mt-0.5 block rounded bg-page px-1.5 py-1 font-mono text-[11.5px] break-all text-mute" data-testid="saved-info-stored-as">{reference.raw}</code></div>
        <div className="flex items-center justify-between">
          <button type="button" className="flex items-center gap-1 text-[12.5px] font-medium text-red hover:underline" onClick={remove} data-testid="saved-info-remove"><Icon name="Trash2" size={12} />{t('Remove')}</button>
          <button type="button" className="rounded-lg bg-brand px-3 py-1 text-[12.5px] font-semibold text-white" onClick={done}>{t('Done')}</button>
        </div>
      </div>
    </Tray>
  );
};

/* ---------- the input ---------- */
export const SavedInfoInput = forwardRef<SavedInfoInputHandle, SavedInfoInputProps>(({ value, onChange, multiline, rows, placeholder, max, ariaLabel, hideButton, code, compact }, handle) => {
  const catalogue = useSavedInfo();
  const [advanced, setAdvanced] = useState(!!code);
  const [open, setOpen] = useState<Open | null>(null);
  const raw = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const text = value ?? '';
  const ui = useMemo(() => ({ catalogue, openChip: (key: NodeKey, el: HTMLElement) => setOpen({ kind: 'chip', anchor: el.getBoundingClientRect(), key }) }), [catalogue]);
  // made each time the chip view opens: later changes to `value` reach the editor through the bridge
  const initialConfig = useMemo(() => ({ namespace: 'saved-info', nodes: [SavedInfoNode], editorState: () => $setText(text), onError: (error: Error) => { throw error; } }), [advanced]); // eslint-disable-line react-hooks/exhaustive-deps

  // the same handle works on the raw text view, so a toolbar above the input does not need to know which view is showing
  const rawHandle = useMemo<SavedInfoInputHandle>(() => {
    const splice = (make: (selected: string) => string) => {
      const el = raw.current;
      const [a, b] = el ? [el.selectionStart ?? text.length, el.selectionEnd ?? text.length] : [text.length, text.length];
      onChange(text.slice(0, a) + make(text.slice(a, b)) + text.slice(b));
      el?.focus();
    };
    return { focus: () => raw.current?.focus(), insertText: (s) => splice(() => s), wrapSelection: (mark) => splice((selected) => `${mark}${selected || t('text')}${mark}`), openPicker: () => setAdvanced(false) };
  }, [onChange, text]);
  useImperativeHandle(advanced ? handle : null, () => rawHandle, [advanced, rawHandle]);

  const tools = (
    <div className={`absolute top-1 right-1 flex items-center gap-0.5 rounded-md bg-white/90 ${compact && !advanced ? 'opacity-0 group-focus-within/si:opacity-100 group-hover/si:opacity-100' : ''}`}>
      {!advanced && !hideButton && <button type="button" className="ib !h-6 !w-6" aria-label={ADD_SAVED_INFO_LABEL} data-tip={ADD_SAVED_INFO_LABEL} onMouseDown={(e) => e.preventDefault()} onClick={(e) => setOpen({ kind: 'picker', anchor: e.currentTarget.getBoundingClientRect(), caret: null })} data-testid="saved-info-button"><Icon name="AtSign" size={13} /></button>}
      <button type="button" className={`ib !h-6 !w-6 ${advanced ? '!bg-hover !text-brand' : 'opacity-0 group-focus-within/si:opacity-100 group-hover/si:opacity-100'}`} aria-pressed={advanced} aria-label={t('Show as text (advanced)')} data-tip={advanced ? t('Back to chips') : t('Show as text (advanced)')} onClick={() => setAdvanced(!advanced)} data-testid="saved-info-advanced"><Icon name="Code" size={13} /></button>
    </div>
  );
  const counter = multiline && max ? <div className={`absolute right-2 bottom-2 rounded bg-white/90 px-1 text-[11px] ${text.length > max ? 'font-semibold text-red' : 'text-mute'}`}>{text.length} / {max}</div> : null;
  const minHeight = multiline ? `calc(${rows || 3} * 1.45em + 14px)` : undefined;

  if (advanced) {
    const props = { ref: raw, className: 'fld !pr-14 font-mono !text-[12.5px]', value: text, placeholder, spellCheck: false, 'aria-label': ariaLabel, onChange: (e: { target: { value: string } }) => onChange(e.target.value), 'data-testid': 'saved-info-raw' };
    return <div className="group/si relative">{multiline ? <textarea rows={rows || 3} {...props} /> : <input {...props} />}{tools}{counter}</div>;
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <SavedInfoInputContext.Provider value={ui}>
        <div className="group/si relative" data-testid="saved-info-input">
          <PlainTextPlugin
            contentEditable={<ContentEditable className={`fld saved-info-input break-words whitespace-pre-wrap ${compact ? 'group-focus-within/si:!pr-14 group-hover/si:!pr-14' : '!pr-14'}`} style={{ minHeight }} aria-label={ariaLabel} aria-multiline={!!multiline} aria-placeholder={placeholder ?? ''} placeholder={<div className={`pointer-events-none absolute top-[7px] left-[11px] truncate text-[13px] text-mute/70 ${compact ? 'right-2' : 'right-14'}`}>{placeholder}</div>} />}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <HistoryPlugin />
          <Bridge value={text} onChange={onChange} multiline={multiline} catalogue={catalogue} handle={advanced ? null : handle} open={open} setOpen={setOpen} />
          {tools}
          {counter}
        </div>
      </SavedInfoInputContext.Provider>
    </LexicalComposer>
  );
});
SavedInfoInput.displayName = 'SavedInfoInput';

