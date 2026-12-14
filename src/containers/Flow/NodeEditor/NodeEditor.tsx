// The step editor: a wide, focused dialog that renders any node's form from the registry,
// edits a draft, and only changes the flow when the user saves.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from 'i18next';
import { matchRule, resultNames, translatables } from '../../../common/FlowEngine';
import { askNode, editorBridge } from '../FlowAssistant/FlowAssistant';
import { nodeOf, uid, useStore, type Flow } from '../../../store/FlowStore';
import { ATTACHMENT_TYPES, DEFS, docsUrl, DURATIONS, isInteractive, isReq, LIMITS, listSections, mediaOnly, msgType, nodeColor, OPERATORS, replyMode, titleCase, type Field, type ListSection, type NodeDef, type Rule } from '../../../common/StepRegistry';
import { createAssistant, createInteractiveTemplate, createNamedAsset, saveTemplate } from '../../../api';
import type { Assets, Interactive, NamedAssetKind } from '../../../api/types';
import { CategoryChip, StatusChip, TemplateManager, TplPreview } from '../../HSM/TemplateManager/TemplateManager';
import { blankTemplate, varCount } from '../../../common/Templates';
import { Button, Check, Chip, Drop, Icon, NodePicker, Pop, Sel } from '../../../components/UI/UI';
import { PreviewAs, SavedInfoInput, SavedInfoScope, SavedInfoText, usePreviewResolver, type SavedInfoInputHandle } from '../../../components/UI/SavedInfo';
import { ADD_SAVED_INFO_LABEL } from '../../../common/constants';
import { checkNode, pathLabel, referencesIn } from '../../../common/SavedInfo';

export { resultNames, translatables };
type C = Record<string, any>;
type SetFn = (patch: C) => void;

export function optionsFor(f: Field, assets: Assets, flow: Flow): string[] {
  if (f.options) return f.options;
  if (f.source === 'contactProps') return ['Name', 'Channel', 'Language', ...assets.contactFields];
  if (f.source === 'results') return resultNames(flow);
  if (f.source === 'templates') return assets.templates.map((t) => t.name);
  if (f.source === 'interactives') return assets.interactives.map((t) => t.name);
  if (f.source === 'sheets') return assets.sheets.map((t) => t.name);
  return ((assets as any)[f.source || ''] as string[]) || [];
}

const copy = (t: string) => navigator.clipboard?.writeText(t).catch(() => {});

/* ---------- layout helpers ---------- */
function Row({ label, help, req, opt, start, tag, children }: { label?: string; help?: string; req?: boolean; opt?: boolean; start?: boolean; tag?: string; children?: ReactNode }) {
  return (
    <div className={`mb-4 rounded-xl ${start ? 'bg-hover p-3 ring-2 ring-brand' : ''}`} data-start={start || undefined}>
      {start && <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold tracking-wide text-brand uppercase"><Icon name="MousePointerClick" size={12} />{t('Start here')}</div>}
      {label && (
        <label className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold">
          {label}
          {tag ? <span className="rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{tag}</span> : req ? <span className="rounded bg-red/10 px-1.5 py-px text-[10px] font-semibold text-red">{t('Required')}</span> : opt ? <span className="rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{t('Optional')}</span> : null}
        </label>
      )}
      {children}
      {help && <div className="hlp">{help}</div>}
    </div>
  );
}
/** Optional extras, folded away until they are wanted. Opens by itself when something inside is already filled in. */
function Fold({ title, open: startOpen, children, testid }: { title: string; open?: boolean; children: ReactNode; testid?: string }) {
  const [open, setOpen] = useState(!!startOpen);
  return (
    <div className="mt-2.5" data-testid={testid}>
      <button className="flex items-center gap-1 text-[12.5px] font-medium text-mute hover:text-ink" onClick={() => setOpen(!open)} aria-expanded={open}><Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={13} />{title}</button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}
const Seg = ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
    {options.map(([id, label]) => <button key={id} className={`rounded-md px-2.5 py-1 text-[12.5px] ${value === id ? 'bg-hover font-semibold text-brand' : 'text-mute'}`} aria-pressed={value === id} data-testid={`seg-${id}`} onClick={() => onChange(id)}>{label}</button>)}
  </div>
);

/** Searchable picker over an existing list. With `onAdd`, typing a name that does not exist offers to add it. */
export function Combo({ value, onChange, options, placeholder, onAdd, what, norm, commitOnBlur }: { value: string; onChange: (v: string) => void; options: string[]; placeholder?: string; onAdd?: (v: string) => void; what?: string; norm?: (v: string) => string; commitOnBlur?: boolean }) {
  const [q, setQ] = useState<string | null>(null); // null: not typing, show the saved value
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const typed = (norm ? norm(q || '') : (q || '')).trim();
  const hits = options.filter((o) => !typed || o.toLowerCase().includes(typed.toLowerCase()));
  const exact = options.find((o) => o.toLowerCase() === typed.toLowerCase());
  const canAdd = !!onAdd && !!typed && !exact;
  const rows = hits.length + (canAdd ? 1 : 0);
  const done = () => { setQ(null); setOpen(false); setIdx(0); };
  const pick = (v: string) => { onChange(v); done(); };
  const add = () => { onAdd!(typed); onChange(typed); done(); };
  const go = (i: number) => (i < hits.length ? pick(hits[i]) : canAdd ? add() : undefined);
  const holder = useRef<HTMLDivElement>(null);
  return (
    <div className="relative min-w-0 flex-1" data-testid="combo" ref={holder}>
      <input
        className="fld !pr-7" value={q ?? value ?? ''} placeholder={placeholder || t('Type to search')} role="combobox" aria-expanded={open}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setIdx(0); }}
        onBlur={() => setTimeout(() => { if (q != null && exact) pick(exact); else if (q != null && canAdd && commitOnBlur) add(); else done(); }, 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setIdx((i) => (i + 1) % Math.max(rows, 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => (i - 1 + Math.max(rows, 1)) % Math.max(rows, 1)); }
          else if (e.key === 'Enter' && open && rows) { e.preventDefault(); go(exact && q != null ? hits.indexOf(exact) : idx); }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); done(); }
        }}
      />
      <Icon name="ChevronsUpDown" size={13} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-mute" />
      {open && (
        <Drop anchor={holder} open className="!max-h-56 py-1">
          {hits.map((o, i) => (
            <div key={o} className={`flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1 text-[13px] ${i === idx ? 'bg-hover' : ''}`} onMouseEnter={() => setIdx(i)} onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
              <span className="truncate">{o}</span>{o === value && <Icon name="Check" size={13} className="shrink-0 text-brand" />}
            </div>
          ))}
          {canAdd && (
            <div className={`flex cursor-pointer items-center gap-1.5 border-line px-2.5 py-1.5 text-[13px] font-medium text-brand ${hits.length ? 'border-t' : ''} ${idx === hits.length ? 'bg-hover' : ''}`} onMouseEnter={() => setIdx(hits.length)} onMouseDown={(e) => { e.preventDefault(); add(); }} data-testid="combo-add">
              <Icon name="Plus" size={13} />{what ? t('Add “{{typed}}” as a new {{what}}', { typed, what }) : t('Add “{{typed}}”', { typed })}
            </div>
          )}
          {!rows && <div className="px-2.5 py-1.5 text-[12.5px] text-mute">{options.length ? t('Nothing matches.') : t('Nothing here yet.')}</div>}
        </Drop>
      )}
    </div>
  );
}

function Multi({ value, onChange, options, placeholder, onAdd, what }: { value: string[]; onChange: (v: string[]) => void; options: string[]; placeholder?: string; onAdd?: (v: string) => void; what?: string }) {
  return (
    <div>
      {value.length > 0 && <div className="mb-1.5 flex flex-wrap gap-1">{value.map((v) => <Chip key={v} size="sm" variant="soft" color="accent">{v}<button className="ml-1 opacity-60 hover:opacity-100" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={t('Remove {{v}}', { v })}>×</button></Chip>)}</div>}
      <Combo value="" options={options.filter((o) => !value.includes(o))} placeholder={placeholder || t('Type to search')} onChange={(v) => { if (v && !value.includes(v)) onChange([...value, v]); }} onAdd={onAdd} what={what} />
    </div>
  );
}

/* ---------- rules ---------- */
function Rules({ rules, onChange, label, what }: { rules: Rule[]; onChange: (r: Rule[]) => void; label?: string; what: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  const [probe, setProbe] = useState('');
  const drag = useRef<number | null>(null);
  // An empty row is always ready at the bottom: typing in it creates the rule, so there is no "add" step to find.
  const ghost = useRef(uid());
  const shown: Rule[] = [...rules, { id: ghost.current, op: 'has_any_word', value: '', category: '' }];
  const set = (i: number, patch: Partial<Rule>) => {
    const next = shown.slice(0, Math.max(rules.length, i + 1)).map((r) => ({ ...r }));
    if (i === rules.length) ghost.current = uid();
    const r = next[i];
    const auto = !r.category || r.category === titleCase((r.value || '').split(/[\s,]+/)[0] || '');
    Object.assign(r, patch);
    if (patch.value !== undefined && auto) r.category = titleCase(patch.value.split(/[\s,]+/)[0] || '');
    if (patch.op && !OPERATORS.find((o) => o.id === patch.op)?.args && !r.category) r.category = titleCase(OPERATORS.find((o) => o.id === patch.op)!.label.replace(/^has (an? )?/, ''));
    onChange(next);
  };
  const add = (...rs: Partial<Rule>[]) => onChange([...rules, ...rs.map((r) => ({ id: uid(), op: 'has_any_word', value: '', category: '', ...r }))]);
  const hit = probe ? rules.findIndex((r) => matchRule(r, probe)) : -1;
  const groups = [...new Set(OPERATORS.map((o) => o.group))];
  const cols = 'grid grid-cols-[24px_minmax(0,1.4fr)_minmax(0,1.2fr)_14px_minmax(0,0.9fr)_26px] items-center gap-1.5';
  return (
    <div className="mb-4" data-testid="rules">
      <label className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold">{label}<span className="rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{t('Optional')}</span></label>
      <div className="hlp !mt-0 mb-2">{t('Fill in a row for each answer you expect. Each rule sends the contact down its own path.')} {rules.length ? t('Rules are checked top to bottom, and anything that matches none takes the “Other” path.') : t('With no rules, any answer is accepted.')}</div>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className={`${cols} bg-page px-2 py-1.5 text-[11.5px] font-medium text-mute`}><span /><span>{t('If {{what}}…', { what })}</span><span>{t('these words or value')}</span><span /><span>{t('go down path')}</span><span /></div>
        {shown.map((r, i) => {
          const op = OPERATORS.find((o) => o.id === r.op)!;
          const isNew = i === rules.length;
          return (
            <div key={r.id} className={`border-t border-line ${hit === i ? 'bg-hover' : isNew ? 'bg-page/60' : 'bg-white'}`} onFocus={() => setFocus(r.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag.current == null || isNew) return; const next = [...rules]; const [m] = next.splice(drag.current, 1); next.splice(i, 0, m); drag.current = null; onChange(next); }} data-testid={isNew ? 'rule-new' : 'rule-row'}>
              <div className={`${cols} px-2 py-1.5`}>
                {isNew ? <span className="flex items-center justify-center text-brand" data-tip={t('Fill in this row to add a rule')}><Icon name="Plus" size={13} /></span> : <span draggable onDragStart={() => (drag.current = i)} className="flex cursor-grab items-center text-[11px] font-semibold text-mute" data-tip={t('Drag to reorder')}><Icon name="GripVertical" size={12} />{i + 1}</span>}
                <select className="fld" value={r.op} onChange={(e) => set(i, { op: e.target.value })} aria-label={t('Condition')}>
                  {groups.map((g) => <optgroup key={g} label={g}>{OPERATORS.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.plain}</option>)}</optgroup>)}
                </select>
                {op.args === 0 ? <span className="text-[12px] text-mute">{t('nothing to fill in')}</span> : (
                  <div className="flex items-center gap-1.5">
                    <div className="min-w-0 flex-1"><SavedInfoInput compact value={r.value} placeholder={isNew ? (rules.length ? t('Add another rule…') : t('Type the expected answer…')) : op.args === 2 ? t('from') : op.group === 'Words' ? t('yes y haan ok') : t('value')} onChange={(v) => set(i, { value: v })} ariaLabel={t('Value')} /></div>
                    {op.args === 2 && <><span className="text-[12px] text-mute">{t('to')}</span><input className="fld" value={r.value2 || ''} placeholder={t('to')} onChange={(e) => set(i, { value2: e.target.value })} aria-label={t('Upper value')} /></>}
                  </div>
                )}
                <Icon name="ArrowRight" size={14} className="text-mute" />
                <input className="fld font-medium" value={r.category} placeholder={t('Path name')} onChange={(e) => set(i, { category: e.target.value })} aria-label={t('Path name')} />
                <span className="flex justify-end">{!isNew && <button className="ib" onClick={() => onChange(rules.filter((_, j) => j !== i))} aria-label={t('Remove rule')}><Icon name="Trash2" size={14} /></button>}</span>
              </div>
              {focus === r.id && op.eg && <div className="px-8 pb-1.5 text-[11.5px] text-mute">{t('Example:')} {op.eg}</div>}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-mute">{t('Or start from:')}</span>
        <button className="ai-btn" onClick={() => add({ value: 'yes y haan ha ok', category: 'Yes' }, { value: 'no n nahi nahin', category: 'No' })} data-testid="preset-yesno">{t('Yes / No')}</button>
        <button className="ai-btn" onClick={() => add({ op: 'has_number_between', value: '1', value2: '5', category: 'Valid number' })}>{t('Number 1 to 5')}</button>
        <button className="ai-btn" onClick={() => add({ op: 'has_image', category: 'Photo' })}>{t('A photo')}</button>
        <button className="ai-btn" onClick={() => add({ op: 'has_location', category: 'Location' })}>{t('A location')}</button>
      </div>
      {rules.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-page px-2.5 py-1.5">
          <span className="shrink-0 text-[12.5px] font-medium">{t('Try a reply')}</span>
          <input className="fld !w-44" value={probe} onChange={(e) => setProbe(e.target.value)} placeholder={t('e.g. haan')} data-testid="probe" />
          {probe && <span className="text-[12.5px]">{hit >= 0 ? <>{t('goes down')} <b className="text-brand">{rules[hit].category}</b> {t('(rule {{n}})', { n: hit + 1 })}</> : <>{t('matches nothing, goes down')} <b className="text-amber">Other</b></>}</span>}
        </div>
      )}
    </div>
  );
}

/* ---------- message composer ---------- */
const MEDIA_LABEL: Record<string, string> = { 'Image URL': t('Image'), 'Audio URL': t('Audio'), 'Video URL': t('Video'), 'Sticker URL': t('Sticker'), 'PDF Document URL': t('PDF document'), 'Upload Attachment': t('Upload a file'), Expression: t('From a variable') };
const EMOJI = ['🙂', '😊', '🙏', '👍', '👋', '🎉', '❤️', '✅', '❌', '⚠️', '📅', '⏰', '📍', '📷', '📞', '💬', '👶', '🤰', '🍎', '💧', '💊', '🏥', '📚', '⭐'];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const waHtml = (s: string) => esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>').replace(/~([^~\n]+)~/g, '<s>$1</s>').replace(/(@[\w.]+)/g, '<span style="color:#0369a1">$1</span>');

const Tag = ({ req }: { req?: boolean }) => (req ? <span className="ml-1 rounded bg-red/10 px-1.5 py-px text-[10px] font-semibold text-red">{t('Required')}</span> : <span className="ml-1 rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{t('Optional')}</span>);
/** A short text input with its label and a live character count against a WhatsApp limit. */
function Limited({ label, value, onChange, max, req, placeholder, testid }: { label: string; value: string; onChange: (v: string) => void; max: number; req?: boolean; placeholder?: string; testid?: string }) {
  const over = value.length > max;
  return (
    <label className="block min-w-0">
      <span className="mb-0.5 flex items-center text-[12px] font-medium">{label}<Tag req={req} /><span className={`ml-auto text-[11px] font-normal ${over ? 'font-semibold text-red' : 'text-mute'}`}>{value.length}/{max}</span></span>
      <input className={`fld ${over || (req && !value.trim()) ? '!border-amber' : ''}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} data-testid={testid} />
    </label>
  );
}
const Pick = ({ on, onClick, icon, title, sub, testid }: { on: boolean; onClick: () => void; icon: string; title: string; sub: string; testid?: string }) => (
  <button role="radio" aria-checked={on} onClick={onClick} data-testid={testid} className={`flex min-w-0 items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition ${on ? 'border-brand bg-hover ring-1 ring-brand' : 'border-line bg-white hover:bg-page'}`}>
    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? 'border-brand' : 'border-mute/50'}`}>{on && <i className="h-2 w-2 rounded-full bg-brand" />}</span>
    <span className="min-w-0"><span className="flex items-center gap-1.5 text-[12.5px] leading-tight font-semibold"><Icon name={icon} size={13} className="shrink-0" />{title}</span><span className="mt-0.5 block text-[11.5px] leading-snug text-mute">{sub}</span></span>
  </button>
);

const HeadFoot = ({ c, set }: { c: C; set: SetFn }) => (
  <Fold title={t('Header and footer (optional)')} open={!!(c.header || c.footer)} testid="headfoot">
    <div className="grid grid-cols-2 gap-2">
      <Limited label={t('Header')} value={c.header || ''} max={LIMITS.header} placeholder={t('Bold line above the message')} onChange={(v) => set({ header: v })} />
      <Limited label={t('Footer')} value={c.footer || ''} max={LIMITS.footer} placeholder={t('Small grey line under it')} onChange={(v) => set({ footer: v })} />
    </div>
  </Fold>
);

function ListBuilder({ c, set }: { c: C; set: SetFn }) {
  const secs: ListSection[] = listSections(c);
  const total = secs.reduce((n, s) => n + s.rows.length, 0);
  const put = (next: ListSection[]) => set({ sections: next.map((s) => ({ ...s, rows: s.rows.filter((r) => r.title || r.desc) })) });
  const setRow = (si: number, ri: number, patch: Partial<{ title: string; desc: string }>) => put(secs.map((s, i) => (i !== si ? s : { ...s, rows: [...s.rows, ...(ri === s.rows.length ? [{ title: '', desc: '' }] : [])].map((r, j) => (j === ri ? { ...r, ...patch } : r)) })));
  return (
    <div className="mt-2" data-testid="list-builder">
      <div className="w-1/2 pr-1"><Limited label={t('Button that opens the list')} req value={c.listTitle || ''} max={LIMITS.listTitle} placeholder={t('e.g. Choose')} onChange={(v) => set({ listTitle: v })} testid="list-button" /></div>
      <div className="mt-3 mb-1 flex items-center text-[12.5px] font-semibold">{t('List options')}<Tag req /><span className={`ml-auto text-[11.5px] font-normal ${total > LIMITS.listRows ? 'font-semibold text-red' : 'text-mute'}`}>{t('{{n}} of {{total}} options used', { n: total, total: LIMITS.listRows })}</span></div>
      {secs.map((sec, si) => (
        <div key={si} className="mb-2 rounded-xl border border-line bg-page/50 p-2">
          <div className="mb-1.5 flex items-center gap-1.5">
            <input className={`fld !py-1 font-medium ${secs.length > 1 && !sec.title.trim() ? '!border-amber' : ''}`} value={sec.title} maxLength={LIMITS.sectionTitle} placeholder={secs.length > 1 ? t('Section {{n}} title (required)', { n: si + 1 }) : t('Section title (only needed with more than one section)')} onChange={(e) => put(secs.map((x, i) => (i === si ? { ...x, title: e.target.value } : x)))} aria-label={t('Section title')} />
            <span className="w-10 shrink-0 text-right text-[11px] text-mute">{sec.title.length}/{LIMITS.sectionTitle}</span>
            {secs.length > 1 && <button className="ib shrink-0" onClick={() => set({ sections: secs.filter((_, i) => i !== si) })} aria-label={t('Remove section')} data-tip={t('Remove section')}><Icon name="Trash2" size={13} /></button>}
          </div>
          {[...sec.rows, ...(total < LIMITS.listRows ? [{ title: '', desc: '' }] : [])].map((r, ri) => (
            <div key={ri} className="mb-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_24px] items-center gap-1.5">
              <div className="relative"><input className={`fld !pr-11 ${r.title.length > LIMITS.listRow ? '!border-red' : ''}`} value={r.title} placeholder={ri === sec.rows.length ? (ri ? t('Add another option…') : t('Option title')) : t('Option title')} onChange={(e) => setRow(si, ri, { title: e.target.value })} aria-label={t('Option title')} data-testid="list-row" /><span className={`absolute top-1/2 right-2 -translate-y-1/2 text-[10.5px] ${r.title.length > LIMITS.listRow ? 'font-semibold text-red' : 'text-mute'}`}>{r.title.length}/{LIMITS.listRow}</span></div>
              <div className="relative"><input className={`fld !pr-11 ${r.desc.length > LIMITS.rowDesc ? '!border-red' : ''}`} value={r.desc} placeholder={t('Description (optional)')} onChange={(e) => setRow(si, ri, { desc: e.target.value })} aria-label={t('Option description')} /><span className={`absolute top-1/2 right-2 -translate-y-1/2 text-[10.5px] ${r.desc.length > LIMITS.rowDesc ? 'font-semibold text-red' : 'text-mute'}`}>{r.desc.length}/{LIMITS.rowDesc}</span></div>
              {ri < sec.rows.length ? <button className="ib" onClick={() => put(secs.map((x, i) => (i === si ? { ...x, rows: x.rows.filter((_, j) => j !== ri) } : x)))} aria-label={t('Remove option')}><Icon name="X" size={13} /></button> : <span />}
            </div>
          ))}
        </div>
      ))}
      {secs.length < LIMITS.sections && total < LIMITS.listRows && <button className="text-[12.5px] font-medium text-brand" onClick={() => set({ sections: [...secs, { title: '', rows: [] }] })} data-testid="add-section">{t('+ Add a section')}</button>}
      <HeadFoot c={c} set={set} />
    </div>
  );
}

function SheetOptions({ c, set }: { c: C; set: SetFn }) {
  const assets = useStore((s) => s.assets);
  const sheet = assets.sheets.find((x) => x.name === c.sheet);
  const tab = sheet?.tabs.find((t) => t.name === c.sheetTab) || sheet?.tabs[0];
  const asList = c.sheetShow === 'list';
  const max = asList ? LIMITS.listRows : LIMITS.buttons;
  const cols: string[] = c.sheetCols || [];
  const name = c.sheetResult || 'options';
  return (
    <div className="mt-2" data-testid="sheet-options">
      <div className="grid grid-cols-2 gap-2">
        <div><div className="mb-0.5 text-[12px] font-medium">{t('Google Sheet')}<Tag req /></div><Sel value={c.sheet || ''} onChange={(v) => set({ sheet: v, sheetTab: assets.sheets.find((x) => x.name === v)?.tabs[0]?.name || '', sheetCols: [] })} options={assets.sheets.map((x) => x.name)} placeholder={t('Choose a sheet')} /></div>
        <div><div className="mb-0.5 text-[12px] font-medium">{t('Tab')}<Tag req /></div>{sheet ? <Sel value={tab?.name || ''} onChange={(v) => set({ sheetTab: v, sheetCols: [] })} options={sheet.tabs.map((t) => t.name)} placeholder={t('Choose a tab')} /> : <div className="fld !bg-page text-mute">{t('Choose a sheet first')}</div>}</div>
      </div>
      {sheet && tab && (
        <>
          <div className="mt-2.5 mb-0.5 text-[12px] font-medium">{t('Read the row whose “{{col}}” is', { col: tab.columns[0] })}<Tag req /></div>
          <SavedInfoInput value={c.sheetRow || ''} placeholder={t('Type @ to pick an answer or contact detail, or type a fixed value')} onChange={(v) => set({ sheetRow: v })} />
          <div className="mt-2.5 flex flex-wrap items-center gap-2"><span className="text-[12px] font-medium">{t('Show the options as')}</span><Seg value={asList ? 'list' : 'quick'} onChange={(v) => set({ sheetShow: v, sheetCols: cols.slice(0, v === 'list' ? LIMITS.listRows : LIMITS.buttons) })} options={[['quick', t('Buttons (up to {{n}})', { n: LIMITS.buttons })], ['list', t('A list (up to {{n}})', { n: LIMITS.listRows })]]} /></div>
          {asList && <div className="mt-2 w-1/2 pr-1"><Limited label={t('Button that opens the list')} req value={c.listTitle || ''} max={LIMITS.listTitle} onChange={(v) => set({ listTitle: v })} /></div>}
          <div className="mt-2.5 mb-1 flex items-center text-[12px] font-medium">{t('Columns to show as options')}<Tag req /><span className="ml-auto text-[11.5px] font-normal text-mute">{t('{{n}} of {{max}} chosen', { n: cols.length, max })}</span></div>
          <div className="flex flex-wrap gap-1.5" data-testid="sheet-cols">
            {tab.columns.slice(1).map((col) => {
              const i = cols.indexOf(col);
              const full = i < 0 && cols.length >= max;
              return <button key={col} disabled={full} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12.5px] disabled:opacity-40 ${i >= 0 ? 'border-brand bg-hover font-medium text-brand' : 'border-line bg-white'}`} onClick={() => set({ sheetCols: i >= 0 ? cols.filter((x) => x !== col) : [...cols, col] })}>{i >= 0 && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand text-[10px] text-white">{i + 1}</span>}{col}</button>;
            })}
          </div>
          <div className="hlp">{t('Each column becomes one option, in the order you pick. Keep cells under {{n}} characters.', { n: asList ? LIMITS.listRow : LIMITS.button })}</div>
          <div className="mt-2.5 flex items-center gap-2"><span className="shrink-0 text-[12px] font-medium">{t('Save the row as')}</span><input className="fld !w-40" value={name} onChange={(e) => set({ sheetResult: e.target.value.replace(/\s+/g, '_').toLowerCase() })} /></div>
          {cols.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><span className="text-[12px] text-mute">{t('Options sent:')}</span>{cols.map((col) => <VarChip key={col} v={`@results.${name}.${col}`} tip={t('the “{{col}}” cell of that row', { col })} />)}</div>}
        </>
      )}
    </div>
  );
}

function Composer({ c, set, nodeId }: { c: C; set: SetFn; nodeId: string }) {
  const assets = useStore((s) => s.assets);
  const ta = useRef<SavedInfoInputHandle>(null);
  const [emoji, setEmoji] = useState(false);
  const [manage, setManage] = useState<'' | 'list' | 'fix' | 'new'>('');
  const [creating, setCreating] = useState(false);
  const text: string = c.text || '';
  const buttons: string[] = c.buttons || [];
  const atts: { type: string; url: string }[] = c.attachments || [];
  const mode = replyMode(c);
  const kind = c.useTemplate ? 'tpl' : c.useSaved ? 'saved' : 'own';
  const inter = isInteractive(c); // an interactive message is its own step, with its own options
  const wrap = (mark: string) => ta.current?.wrapSelection(mark);
  const insert = (text: string) => ta.current?.insertText(text);
  const rowTitles = listSections(c).flatMap((s) => s.rows.map((r) => r.title)).filter(Boolean);
  const toKind = (k: string) => set(
    k === 'quick' ? { buttonKind: 'quick', buttons: (buttons.filter(Boolean).length ? buttons : rowTitles.length ? rowTitles : ['']).slice(0, LIMITS.buttons) }
    : k === 'list' ? { buttonKind: 'list', attachments: [], sections: c.sections?.length ? c.sections : [{ title: '', rows: buttons.filter(Boolean).map((t) => ({ title: t, desc: '' })) }] }
    : k === 'location' ? { buttons: [], buttonKind: 'location', attachments: [] }
    : { buttonKind: 'sheet', sheetShow: c.sheetShow || 'quick' });
  const setButton = (i: number, v: string) => {
    const next = [0, 1, 2].map((j) => (j === i ? v : buttons[j] || ''));
    while (next.length > 1 && !next[next.length - 1]) next.pop();
    set({ buttons: next });
  };
  const tpl = assets.templates.find((t) => t.name === c.template);
  const im = assets.interactives.find((t) => t.name === c.interactive);
  return (
    <div data-testid="composer">
      <div className="mb-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Kind of message')}>
        <Pick on={kind === 'own'} onClick={() => set({ useTemplate: false, useSaved: false, ...(c.useSaved && mode === 'none' ? { buttons: [''], buttonKind: 'quick' } : {}) })} icon="MessageSquare" title={t('Write it here')} sub={inter ? t('Buttons, a list or a location request.') : t('Text, media, or both.')} testid="kind-msg" />
        {inter
          ? <Pick on={kind === 'saved'} onClick={() => set({ useTemplate: false, useSaved: true })} icon="ListChecks" title={t('Use a saved one')} sub={t('Reuse one made earlier.')} testid="kind-saved" />
          : <Pick on={kind === 'tpl'} onClick={() => set({ useTemplate: true, useSaved: false })} icon="Megaphone" title={t('Template (HSM)')} sub={t('Outside the 24-hour window.')} testid="kind-tpl" />}
      </div>
      {kind === 'tpl' ? (
        <div data-testid="tpl-section">
          {tpl ? (
            <div className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13.5px] font-semibold">{tpl.name}</span><CategoryChip t={tpl} /><StatusChip s={tpl.status} />
                <span className="flex-1" />
                <button className="rounded-lg border border-brand px-2.5 py-1 text-[12.5px] font-medium text-brand hover:bg-hover" onClick={() => setManage('list')} data-testid="tpl-browse">{t('Change or manage')}</button>
              </div>
              <div className="mt-1 text-[11.5px] text-mute">{t('Languages: {{langs}}. Each contact gets the version in their language.', { langs: [tpl.language, ...tpl.langs.map((l) => `${l.lang}${l.status !== 'Approved' ? ` (${l.status.toLowerCase()})` : ''}`)].join(', ') })} <button className="font-medium text-brand" onClick={() => setManage('list')} data-testid="tpl-step-languages">{t('Add a language')}</button></div>
              {tpl.status !== 'Approved' && (
                <div className="mt-2 rounded-lg bg-amber/10 px-2 py-1.5 text-[12.5px] text-amber" data-testid="tpl-step-status">
                  {t('This template is {{status}}, so WhatsApp will not deliver it yet.', { status: tpl.status.toLowerCase() })} {tpl.reason || ''}
                  <div className="mt-1.5">
                    {(tpl.status === 'Rejected' || tpl.status === 'Failed') && <button className="ai-btn" onClick={() => setManage('fix')} data-testid="tpl-step-fix"><Icon name="Pencil" size={12} />{tpl.status === 'Failed' ? t('Submit again') : t('Edit and resubmit')}</button>}
                    {tpl.status === 'Pending' && <button className="ai-btn" onClick={() => setManage('list')} data-testid="tpl-step-track"><Icon name="Clock" size={12} />{t('See where it stands')}</button>}
                    {tpl.status === 'Deleted' && <button className="ai-btn" onClick={() => setManage('list')}>{t('Choose another template')}</button>}
                  </div>
                </div>
              )}
              {tpl.status === 'Approved' && tpl.categoryChange && !tpl.categoryChange.accepted && (
                <div className="mt-2 rounded-lg bg-amber/10 px-2 py-1.5 text-[12.5px] text-amber" data-testid="tpl-step-category">
                  {t('WhatsApp put this template in {{to}}, not {{from}}. It still sends, at the {{to}} price.', { to: tpl.category, from: tpl.categoryChange.from })} <button className="font-semibold underline" onClick={() => setManage('list')}>{t('See your options')}</button>
                </div>
              )}
              {tpl.buttons.some((b) => b.kind === 'form') && <div className="mt-2 rounded-lg bg-page px-2 py-1.5 text-[12px] text-mute" data-testid="tpl-step-form"><Icon name="ClipboardList" size={12} className="mr-1 inline" />{t('The button opens the form “{{form}}”. The answers come back as a reply: add a “Wait for Response” step next to save them.', { form: tpl.buttons.find((b) => b.kind === 'form')!.value })}</div>}
              {varCount(tpl.body) > 0 && (
                <div className="mt-3">
                  <div className="mb-1 text-[12.5px] font-semibold">{t('Fill in the variables')}<Tag req /></div>
                  {Array.from({ length: varCount(tpl.body) }, (_, i) => (
                    <div key={i} className="mb-1.5 flex items-center gap-2"><span className="w-12 font-mono text-[12px] text-mute">{`{{${i + 1}}}`}</span><div className="flex-1"><SavedInfoInput value={c.templateVars?.[i] || ''} placeholder={t('e.g. {{example}}', { example: i === 0 ? '@contact.name' : tpl.samples[i] || t('value') })} onChange={(v) => { const tv = [...(c.templateVars || [])]; tv[i] = v; set({ templateVars: tv }); }} /></div></div>
                  ))}
                </div>
              )}
              {tpl.header && tpl.header.kind !== 'Text' && <div className="mt-2"><div className="mb-1 text-[12.5px] font-semibold">{t('{{kind}} for the header', { kind: tpl.header.kind })}<Tag req /></div><SavedInfoInput value={c.attachments?.[0]?.url || ''} placeholder="https://" onChange={(v) => set({ attachments: [{ type: `${tpl.header!.kind === 'Document' ? 'PDF Document' : tpl.header!.kind} URL`, url: v }] })} /></div>}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line p-4 text-center">
              <div className="mb-2 text-[13px] text-mute">{t('Pick one of your templates.')}</div>
              <div className="mx-auto max-w-sm text-left"><Combo value="" onChange={(n) => n && set({ template: n, templateVars: [], attachments: [] })} options={assets.templates.filter((t) => t.status !== 'Deleted').map((t) => t.name)} placeholder={t('Search your templates')} /></div>
              <div className="mt-2 flex items-center justify-center gap-3"><button className="text-[12.5px] font-medium text-brand" onClick={() => setManage('new')} data-testid="tpl-apply">{t('Apply for a new template')}</button><span className="text-line">|</span><button className="text-[12.5px] font-medium text-brand" onClick={() => setManage('list')} data-testid="tpl-browse">{t('See all templates and their status')}</button></div>
            </div>
          )}
          {manage && <TemplateManager current={c.template} start={manage === 'list' ? undefined : manage} onClose={() => setManage('')} onPick={(n) => set({ template: n, templateVars: [], attachments: [] })} />}
        </div>
      ) : kind === 'saved' ? (
        <div data-testid="saved-section">
          <div className="mb-1 text-[12.5px] font-semibold">{t('Saved interactive message')}<Tag req /></div>
          <div className="flex items-center gap-1.5">
            <Combo value={c.interactive || ''} onChange={(v) => set({ interactive: v })} options={assets.interactives.map((t) => t.name)} placeholder={t('Search saved interactive messages')} />
            <button className="ai-btn shrink-0 !py-1.5" onClick={() => setCreating(true)} data-testid="create-interactive"><Icon name="Plus" size={12} />{t('New')}</button>
          </div>
          {im && <div className="mt-2 rounded-lg border border-line p-2 text-[12.5px]"><div className="mb-1 text-[11px] font-medium text-mute">{im.kind}</div><div>{im.body}</div><div className="mt-1 flex flex-wrap gap-1">{im.options.map((o) => <Chip key={o} size="sm">{o}</Chip>)}</div></div>}
          <button className="mt-2 flex items-center gap-1 text-[12.5px] font-medium text-mute hover:text-ink" onClick={() => set({ useSaved: false, buttons: [], buttonKind: 'quick' })} data-testid="to-plain"><Icon name="Undo2" size={12} />{t('Make it a plain message instead')}</button>
          {creating && <CreateAsset kind="interactive" onClose={() => setCreating(false)} onDone={(n) => { setCreating(false); set({ interactive: n }); }} />}
        </div>
      ) : (
        <>
          <div className="relative flex items-center gap-0.5 rounded-t-xl border border-b-0 border-line bg-page px-1.5 py-1">
            <button className="ib font-bold" onClick={() => wrap('*')} data-tip={t('Bold')} aria-label={t('Bold')}>B</button>
            <button className="ib italic" onClick={() => wrap('_')} data-tip={t('Italic')} aria-label={t('Italic')}>I</button>
            <button className="ib line-through" onClick={() => wrap('~')} data-tip={t('Strikethrough')} aria-label={t('Strikethrough')}>S</button>
            <span className="mx-1 h-4 w-px bg-line" />
            <button className="ib" onClick={() => setEmoji(!emoji)} data-tip={t('Emoji')} aria-label={t('Emoji')}><Icon name="Smile" size={15} /></button>
            <button className="ib !w-auto gap-1 px-1.5 text-[12px] font-medium" onMouseDown={(e) => e.preventDefault()} onClick={(e) => ta.current?.openPicker(e.currentTarget)} data-testid="add-saved-info"><Icon name="AtSign" size={13} />{ADD_SAVED_INFO_LABEL}</button>
            <span className="flex-1" />
            <button className="ai-btn" onClick={() => askNode('write', { id: nodeId, type: msgType(c), config: c })} data-testid="write-ai"><Icon name="Sparkles" size={12} />{t('Write with AI')}</button>
            <Pop open={emoji} onClose={() => setEmoji(false)} className="top-full left-24 mt-1 grid w-56 grid-cols-8 gap-0.5">
              {EMOJI.map((e) => <button key={e} className="rounded p-0.5 text-[17px] hover:bg-hover" onClick={() => { insert(e); setEmoji(false); }}>{e}</button>)}
            </Pop>
          </div>
          <div className="[&_.fld]:rounded-t-none"><SavedInfoInput multiline rows={5} value={text} onChange={(v) => set({ text: v })} placeholder={mode === 'none' ? t('Type the message, or leave this empty and add media below.') : t('Type the message. Type @ to add the contact’s name or an answer.')} ref={ta} hideButton max={mode === 'list' ? LIMITS.listBody : LIMITS.body} /></div>
          {/* media: sits right under the text, because a message can be media alone */}
          {(mode === 'none' || mode === 'quick') && <div className="mt-3 rounded-xl border border-line p-3" data-testid="media-box">
            <div className="flex items-center gap-2">
              <Icon name="Paperclip" size={15} />
              <div className="text-[13px] font-semibold">{t('Media')}{mode === 'none' && <span className="ml-1.5 text-[11.5px] font-normal text-mute">{t('Can be sent on its own, without any text.')}</span>}</div>
            </div>
            {/* one row: pick the kind, paste the link, and the cross takes it off again */}
            <div className="mt-2 flex items-center gap-2">
              <select className="fld !w-40 shrink-0" aria-label={t('Kind of media')} value={atts[0]?.type || ''} onChange={(e) => set({ attachments: e.target.value ? [{ type: e.target.value, url: atts[0]?.url || '' }] : [] })} data-testid="media-type">
                <option value="">{t('No media')}</option>
                {ATTACHMENT_TYPES.map((t) => <option key={t} value={t}>{MEDIA_LABEL[t] || t}</option>)}
              </select>
              {atts[0] && <div className="min-w-0 flex-1"><SavedInfoInput value={atts[0].url} placeholder={atts[0].type === 'Upload Attachment' ? t('Choose a file (not in prototype): type a file name') : atts[0].type === 'Expression' ? t('Type @ to pick the answer that holds the file') : t('Paste the link, https://')} onChange={(v) => set({ attachments: [{ ...atts[0], url: v }] })} /></div>}
              {atts[0] && <button className="ib shrink-0" onClick={() => set({ attachments: [] })} aria-label={t('Remove media')} data-tip={t('Remove media')} data-testid="media-remove"><Icon name="X" size={13} /></button>}
            </div>
            {mediaOnly(c) && !text.trim() && <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-hover px-2 py-1.5 text-[12px]" data-testid="media-only-note"><Icon name="CircleCheck" size={13} className="shrink-0 text-brand" />{t('This goes out as {{kind}} only, with no text.', { kind: String(atts[0].type).replace(' URL', '').replace('Upload Attachment', 'media').toLowerCase() })}</div>}
          </div>}
          {/* interactive or not: a plain message stays simple, the options live in the interactive step */}
          <div className="mt-3 rounded-xl border border-line p-3" data-testid="reply-box">
            <div className="flex flex-wrap items-center gap-2">
              <Icon name="ListChecks" size={15} />
              <div className="flex-1 text-[13px] font-semibold">{t('Do you want to make it interactive?')}{mode === 'none' && <div className="text-[11.5px] font-normal text-mute">{t('Adds buttons or a list the contact can tap.')}</div>}</div>
              <Seg value={mode === 'none' ? 'no' : 'yes'} onChange={(v) => set(v === 'no' ? { buttons: [], buttonKind: 'quick' } : { buttonKind: 'quick', buttons: buttons.length ? buttons : [''] })} options={[['no', t('No')], ['yes', t('Yes')]]} />
            </div>
            {mode !== 'none' && (
              <div className={`mt-2.5 grid gap-1.5 ${c.simple && mode !== 'sheet' ? 'grid-cols-3' : 'grid-cols-4'}`} role="radiogroup" aria-label={t('Kind of interactive message')}>
                <Pick on={mode === 'quick'} onClick={() => toKind('quick')} icon="RectangleEllipsis" title={t('Buttons')} sub={t('Up to {{n}}', { n: LIMITS.buttons })} testid="btn-quick" />
                <Pick on={mode === 'list'} onClick={() => toKind('list')} icon="List" title={t('List')} sub={t('Up to {{n}} options', { n: LIMITS.listRows })} testid="btn-list" />
                {!(c.simple && mode !== 'sheet') && <Pick on={mode === 'sheet'} onClick={() => toKind('sheet')} icon="Sheet" title={t('Sheet')} sub={t('Options from a Google Sheet')} testid="btn-sheet" />}
                <Pick on={mode === 'location'} onClick={() => toKind('location')} icon="MapPin" title={t('Location')} sub={t('Ask for a pin')} testid="btn-location" />
              </div>
            )}
            {mode === 'quick' && (
              <div className="mt-2.5" data-testid="quick-builder">
                {[0, 1, 2].map((i) => {
                  const b = buttons[i] || '';
                  return (
                    <div key={i} className="mb-1.5 flex items-center gap-2">
                      <span className="w-16 shrink-0 text-[12.5px] text-mute">{t('Button {{n}}', { n: i + 1 })}</span>
                      <input className={`fld ${b.length > LIMITS.button ? '!border-red' : i === 0 && !b.trim() ? '!border-amber' : ''}`} value={b} placeholder={i === 0 ? t('e.g. Yes (required)') : t('Optional')} onChange={(e) => setButton(i, e.target.value)} data-testid="button-input" />
                      <span className={`w-10 shrink-0 text-right text-[11px] ${b.length > LIMITS.button ? 'font-semibold text-red' : 'text-mute'}`}>{b.length}/{LIMITS.button}</span>
                    </div>
                  );
                })}
                <HeadFoot c={c} set={set} />
              </div>
            )}
            {mode === 'list' && <ListBuilder c={c} set={set} />}
            {mode === 'sheet' && <SheetOptions c={c} set={set} />}
            {mode === 'location' && (
              <div className="mt-2.5" data-testid="location-note">
                <div className="w-1/2 pr-1"><Limited label={t('Text on the location button')} req value={c.locLabel ?? 'Send location'} max={LIMITS.button} placeholder={t('Send location')} onChange={(v) => set({ locLabel: v })} testid="loc-label" /></div>
                <div className="hlp">{t('One tap shares the contact’s location. Media, a header and a footer cannot be added.')}</div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- create assets without leaving the flow ---------- */
/** A small form that opens in place, inside the step, instead of a window on top of it. */
function Inline({ title, onClose, footer, children }: { title: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); box.current?.querySelector<HTMLElement>('input, textarea')?.focus(); }, []);
  return (
    <div ref={box} className="mt-2 rounded-xl border border-brand/40 bg-hover/60 p-3" data-testid="inline-create" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="mb-2 flex items-center"><div className="flex-1 text-[13px] font-semibold">{title}</div><button className="ib" onClick={onClose} aria-label={t('Cancel')}><Icon name="X" size={13} /></button></div>
      {children}
      <div className="mt-1 flex justify-end gap-2">{footer}</div>
    </div>
  );
}
function CreateAsset({ kind, onDone, onClose }: { kind: 'interactive' | 'template'; onDone: (name: string) => void; onClose: () => void }) {
  const addAsset = useStore((s) => s.addAsset);
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState('Quick reply');
  const [opts, setOpts] = useState(['', '']);
  const isI = kind === 'interactive';
  const valid = name.trim() && body.trim() && (!isI || opts.filter((o) => o.trim()).length >= 1);
  const save = () => {
    if (isI) { const item = { name: name.trim(), kind: type as Interactive['kind'], body, options: opts.map((o) => o.trim()).filter(Boolean) }; addAsset('interactives', item); void createInteractiveTemplate(item); }
    else { const item = blankTemplate({ name: name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'), body, submittedAt: Date.now() }); addAsset('templates', item); void saveTemplate(item); onDone(item.name); return; }
    onDone(name.trim());
  };
  return (
    <Inline onClose={onClose} title={isI ? t('New interactive message') : t('New HSM template')} footer={<><Button size="sm" variant="tertiary" onPress={onClose}>{t('Cancel')}</Button><Button size="sm" isDisabled={!valid} onPress={save}>{t('Create and use')}</Button></>}>
      <div className="mb-3"><label className="lbl">{t('Name')}</label><input className="fld" value={name} onChange={(e) => setName(e.target.value)} placeholder={isI ? t('e.g. Feeding choice') : t('e.g. tip_reminder')} /></div>
      {isI && <div className="mb-3"><label className="lbl">{t('Type')}</label><Sel value={type} onChange={setType} options={['Quick reply', 'List']} /></div>}
      <div className="mb-3"><label className="lbl">{t('Message body ({{n}} / {{max}})', { n: body.length, max: LIMITS.body })}</label><textarea className="fld" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />{!isI && <div className="hlp">{t('Use')} {'{{1}}'}, {'{{2}}'} {t('for variables. New templates need WhatsApp approval before they can be sent.')}</div>}</div>
      {isI && (
        <div className="mb-3"><label className="lbl">{type === 'List' ? t('List options (up to 10)') : t('Buttons (up to 3)')}</label>
          {opts.map((o, i) => <input key={i} className="fld mb-1" value={o} placeholder={t('Option {{n}}', { n: i + 1 })} maxLength={20} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />)}
          {opts.length < (type === 'List' ? 10 : 3) && <button className="text-[12px] font-medium text-brand" onClick={() => setOpts([...opts, ''])}>{t('+ Add option')}</button>}
        </div>
      )}
    </Inline>
  );
}

/** Create an AI assistant without leaving the flow; it is selected in the step as soon as it is created. */
function CreateAssistant({ onDone, onClose }: { onDone: (id: string) => void; onClose: () => void }) {
  const addAsset = useStore((s) => s.addAsset);
  const existing = useStore((s) => s.assets.assistants);
  const taken = existing.map((a) => a.name.toLowerCase());
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [model, setModel] = useState('gpt-4o');
  const [files, setFiles] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const dupe = taken.includes(name.trim().toLowerCase());
  const valid = name.trim() && instructions.trim() && !dupe;
  const save = () => { const id = 'asst_' + Math.random().toString(36).slice(2, 12); const item = { id, name: name.trim(), instructions: instructions.trim(), model, files }; addAsset('assistants', item); void createAssistant(item); onDone(id); };
  return (
    <Inline onClose={onClose} title={t('New AI assistant')} footer={<><Button size="sm" variant="tertiary" onPress={onClose}>{t('Cancel')}</Button><Button size="sm" isDisabled={!valid} onPress={save} data-testid="assistant-save">{t('Create and use in this step')}</Button></>}>
      <div className="mb-3"><label className="lbl">{t('Name')}</label><input className="fld" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Vaccination FAQ')} data-testid="assistant-name" />{dupe && <div className="mt-1 text-[12px] text-red">{t('You already have an assistant with this name.')}</div>}</div>
      <div className="mb-3"><label className="lbl">{t('Instructions')}</label><textarea className="fld" rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t('How it should answer: who it is talking to, the language and tone, and what to do when it does not know.')} data-testid="assistant-instructions" /></div>
      <div className="mb-3"><label className="lbl">{t('Model')}</label><Sel value={model} onChange={setModel} options={['gpt-4o', 'gpt-4o-mini']} /></div>
      <div className="mb-1">
        <label className="lbl">{t('Documents it answers from')}</label>
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => { setFiles([...files, ...[...(e.target.files || [])].map((x) => x.name).filter((n) => !files.includes(n))]); e.target.value = ''; }} />
        <div className="flex flex-wrap items-center gap-1.5">
          {files.map((x) => <span key={x} className="flex items-center gap-1 rounded bg-page px-1.5 py-0.5 text-[12px]"><Icon name="FileText" size={11} />{x}<button className="opacity-60 hover:opacity-100" onClick={() => setFiles(files.filter((y) => y !== x))} aria-label={t('Remove {{v}}', { v: x })}>×</button></span>)}
          <button className="ai-btn" onClick={() => input.current?.click()}><Icon name="Upload" size={11} />{t('Add documents')}</button>
        </div>
        <div className="hlp">{t('Optional. In this prototype only the file names are kept.')}</div>
      </div>
    </Inline>
  );
}

/* ---------- one field ---------- */
const isEmpty = (f: Field, c: C) => {
  if (f.kind === 'composer') return c.useTemplate ? !c.template : c.useSaved ? !c.interactive : !String(c.text || '').trim() && !mediaOnly(c);
  if (f.kind === 'dhm') return false; // zero is a valid wait
  if (f.kind === 'sheetCells') return !Object.values(c.cells || {}).some(Boolean);
  if (f.kind === 'table') return !(c[f.key] || []).some((r: any) => Object.values(r).some(Boolean));
  const v = c[f.key];
  return v == null || v === '' || (Array.isArray(v) && !v.length);
};

function FieldView({ f, def, c, set, nodeId, start }: { f: Field; def: NodeDef; c: C; set: SetFn; nodeId: string; start: boolean }) {
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  const [creating, setCreating] = useState(false);
  const addAsset = useStore((s) => s.addAsset);
  const put = (v: any, key = f.key) => set({ [key]: v });
  // where a newly typed name is stored, and what to call it
  const WHAT: Record<string, string> = { collections: t('collection'), contactProps: t('contact field'), contactFields: t('contact field'), results: t('flow variable') };
  const adder = (source?: string) => (source === 'results' ? () => {} : source ? (v: string) => { const kind = (source === 'contactProps' ? 'contactFields' : source) as NamedAssetKind; addAsset(kind, v); void createNamedAsset(kind, v); } : undefined);
  const snake = (v: string) => v.replace(/\s+/g, '_').toLowerCase();
  const listFor = (source?: string) => optionsFor({ ...f, options: undefined, source }, assets, flow);
  const opts = optionsFor(f, assets, flow);
  const req = isReq(f, c);
  const row = (children: ReactNode, extra?: ReactNode) => <Row label={f.label} help={f.help} req={req} opt={!req && !!f.label} start={start}>{children}{extra}</Row>;
  const sheet = assets.sheets.find((s) => s.name === c.sheet);
  switch (f.kind) {
    case 'info': return <div className="mb-5 rounded-lg bg-hover px-3 py-2 text-[12.5px] leading-snug">{f.help}</div>;
    case 'composer': return <Row label={f.label} req={req} start={start} tag={!c.useTemplate && !c.useSaved && replyMode(c) === 'none' ? t('Text, media, or both') : undefined}><Composer c={c} set={set} nodeId={nodeId} /></Row>;
    case 'text': {
      const isResult = f.key === 'resultName' || (def.type === 'set_run_result' && f.key === 'name');
      return row(
        <input className="fld" value={c[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => put(isResult ? e.target.value.replace(/\s+/g, '_').toLowerCase() : e.target.value)} />,
        null,
      );
    }
    case 'expr': return row(<SavedInfoInput value={c[f.key] ?? ''} placeholder={f.placeholder} onChange={put} />);
    case 'json': {
      let bad = '';
      try { JSON.parse(c[f.key] || '{}'); } catch (e: any) { bad = e.message; }
      return row(<SavedInfoInput multiline code rows={8} value={c[f.key] ?? ''} onChange={put} />, bad ? <div className="mt-1 text-[12px] text-red">{t('Not valid JSON yet:')} {bad}</div> : null);
    }
    case 'textarea': return row(<SavedInfoInput multiline rows={f.rows || 4} value={c[f.key] ?? ''} placeholder={f.placeholder} onChange={put} max={f.i18n ? LIMITS.body : undefined} />);
    case 'number': return row(<input type="number" className="fld" value={c[f.key] ?? 0} onChange={(e) => put(+e.target.value)} />);
    case 'check': return <div className="mb-4"><Check checked={!!c[f.key]} onChange={put}>{f.label}</Check>{f.help && <div className="hlp">{f.help}</div>}</div>;
    case 'select': {
      const tpl = f.source === 'templates' ? assets.templates.find((t) => t.name === c[f.key]) : null;
      const im = f.source === 'interactives' ? assets.interactives.find((t) => t.name === c[f.key]) : null;
      return row(
        <div className="flex items-center gap-1.5">
          <Sel value={c[f.key] ?? ''} onChange={put} options={opts} placeholder={f.placeholder} />
          {f.create && <button className="ai-btn shrink-0 !py-1.5" onClick={() => setCreating(true)} data-testid={`create-${f.create}`}><Icon name="Plus" size={12} />{t('New')}</button>}
        </div>,
        <>
          {tpl && <div className="wa-out mt-1.5 w-fit max-w-full rounded-lg p-2 text-[12.5px] text-black">{tpl.body} <span className="ml-1 text-[10.5px] text-mute">({tpl.status})</span></div>}
          {im && <div className="mt-1.5 rounded-lg border border-line p-2 text-[12.5px]"><div>{im.body}</div><div className="mt-1 flex flex-wrap gap-1">{im.options.map((o) => <Chip key={o} size="sm">{o}</Chip>)}</div></div>}
          {f.source === 'sheets' && sheet && <div className="hlp">{sheet.url} · {t('tabs:')} {sheet.tabs.map((t) => t.name).join(', ')}</div>}
          {creating && <CreateAsset kind={f.create!} onClose={() => setCreating(false)} onDone={(n) => { setCreating(false); put(n); }} />}
        </>,
      );
    }
    case 'assistant': {
      const list = assets.assistants || [];
      const cur = list.find((a) => a.id === c[f.key]);
      return row(
        <div className="flex items-center gap-1.5" data-testid="assistant-pick">
          <Combo value={cur ? cur.name : c[f.key] ?? ''} onChange={(name) => put(list.find((a) => a.name === name)?.id || '')} options={list.map((a) => a.name)} placeholder={t('Search your AI assistants')} />
          <button className="ai-btn shrink-0 !py-1.5" onClick={() => setCreating(true)} data-testid="create-assistant"><Icon name="Plus" size={12} />{t('New')}</button>
        </div>,
        <>
          {cur && (
            <div className="mt-1.5 rounded-lg border border-line p-2 text-[12.5px]" data-testid="assistant-card">
              <div className="flex flex-wrap items-center gap-1.5"><Icon name="Bot" size={13} className="text-brand" /><b>{cur.name}</b><span className="rounded bg-page px-1.5 py-px text-[10.5px] text-mute">{cur.model}</span><span className="ml-auto font-mono text-[10.5px] text-mute" data-tip={t('Filled in for you. Nothing to copy.')}>{cur.id}</span></div>
              <div className="mt-1 line-clamp-2 text-mute">{cur.instructions}</div>
              <div className="mt-1 flex flex-wrap gap-1">{cur.files.length ? cur.files.map((x) => <span key={x} className="flex items-center gap-1 rounded bg-page px-1.5 py-px text-[11px]"><Icon name="FileText" size={10} />{x}</span>) : <span className="text-[11.5px] text-amber">{t('No documents yet, so it can only answer from its instructions.')}</span>}</div>
            </div>
          )}
          {!cur && c[f.key] && <div className="mt-1 text-[12px] text-amber">{t('“{{name}}” is not one of your assistants. Pick one from the list.', { name: c[f.key] })}</div>}
          {creating && <CreateAssistant onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); put(id); }} />}
        </>,
      );
    }
    case 'multi': return row(<Multi value={c[f.key] || []} onChange={put} options={opts} placeholder={f.placeholder} onAdd={f.add ? adder(f.source) : undefined} what={WHAT[f.source || '']} />);
    case 'combo': return row(<Combo value={c[f.key] ?? ''} onChange={put} options={opts} placeholder={f.placeholder} onAdd={f.add ? adder(f.source) : undefined} what={WHAT[f.source || '']} norm={f.source === 'results' ? snake : undefined} commitOnBlur={f.source === 'results'} />);
    case 'rules': return <Rules rules={c.rules || []} onChange={(r) => put(r, 'rules')} label={f.label} what={def.type === 'wait_for_response' ? t('the reply') : def.type === 'split_by_intent' ? t('the intent') : t('the value')} />;
    case 'kv': {
      const rows: { k: string; v: string }[] = c[f.key] || [];
      const all = [...rows, { k: '', v: '' }];
      const upd = (i: number, p: any) => put(all.map((r, j) => (j === i ? { ...r, ...p } : r)).filter((r) => r.k || r.v));
      return row(all.map((r, i) => <div key={i} className="mb-1.5 flex gap-2"><input className="fld" placeholder={t('Header name')} value={r.k} onChange={(e) => upd(i, { k: e.target.value })} /><div className="min-w-0 flex-1"><SavedInfoInput compact placeholder={t('Value')} value={r.v} onChange={(v) => upd(i, { v })} /></div></div>));
    }
    case 'table': {
      const rows: any[] = c[f.key] || [];
      const upd = (i: number, k: string, v: string) => put(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
      return row(
        <>
          <div className="mb-1 flex gap-2">{f.columns!.map((col) => <div key={col.key} className="flex-1 text-[12px] text-mute">{col.label}</div>)}<span className="w-7" /></div>
          {rows.map((r, i) => (
            <div key={i} className="mb-1.5 flex gap-2">
              {f.columns!.map((col) => col.source
                ? <div key={col.key} className="flex-1"><Combo value={r[col.key] || ''} onChange={(v) => upd(i, col.key, v)} options={listFor(col.source)} placeholder={col.add ? t('Search or type a new one') : t('Search')} onAdd={col.add ? adder(col.source) : undefined} what={WHAT[col.source]} norm={col.source === 'results' ? snake : undefined} commitOnBlur={col.source === 'results'} /></div>
                : <div key={col.key} className="flex-1"><SavedInfoInput compact value={r[col.key] || ''} onChange={(v) => upd(i, col.key, v)} /></div>)}
              <button className="ib" onClick={() => put(rows.filter((_, j) => j !== i))} aria-label={t('Remove row')}><Icon name="X" size={13} /></button>
            </div>
          ))}
          <button className="text-[12.5px] font-medium text-brand" onClick={() => put([...rows, {}])}>{t('+ Add row')}</button>
        </>,
      );
    }
    case 'attachments': {
      const rows: { type: string; url: string }[] = c.attachments || [];
      return row(
        <>
          {rows.map((r, i) => (
            <div key={i} className="mb-1.5 flex gap-2">
              <select className="fld !w-44" value={r.type} onChange={(e) => put(rows.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)), 'attachments')}>{ATTACHMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
              <div className="min-w-0 flex-1"><SavedInfoInput value={r.url} placeholder="https://" onChange={(v) => put(rows.map((x, j) => (j === i ? { ...x, url: v } : x)), 'attachments')} /></div>
              <button className="ib" onClick={() => put(rows.filter((_, j) => j !== i), 'attachments')} aria-label={t('Remove attachment')}><Icon name="X" size={13} /></button>
            </div>
          ))}
          <button className="text-[12.5px] font-medium text-brand" onClick={() => put([...rows, { type: 'Image URL', url: '' }], 'attachments')}>{t('+ Add attachment')}</button>
        </>,
      );
    }
    case 'buckets': {
      const b: string[] = c.buckets || [];
      return row(
        <>
          <Sel value={String(b.length)} onChange={(n) => put(Array.from({ length: +n }, (_, i) => b[i] || `Bucket ${i + 1}`))} options={[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: String(n), label: t('{{n}} groups', { n }) }))} />
          <div className="mt-2 grid grid-cols-2 gap-2">{b.map((x, i) => <input key={i} className="fld" value={x} onChange={(e) => put(b.map((y, j) => (j === i ? e.target.value : y)))} />)}</div>
        </>,
      );
    }
    case 'timeout':
      return (
        <div className="mb-5 rounded-xl border border-line p-3">
          <Check checked={!!c.timeoutOn} onChange={(v) => put(v, 'timeoutOn')}>{f.label}</Check>
          {c.timeoutOn && <div className="mt-2 flex items-center gap-2"><span className="text-[12.5px] text-mute">{t('after')}</span><div className="w-48"><Sel value={c.timeout} onChange={(v) => put(v, 'timeout')} options={DURATIONS} /></div>{c.timeout === 'expression' && <div className="flex-1"><SavedInfoInput value={c.timeoutExpr || ''} onChange={(v) => put(v, 'timeoutExpr')} placeholder="@results.wait_minutes" /></div>}</div>}
          {c.timeoutOn && <div className="hlp">{t('Adds a “No Response” path.')}</div>}
        </div>
      );
    case 'dhm':
      return row(<div className="flex gap-3">{(['days', 'hours', 'minutes'] as const).map((k) => <div key={k} className="w-28"><label className="text-[12px] text-mute capitalize">{k}</label><input type="number" min={0} className="fld" value={c[k] ?? 0} onChange={(e) => put(Math.max(0, +e.target.value || 0), k)} data-testid={`dhm-${k}`} /></div>)}</div>);
    case 'sheetTab':
      return row(sheet ? <Sel value={c.tab || ''} onChange={(v) => put(v)} options={sheet.tabs.map((t) => t.name)} placeholder={t('Choose a tab')} /> : <div className="text-[12.5px] text-mute">{t('Choose a sheet first.')}</div>);
    case 'sheetCells': {
      const tab = sheet?.tabs.find((t) => t.name === c.tab);
      if (!tab) return row(<div className="text-[12.5px] text-mute">{t('Choose a sheet and tab to see its columns.')}</div>);
      const cells: C = c.cells || {};
      return row(
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="grid grid-cols-[40px_160px_1fr] bg-page px-2 py-1 text-[11.5px] text-mute"><span /><span>{t('Column in “{{name}}”', { name: tab.name })}</span><span>{t('Value to write')}</span></div>
          {tab.columns.map((col, i) => (
            <div key={col} className="grid grid-cols-[40px_160px_1fr] items-center border-t border-line px-2 py-1.5">
              <span className="font-mono text-[12px] text-mute">{String.fromCharCode(65 + i)}</span>
              <span className="text-[12.5px] font-medium">{col}</span>
              <SavedInfoInput value={cells[col] || ''} placeholder={t('Type @ to add saved info, or leave empty to skip')} onChange={(v) => put({ ...cells, [col]: v }, 'cells')} />
            </div>
          ))}
        </div>,
      );
    }
  }
}

/* ---------- translation view of a node ---------- */
function TranslateForm({ nodeId, lang }: { nodeId: string; lang: string }) {
  const node = useStore((s) => nodeOf(s.flow, nodeId))!;
  const tr = useStore((s) => s.flow.i18n[lang] || {});
  const setI18n = useStore((s) => s.setI18n);
  const items = translatables(node);
  if (!items.length) return <div className="p-2 text-[13px] text-mute">{t('Nothing to translate in this step.')}</div>;
  return (
    <div>
      {items.map((it) => (
        <div key={it.key} className={`mb-3 rounded-xl p-3 ${tr[it.key] ? 'bg-hover' : 'bg-yellow-50 ring-1 ring-yellow-300'}`}>
          <div className="text-[12px] font-semibold">{it.label}</div>
          <div className="mb-1.5 text-[13px] leading-relaxed text-mute"><SavedInfoText text={it.source} small /></div>
          <SavedInfoInput multiline rows={it.source.length > 60 ? 4 : 1} placeholder={t('{{lang}} translation', { lang })} value={tr[it.key] || ''} onChange={(v) => setI18n(lang, it.key, v)} />
        </div>
      ))}
    </div>
  );
}

/* ---------- preview, compact AI actions, inline variables ---------- */
function Preview({ type, c }: { type: string; c: C }) {
  const assets = useStore((s) => s.assets);
  const msg = type === 'send_msg' || type === 'send_interactive_msg';
  const resolve = usePreviewResolver();
  const empty = t('(empty)');
  /** A text as the chosen sample contact would get it. */
  const filled = (text: string) => resolve(text || '').map((p) => (p.empty ? empty : p.text)).join('');
  const tpl = (msg && c.useTemplate) || type === 'send_broadcast' ? assets.templates.find((t) => t.name === c.template) : null;
  if (tpl) return <TplPreview t={tpl} vars={(c.templateVars || []).map(filled)} />;
  const im = msg && c.useSaved ? assets.interactives.find((t) => t.name === c.interactive) : null;
  const mode = !msg ? 'none' : im ? (im.kind === 'List' ? 'list' : 'quick') : c.useSaved ? 'none' : replyMode(c);
  const body: string = im ? im.body : msg && c.useSaved ? '' : c.text || '';
  const decor = msg && !c.useSaved && (mode === 'quick' || mode === 'list');
  const sheetCols: string[] = (c.sheetCols || []).map((x: string) => `{${x}}`);
  const asList = mode === 'list' || (mode === 'sheet' && c.sheetShow === 'list');
  const buttons: string[] = im ? im.options : mode === 'quick' ? (c.buttons || []).filter(Boolean) : mode === 'sheet' ? sheetCols : mode === 'location' ? [`📍 ${c.locLabel || 'Send location'}`] : [];
  const secs: ListSection[] = im ? [{ title: '', rows: im.options.map((t) => ({ title: t, desc: '' })) }] : mode === 'sheet' ? [{ title: '', rows: sheetCols.map((t) => ({ title: t, desc: '' })) }] : listSections(c);
  const media = msg && !c.useSaved && c.attachments?.[0] ? c.attachments[0].type.replace(' URL', '') : '';
  // saved info is swapped for placeholders while the WhatsApp formatting is applied, then filled in, so *bold* around a chip still works
  const parts = resolve(body);
  const bodyHtml = waHtml(parts.map((p, i) => (p.reference ? `\uE000${i}\uE001` : p.text)).join('')).replace(/\uE000(\d+)\uE001/g, (_m, i) => (parts[+i].empty ? `<mark class="si-empty">${esc(empty)}</mark>` : esc(parts[+i].text)));
  const missing = [...new Set(parts.filter((p) => p.empty).map((p) => p.label))];
  return (
    <div className="wa-bg rounded-xl p-3">
      <div className="w-fit max-w-full">
        <div className="wa-in rounded-lg p-2 text-[13px] text-black">
          {media && <div className="mb-1.5 flex h-24 items-center justify-center rounded bg-black/10 text-[12px] text-black/60">{media}</div>}
          {decor && c.header && <div className="mb-0.5 font-semibold break-words">{filled(c.header)}</div>}
          {body ? <div className="break-words whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: bodyHtml }} /> : media && mode === 'none' ? null : <span className="text-black/40">{t('Your message appears here')}</span>}
          {decor && c.footer && <div className="mt-1 text-[11.5px] break-words text-black/50">{filled(c.footer)}</div>}
          {asList && <div className="mt-1.5 border-t border-black/10 pt-1.5 text-center text-[12.5px] font-medium text-sky-700">☰ {(im ? 'Choose' : c.listTitle) || 'Choose'}</div>}
        </div>
        {!asList && buttons.map((b, i) => <div key={i} className="wa-in mt-1 rounded-lg py-1.5 text-center text-[12.5px] font-medium text-sky-700">{b}</div>)}
        {asList && secs.some((x) => x.rows.some((r) => r.title)) && (
          <div className="mt-1 rounded-lg bg-white/90 p-1.5 text-[12px] text-black">
            {secs.map((sec, i) => (
              <div key={i}>
                {sec.title && <div className="pt-1 text-[10.5px] font-semibold tracking-wide text-black/50 uppercase">{sec.title}</div>}
                {sec.rows.filter((r) => r.title).map((r, j) => <div key={j} className="border-b border-black/10 py-1 last:border-0"><div>{r.title}</div>{r.desc && <div className="text-[11px] text-black/50">{r.desc}</div>}</div>)}
              </div>
            ))}
          </div>
        )}
        {mode === 'sheet' && <div className="mt-1 text-[10.5px] text-white/70">{t('Options are filled in from the sheet row when the message is sent.')}</div>}
      </div>
      {missing.map((label) => <div key={label} className="mt-2 flex items-start gap-1.5 rounded-lg bg-white/95 px-2 py-1.5 text-[11.5px] text-ink" data-testid="preview-empty-warning"><Icon name="CircleAlert" size={12} className="mt-0.5 shrink-0 text-amber" />{t('{{label}} is empty for this contact. Click the chip to add a fallback.', { label })}</div>)}
    </div>
  );
}

/** Click-to-copy variable chip, used in the editor and on canvas nodes. */
export function VarChip({ v, tip, small }: { v: string; tip?: string; small?: boolean }) {
  const [done, setDone] = useState(false);
  const [reference] = referencesIn(v);
  // what a step saves is named the way the picker names it; the expression itself stays out of sight
  if (reference && reference.raw === v) return <span className={`inline-flex max-w-full items-center gap-1 rounded-md border border-brand/50 bg-tint font-medium text-ink ${small ? 'px-1 text-[10.5px] leading-[1.45]' : 'px-1.5 text-[12px] leading-[1.5]'}`} data-tip={tip} data-testid="saved-chip"><span className="truncate">{pathLabel(reference.path)}</span>{reference.mode === 'matched' && <span className="shrink-0 font-normal opacity-70">{t('(matched option)')}</span>}</span>;
  return (
    <button className={`nodrag inline-flex max-w-full items-center gap-1 rounded-md bg-hover font-mono text-brand hover:ring-1 hover:ring-brand ${small ? 'px-1 py-px text-[10.5px]' : 'px-1.5 py-0.5 text-[12px]'}`} onClick={(e) => { e.stopPropagation(); copy(v); setDone(true); setTimeout(() => setDone(false), 1100); }} data-tip={done ? t('Copied') : tip ? t('{{tip}} · click to copy', { tip }) : t('Click to copy')} data-testid="var-chip">
      <span className="truncate">{v}</span><Icon name={done ? 'Check' : 'Copy'} size={small ? 9 : 11} className="shrink-0" />
    </button>
  );
}

function OutputStrip({ def, c }: { def: NodeDef; c: C }) {
  const assets = useStore((s) => s.assets);
  const out = def.output?.(c, assets);
  if (!out || (!out.vars.length && !out.note)) return null;
  // a placeholder such as @results.session.<key> is syntax, not something to show: the picker lists the real fields
  const vars = out.vars.filter(([v]) => !v.includes('<'));
  if (!vars.length) return null; // “what comes next” is shown on the canvas and in the step menu, not here
  return (
    <div className="-mt-2 mb-4 flex flex-wrap items-center gap-1.5" data-testid="output-strip">
      <span className="text-[12px] text-mute">{t('Later steps can use (type @ in any text):')}</span>
      {vars.map(([v, d]) => <VarChip key={v} v={v} tip={d} />)}
    </div>
  );
}

/* ---------- the editor ---------- */
export function NodeEditor() {
  const editing = useStore((s) => s.editing);
  const exists = useStore((s) => !!nodeOf(s.flow, s.editing?.id || null));
  if (!editing || !exists) return null;
  return <EditorInner key={editing.id} id={editing.id} isNew={!!editing.isNew} />;
}

const isMsg = (t: string) => t === 'send_msg' || t === 'send_interactive_msg';

function EditorInner({ id, isNew }: { id: string; isNew: boolean }) {
  const node = useStore((s) => nodeOf(s.flow, id))!;
  const lang = useStore((s) => s.lang);
  const { saveNode, removeNode, set: setStore } = useStore.getState();
  const [type, setType] = useState(node.type);
  const [config, setConfig] = useState<C>(() => structuredClone(node.config));
  const [picking, setPicking] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const typeBtn = useRef<HTMLDivElement>(null);
  const def = DEFS[type];
  const set: SetFn = (patch) => setConfig((c) => ({ ...c, ...(def.onChange ? def.onChange(c, patch) : patch) }));
  const fields = def.fields.filter((f) => !f.showIf || f.showIf(config));
  // optional extras go in one collapsed section, which starts open when any of them is already in use
  const extras = fields.filter((f) => f.adv);
  const main = fields.filter((f) => !f.adv);
  const [extrasOpen] = useState(() => def.fields.some((f) => f.adv && (f.kind === 'check' ? !!node.config[f.key] : !isEmpty(f, node.config))));
  const firstMissing = fields.find((f) => isReq(f, config) && isEmpty(f, config));
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  // saved info that no longer exists counts as unfinished; saved info that may be empty is only pointed out
  const infoIssues = useMemo(() => checkNode(flow, assets, { id, type, config }).map((p) => ({ ...p, text: p.text.replace(`${DEFS[type].title}: `, '') })), [flow, assets, id, type, config]);
  const problems = [...(def.check?.(config) || []), ...infoIssues.filter((p) => p.level === 'error').map((p) => p.text)];
  const notes = infoIssues.filter((p) => p.level === 'warning').map((p) => p.text);
  const dirty = type !== node.type || JSON.stringify(config) !== JSON.stringify(node.config);
  const close = () => setStore({ editing: null });
  const cancel = () => { if (isNew) removeNode(id); close(); };
  const save = () => { saveNode(id, type, config); close(); };
  const translating = lang !== 'base';
  const canPreview = ['send_msg', 'send_interactive_msg', 'send_broadcast'].includes(type) && !translating;
  // the preview column only opens by itself when there is room to still see the flow beside the editor
  const [showPrev, setShowPrev] = useState(() => window.innerWidth - 264 - (useStore.getState().side ? 330 : 0) - 800 >= 260);
  const hasPreview = canPreview && showPrev;
  // variables go right under the field that names the result, otherwise at the end of the form
  const anchor = fields.find((f) => f.key === 'resultName' || (type === 'set_run_result' && f.key === 'name')) || fields[fields.length - 1];
  // adding buttons turns a message into an interactive message, and removing them turns it back
  useEffect(() => { if (isMsg(type) && msgType(config) !== type) setType(msgType(config)); }, [config, type]);

  /* a floating window: drag it by the title bar, resize it from the corner, and the canvas stays usable behind it */
  const width = hasPreview ? 800 : 560;
  const [pos, setPos] = useState(() => {
    const st = useStore.getState();
    return { x: Math.max(16, window.innerWidth - width - 52 - (st.side ? 330 : 0) - 24), y: 112 };
  });
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const clamp = (x: number, y: number) => ({ x: Math.min(Math.max(x, 80 - width), window.innerWidth - 120), y: Math.min(Math.max(y, 4), window.innerHeight - 56) });
  const [lastW, setLastW] = useState(width);
  if (lastW !== width) { setLastW(width); setPos((p) => clamp(Math.max(16, p.x + lastW - width), p.y)); } // grow to the left so the window stays on screen

  const side = useStore((s) => s.side);
  useEffect(() => {
    if (side) setPos((p) => ({ ...p, x: Math.max(16, Math.min(p.x, window.innerWidth - width - 52 - 330 - 16)) }));
  }, [side, width]);
  useEffect(() => {
    setTimeout(() => body.current?.querySelector<HTMLElement>('[data-start] [contenteditable=true], [data-start] textarea, [data-start] input, [data-start] button, [contenteditable=true], textarea, input')?.focus(), 80);
  }, []);
  useEffect(() => {
    editorBridge.apply = set;
    editorBridge.ctx = () => ({ id, type, config });
    editorBridge.dirty = dirty || isNew;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const mine = t === document.body || !!t.closest?.('[data-testid=editor]');
      if (e.key === 'Escape' && mine && !document.querySelector('[data-testid=tpl-manager]')) cancel();
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && mine && !problems.length) save();
    };
    window.addEventListener('keydown', k);
    return () => { editorBridge.apply = null; editorBridge.ctx = null; editorBridge.dirty = false; window.removeEventListener('keydown', k); };
  }); // eslint-disable-line
  const color = nodeColor(type);
  const scope = useMemo(() => ({ nodeId: id }), [id]);
  const askAi = () => useStore.setState((s) => ({ side: 'assistant', askTick: s.askTick + 1 }));
  const one = (f: Field, i: number) => (
    <div key={f.key + i + f.kind}>
      <FieldView f={f} def={def} c={config} set={set} nodeId={id} start={f === firstMissing} />
      {f === anchor && <OutputStrip def={def} c={config} />}
    </div>
  );
  return (
    <SavedInfoScope.Provider value={scope}>
    <div className="fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_18px_60px_-10px_rgba(4,20,12,.45)]" style={{ left: pos.x, top: pos.y, width, maxWidth: 'calc(100vw - 24px)', maxHeight: `calc(100vh - ${pos.y + 12}px)`, minWidth: 420, minHeight: 240, resize: 'both' }} role="dialog" aria-label={t('Edit {{title}}', { title: def.title })} data-testid="editor">
      <div
        className="flex shrink-0 cursor-grab touch-none items-center gap-2.5 px-3.5 py-2 text-white select-none active:cursor-grabbing" style={{ background: color }} data-testid="editor-handle" data-tip-none
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button, a, input')) return; grab.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (grab.current) setPos(clamp(e.clientX - grab.current.dx, e.clientY - grab.current.dy)); }}
        onPointerUp={() => (grab.current = null)}
      >
        <Icon name="GripVertical" size={14} color="#ffffffaa" className="-mr-1 shrink-0" />
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/20"><Icon name={def.icon} size={16} color="#fff" /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] leading-tight font-semibold">{def.title}{translating && ` · ${t('{{lang}} translation', { lang })}`} <span className="ml-1 font-mono text-[11px] font-normal text-white/75">#{id}</span></div>
          <div className="truncate text-[11.5px] text-white/85">{def.about.split('. ')[0]}.</div>
        </div>
        {!translating && <button className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[12px] font-semibold hover:bg-white/90" style={{ color }} onClick={askAi} data-tip={t('Opens the assistant on the side, already on this step')} data-testid="ask-ai"><Icon name="Sparkles" size={12} />{t('Ask AI')}</button>}
        {!translating && (
          <div className="relative shrink-0" ref={typeBtn}>
            <button className="rounded-lg bg-white/15 px-2 py-1 text-[12px] font-medium hover:bg-white/25" onClick={() => setPicking(!picking)} data-testid="type-switch">{t('Change type')}</button>
            <Drop anchor={typeBtn} open={picking} onClose={() => setPicking(false)} align="right" width={288} className="flex !max-h-96 flex-col p-2 text-ink">
              <NodePicker autoFocus dense onPick={(t) => { const keep: C = {}; for (const k of ['text', 'rules', 'resultName', 'collections']) if (config[k] !== undefined) keep[k] = config[k]; setType(t); setConfig({ ...structuredClone(DEFS[t].defaults || {}), ...keep }); setPicking(false); }} />
            </Drop>
          </div>
        )}
        {canPreview && <button className={`shrink-0 rounded-lg p-1.5 hover:bg-white/20 ${showPrev ? 'bg-white/25' : ''}`} onClick={() => setShowPrev(!showPrev)} aria-pressed={showPrev} aria-label={t('What the contact sees')} data-tip={showPrev ? t('Hide what the contact sees') : t('Show what the contact sees')} data-testid="preview-toggle"><Icon name="Smartphone" size={15} color="#fff" /></button>}
        <a className="shrink-0 rounded-lg p-1.5 hover:bg-white/20" href={docsUrl(type)} target="_blank" rel="noreferrer" aria-label={t('Documentation')} data-tip={t('Docs: {{title}}', { title: def.title })}><Icon name="BookOpen" size={15} color="#fff" /></a>
        <button className="shrink-0 rounded-lg p-1.5 hover:bg-white/20" onClick={cancel} aria-label={t('Close without saving')}><Icon name="X" size={17} color="#fff" /></button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div ref={body} className="min-w-0 flex-1 overflow-auto px-4 pt-4 pb-1" data-testid="node-form">
          {translating ? <TranslateForm nodeId={id} lang={lang} /> : (
            <>
              {main.map(one)}
              {extras.length > 0 && <div className="mb-4 rounded-xl border border-line px-3 pb-1"><Fold title={t('More options ({{n}})', { n: extras.length })} open={extrasOpen} testid="more-options"><div className="pt-1">{extras.map(one)}</div></Fold><div className="h-2" /></div>}
              <a className="mb-3 inline-flex items-center gap-1 text-[12px] text-mute hover:text-brand" href={docsUrl(type)} target="_blank" rel="noreferrer" data-testid="docs-link"><Icon name="BookOpen" size={12} />{t('How “{{title}}” works, in the docs', { title: def.title })}<Icon name="ExternalLink" size={11} /></a>
            </>
          )}
        </div>
        {hasPreview && (
          <div className="w-[240px] shrink-0 overflow-auto border-l border-line bg-page p-3">
            <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-mute uppercase">{t('What the contact sees')}</div>
            <PreviewAs className="mb-2" />
            <Preview type={type} c={config} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line bg-white py-2.5 pr-5 pl-3.5">
        {translating ? (
          <><span className="flex-1 text-[12.5px] text-mute">{t('Translations are saved as you type.')}</span><Button size="sm" onPress={close}>{t('Done')}</Button></>
        ) : (
          <>
            <div className="min-w-[140px] flex-1 text-[12.5px]">
              {problems.length ? <span className="flex items-center gap-1.5 text-amber"><Icon name="TriangleAlert" size={14} className="shrink-0" /><span className="line-clamp-2"><b>{t('To finish:')}</b> {problems.join(' ')}</span></span> : notes.length ? <span className="flex items-center gap-1.5 text-amber" data-testid="editor-notes"><Icon name="CircleAlert" size={14} className="shrink-0" /><span className="line-clamp-2">{notes.join(' ')}</span></span> : <span className="flex items-center gap-1.5 text-brand"><Icon name="CircleCheck" size={14} />{t('Everything needed is filled in.')}</span>}
            </div>
            <Button size="sm" variant="tertiary" onPress={cancel} data-testid="editor-cancel">{isNew ? t('Discard step') : dirty ? t('Discard changes') : t('Close')}</Button>
            {problems.length > 0 && <Button size="sm" variant="outline" onPress={save} data-testid="editor-save-draft">{t('Save as incomplete')}</Button>}
            <Button size="sm" isDisabled={problems.length > 0} onPress={save} data-testid="editor-save"><Icon name="Check" size={15} />{t('Save step')}</Button>
          </>
        )}
      </div>
    </div>
    </SavedInfoScope.Provider>
  );
}

export type { Assets };
