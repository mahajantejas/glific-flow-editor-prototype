// Thin wrappers over HeroUI so the rest of the app stays terse.
import { Button, Checkbox, Chip, ListBox, Modal, Select, Tabs } from '@heroui/react';
import { t } from 'i18next';
import * as Icons from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { DEF_LIST, DEFS, FAMILIES, nextSteps, nodeColor } from '../../common/StepRegistry';

export { Button, Chip };

export function Icon({ name, size = 16, className, color }: { name: string; size?: number; className?: string; color?: string }) {
  const C = (Icons as any)[name] || Icons.Circle;
  return <C size={size} className={className} color={color} strokeWidth={1.9} />;
}

export function NodeIcon({ type, size = 26 }: { type: string; size?: number }) {
  const d = DEFS[type];
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-md" style={{ width: size, height: size, background: nodeColor(type) }}>
      <Icon name={d.icon} size={size * 0.6} color="#fff" />
    </span>
  );
}

type Opt = string | { id: string; label: string };
const oid = (o: Opt) => (typeof o === 'string' ? o : o.id);
const olabel = (o: Opt) => (typeof o === 'string' ? o : o.label);

export function Sel({ value, onChange, options, placeholder, className, disabled }: { value: string; onChange: (v: string) => void; options: Opt[]; placeholder?: string; className?: string; disabled?: boolean }) {
  return (
    <Select
      aria-label={placeholder || t('Select')}
      className={className ?? 'w-full'}
      fullWidth
      isDisabled={disabled}
      placeholder={placeholder || t('Select')}
      value={value || null}
      onChange={(k) => onChange(k == null ? '' : String(k))}
    >
      <Select.Trigger className="min-h-0 py-1.5 text-[13px]">
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={oid(o)} id={oid(o)} textValue={olabel(o)} className="text-[13px]">
              {olabel(o)}
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <Checkbox isSelected={!!checked} onChange={onChange}>
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        <span className="text-[13px]">{children}</span>
      </Checkbox.Content>
    </Checkbox>
  );
}

export function TabBar({ tabs, value, onChange, marks }: { tabs: string[]; value: string; onChange: (t: string) => void; marks?: Record<string, boolean> }) {
  return (
    <Tabs selectedKey={value} onSelectionChange={(k) => onChange(String(k))} variant="secondary" className="w-full">
      <Tabs.ListContainer>
        <Tabs.List aria-label={t('Sections')}>
          {tabs.map((t) => (
            <Tabs.Tab key={t} id={t} className="text-[12.5px]">
              {t}
              {marks?.[t] ? ' ✓' : ''}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Modal isOpen={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className={wide ? 'sm:max-w-[720px]' : 'sm:max-w-[520px]'}>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{title}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="max-h-[70vh] overflow-auto p-1">{children}</Modal.Body>
            {footer && <Modal.Footer>{footer}</Modal.Footer>}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export function Row({ label, help, children }: { label?: string; help?: string; children?: ReactNode }) {
  return (
    <div className="mb-3">
      {label && <label className="lbl">{label}</label>}
      {children}
      {help && <div className="hlp">{help}</div>}
    </div>
  );
}

/** Searchable list of the 26 node types, grouped Send / Wait / Branch / Act. Search also matches the old editor's wording. */
export function NodePicker({ onPick, autoFocus, draggable, dense, after }: { onPick: (type: string) => void; autoFocus?: boolean; draggable?: boolean; dense?: boolean; after?: string | null }) {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const hits = useMemo(() => {
    const s = q.toLowerCase();
    return DEF_LIST.filter((d) => !s || (d.title + ' ' + d.pick + ' ' + (d.sub || '') + ' ' + (d.fn ? 'webhook function ai' : '')).toLowerCase().includes(s));
  }, [q]);
  return (
    <div className="flex min-h-0 flex-col">
      <input
        ref={ref}
        className="fld mb-2"
        placeholder={t('Search steps…')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && hits[0] && onPick(hits[0].type)}
      />
      <div className="min-h-0 flex-1 overflow-auto pr-1">
        {!q && nextSteps(after).length > 0 && (
          <div className="mb-2 rounded-lg bg-hover p-1.5" data-testid="next-hints">
            <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-brand"><Icon name="Lightbulb" size={11} />{t('Usually next after {{title}}', { title: DEFS[after!].title })}</div>
            {nextSteps(after).map((t) => (
              <button key={t} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white" draggable={draggable} onDragStart={(e) => e.dataTransfer.setData('node-type', t)} onClick={() => onPick(t)} data-testid={`next-${t}`}>
                <NodeIcon type={t} size={22} /><span className="text-[13px]">{DEFS[t].title}</span>
              </button>
            ))}
          </div>
        )}
        {FAMILIES.map((fam) => {
          const items = hits.filter((d) => d.family === fam.id);
          if (!items.length) return null;
          let lastSub = '';
          return (
            <div key={fam.id} className="mb-2">
              <div className="mb-1 text-[11px] font-semibold tracking-wide uppercase" style={{ color: fam.color }}>
                {fam.label}
              </div>
              {items.map((d) => {
                const showSub = d.sub && d.sub !== lastSub;
                lastSub = d.sub || lastSub;
                return (
                  <div key={d.type}>
                    {showSub && <div className="mt-1.5 mb-0.5 pl-1 text-[10px] tracking-wider text-mute uppercase">{d.sub}</div>}
                    <button
                      className={`flex w-full items-center gap-2 rounded-lg px-1.5 text-left hover:bg-hover ${dense ? 'py-1' : 'py-1.5'}`}
                      draggable={draggable}
                      onDragStart={(e) => e.dataTransfer.setData('node-type', d.type)}
                      onClick={() => onPick(d.type)}
                      data-testid={`pick-${d.type}`}
                    >
                      <NodeIcon type={d.type} size={24} />
                      <span className="text-[13px]">{d.title}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
        {!hits.length && <div className="p-2 text-xs text-mute">{t('No step matches “{{q}}”.', { q })}</div>}
      </div>
    </div>
  );
}

/** Small anchored popup. */
export function Pop({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', h));
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className={`pop absolute z-50 rounded-xl border border-line bg-white p-2 shadow-xl ${className || ''}`}>
      {children}
    </div>
  );
}

/** A dropdown attached to an element but drawn on top of the whole page, so a small or scrolling container never cuts it off. */
export function Drop({ anchor, open, onClose, children, className, align = 'left', width, height }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose?: () => void; children: ReactNode; className?: string; align?: 'left' | 'right' | 'center'; width?: number; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => !!t && (ref.current?.contains(t as Node) || anchor.current?.contains(t as Node));
    const down = (e: MouseEvent) => { if (!inside(e.target)) onClose?.(); };
    const move = (e: Event) => { if (!ref.current?.contains(e.target as Node)) tick((n) => n + 1); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && ref.current?.contains(e.target as Node)) { e.stopPropagation(); onClose?.(); } };
    tick((n) => n + 1);
    // follow the anchor when it moves by itself, e.g. the canvas pans to the step that was just selected
    let at = '';
    const follow = () => { const r = anchor.current?.getBoundingClientRect(); const now = r ? `${Math.round(r.left)},${Math.round(r.top)}` : ''; if (now !== at) { at = now; tick((n) => n + 1); } };
    const timer = setInterval(follow, 80);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    return () => { clearInterval(timer); document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); window.removeEventListener('scroll', move, true); window.removeEventListener('resize', move); };
  }, [open]); // eslint-disable-line
  if (!open || !anchor.current) return null;
  const r = anchor.current.getBoundingClientRect();
  const w = width ?? r.width;
  const room = window.innerHeight - r.bottom - 12;
  const above = r.top - 12;
  const up = room < Math.min(height ?? 160, 280) && above > room; // not enough space below: open upwards
  const fit = height ? { height: Math.min(height, Math.max(up ? above : room, 140)) } : {}; // a fixed-height menu shrinks to the space there is
  const x = align === 'left' ? r.left : align === 'right' ? r.right - w : r.left + r.width / 2 - w / 2;
  return createPortal(
    <div ref={ref} className={`pop fixed z-[3000] overflow-auto rounded-lg border border-line bg-white shadow-xl ${className || ''}`}
      style={{ left: Math.max(8, Math.min(x, window.innerWidth - w - 8)), width: w, ...fit, ...(up ? { bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 16 } : { top: r.bottom + 4, maxHeight: Math.max(140, room) }) }}>
      {children}
    </div>,
    document.body,
  );
}
