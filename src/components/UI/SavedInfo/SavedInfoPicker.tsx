// The "Add saved info" tray. Step 1 is a searchable list of everything the step can use; step 2 sets how to use the chosen item.
// Fast path: type @, pick with the arrow keys, Enter, Enter.
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { t } from 'i18next';
import { makeReference, type SavedInfoCatalogue, type SavedInfoGroup, type SavedInfoItem, type SavedInfoReference, type ValueMode } from '../../../common/SavedInfo';
import { Icon } from '../UI';
import { KIND_ICON } from './SavedInfoChip';
import { SavedInfoOptions } from './SavedInfoOptions';
import { useWebhookSampleActions } from './useSavedInfo';

export interface SavedInfoPickerProps {
  catalogue: SavedInfoCatalogue;
  onInsert: (reference: SavedInfoReference) => void;
  onClose: () => void;
}

const matches = (item: SavedInfoItem, group: SavedInfoGroup, q: string) => !q || `${item.label} ${group.label}`.toLowerCase().includes(q);

/** A webhook nobody has run yet: never a dead end, always a way to say what it returns. */
const NeedsSample = ({ group }: { group: SavedInfoGroup }) => {
  const { runTest, addFields } = useWebhookSampleActions();
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [fields, setFields] = useState('');
  const add = () => { const list = fields.split(/[,\n]+/).map((f) => f.trim().replace(/\s+/g, '_').toLowerCase()).filter(Boolean); if (list.length) addFields(group, list); };
  return (
    <div className="px-3 pb-2 text-[12px] text-mute" data-testid="saved-info-needs-sample">
      {t('This step has not run yet, so its results are not known.')}
      {typing ? (
        <div className="mt-1.5 flex gap-1.5">
          <input autoFocus className="fld" value={fields} placeholder={t('e.g. school_name, mentor.name')} aria-label={t('Fields the webhook returns, separated by commas')} onChange={(e) => setFields(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); add(); } }} />
          <button type="button" className="ai-btn shrink-0" onClick={add}>{t('Add')}</button>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button type="button" className="ai-btn" disabled={busy} onClick={async () => { setBusy(true); await runTest(group); setBusy(false); }} data-testid="saved-info-run-test"><Icon name="Play" size={11} />{busy ? t('Running…') : t('Run a test')}</button>
          <button type="button" className="ai-btn" onClick={() => setTyping(true)} data-testid="saved-info-add-fields"><Icon name="Plus" size={11} />{t('Add expected fields by hand')}</button>
        </div>
      )}
    </div>
  );
};

export const SavedInfoPicker = ({ catalogue, onInsert, onClose }: SavedInfoPickerProps) => {
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<SavedInfoItem | null>(null);
  const [mode, setMode] = useState<ValueMode>('typed');
  const [fallback, setFallback] = useState('');
  const list = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const groups = useMemo(() => catalogue.groups
    .map((g) => ({ group: g, items: g.items.filter((i) => matches(i, g, q) || g.items.some((c) => c.path.startsWith(`${i.path}.`) && matches(c, g, q))) }))
    .filter((g) => g.items.length || (g.group.needsSample && (!q || g.group.label.toLowerCase().includes(q)))), [catalogue, q]);
  const usable = useMemo(() => groups.flatMap((g) => g.items).filter((i) => i.selectable && i.availability.state !== 'unavailable'), [groups]);
  const current = usable[Math.min(active, usable.length - 1)];

  const choose = (item: SavedInfoItem) => { setChosen(item); setMode(item.modes[0]); setFallback(''); };
  const insert = () => chosen && onInsert(makeReference(chosen.path, mode, fallback.trim()));
  const move = (by: number) => {
    if (!usable.length) return;
    const next = (Math.min(active, usable.length - 1) + by + usable.length) % usable.length;
    setActive(next);
    list.current?.querySelector(`[data-path="${CSS.escape(usable[next].path)}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const onListKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (current) choose(current); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  const onOptionsKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); insert(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setChosen(null); }
  };

  if (chosen) {
    const group = catalogue.groups.find((g) => g.id === chosen.groupId);
    return (
      <div className="flex flex-col gap-3 p-3" onKeyDown={onOptionsKey} data-testid="saved-info-options">
        <button type="button" className="flex w-fit items-center gap-1 text-[12px] font-medium text-mute hover:text-ink" onClick={() => setChosen(null)}><Icon name="ArrowLeft" size={12} />{t('All data')}</button>
        <div>
          <div className="flex items-center gap-1.5 text-[14px] font-semibold"><Icon name={KIND_ICON[chosen.kind]} size={15} className="text-brand" />{chosen.label}</div>
          <div className="mt-0.5 text-[12px] text-mute">{group?.label} · {chosen.source}</div>
          {chosen.sample && <div className="mt-0.5 text-[12px] text-mute">{t('e.g. {{sample}}', { sample: chosen.sample })}</div>}
        </div>
        {chosen.availability.state === 'maybeEmpty' && <div className="flex items-start gap-1.5 rounded-lg bg-amber/10 px-2 py-1.5 text-[12px]"><Icon name="CircleAlert" size={13} className="mt-0.5 shrink-0 text-amber" />{t('{{reason}}, so it can be empty. A fallback is a good idea.', { reason: chosen.availability.reason })}</div>}
        <SavedInfoOptions item={chosen} mode={mode} fallback={fallback} onMode={setMode} onFallback={setFallback} />
        <button type="button" autoFocus className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold text-white hover:brightness-95" onClick={insert} data-testid="saved-info-insert">{t('Insert')}</button>
      </div>
    );
  }

  return (
    <>
      <div className="border-b border-line p-2">
        <input autoFocus className="fld" role="combobox" aria-expanded aria-controls={`${id}-list`} aria-activedescendant={current ? `${id}-${current.path}` : undefined} aria-label={t('Search saved info')} placeholder={t('Search contact details, answers…')} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onListKey} data-testid="saved-info-search" />
      </div>
      <div ref={list} id={`${id}-list`} role="listbox" aria-label={t('Saved info')} className="min-h-0 flex-1 overflow-auto py-1">
        {groups.map(({ group, items }) => (
          <div key={group.id} role="group" aria-labelledby={`${id}-g-${group.id}`}>
            <div id={`${id}-g-${group.id}`} className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-[10.5px] font-semibold tracking-wide text-mute uppercase"><Icon name={KIND_ICON[group.kind]} size={11} />{group.label}</div>
            {group.needsSample && <NeedsSample group={group} />}
            {!group.needsSample && !items.length && <div className="px-3 pb-2 text-[12px] text-mute">{t('Nothing here yet.')}</div>}
            {items.map((item) => {
              const off = item.availability.state === 'unavailable';
              const on = item === current;
              if (!item.selectable) return <div key={item.path} role="presentation" className="px-3 py-1 text-[12.5px] font-medium text-mute" style={{ paddingLeft: 12 + item.depth * 16 }}>{item.shortLabel}</div>;
              return (
                <div key={item.path} id={`${id}-${item.path}`} data-path={item.path} role="option" aria-selected={on} aria-disabled={off} data-testid="saved-info-option"
                  className={`flex items-center gap-2 py-1.5 pr-2 text-[13px] ${off ? 'cursor-not-allowed text-mute/70' : 'cursor-pointer'} ${on ? 'bg-hover' : ''}`} style={{ paddingLeft: 12 + item.depth * 16 }}
                  onMouseEnter={() => !off && setActive(usable.indexOf(item))} onMouseDown={(e) => e.preventDefault()} onClick={() => !off && choose(item)}>
                  <span className="min-w-0 flex-1 truncate">{item.shortLabel}</span>
                  <span className="max-w-[50%] shrink-0 truncate text-[11.5px] text-mute">{off ? item.availability.reason : item.availability.state === 'maybeEmpty' ? t('May be empty') : item.sample ? t('e.g. {{sample}}', { sample: item.sample }) : ''}</span>
                  {!off && <Icon name="ChevronRight" size={13} className="shrink-0 text-mute" />}
                </div>
              );
            })}
          </div>
        ))}
        {!groups.length && <div className="px-3 py-4 text-center text-[12.5px] text-mute">{t('Nothing matches “{{query}}”.', { query })}</div>}
      </div>
      <div className="border-t border-line px-3 py-1.5 text-[11px] text-mute">{t('↑ ↓ to move, Enter to choose, Esc to close')}</div>
    </>
  );
};
