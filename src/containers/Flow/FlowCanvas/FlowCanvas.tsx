// Node-and-wire canvas: palette, traceable connections, minimap, auto-layout, copy/paste and AI ghost nodes.
import { applyNodeChanges, Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, MarkerType, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider, SelectionMode, useReactFlow, useViewport, type Edge, type EdgeProps, type Node } from '@xyflow/react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from 'i18next';
import { behindOf, langCode, langsStarted, layout } from '../../../common/FlowEngine';
import { canEdit, nodeOf, uid, useStore, type FlowNode } from '../../../store/FlowStore';
import { changedSteps } from '../../../services/Journey';
import { DEFS, msgType, nextSteps, nodeColor } from '../../../common/StepRegistry';
import { editorBridge } from '../FlowAssistant/FlowAssistant';
import { VarChip } from '../NodeEditor/NodeEditor';
import { Drop, Icon, NodePicker } from '../../../components/UI/UI';
import { SavedInfoText } from '../../../components/UI/SavedInfo';
import { DeleteUsedStep } from './DeleteUsedStep';

const CLIP = 'glific-flow-clipboard';
const clipCount = () => { try { return (JSON.parse(localStorage.getItem(CLIP) || '[]') as any[]).length; } catch { return 0; } };

/** Add a step directly under another one and connect it, so a flow can be built by stacking steps top to bottom. */
export function attachBelow(type: string, fromId?: string | null, exitId?: string, height = 150) {
  const st = useStore.getState();
  const f = st.flow;
  const from = f.nodes.find((n) => n.id === fromId);
  if (!from) {
    const last = f.nodes[f.nodes.length - 1];
    return st.addNode(type, last?.x ?? 200, (last?.y ?? -120) + 200);
  }
  const exit = from.exits.find((e) => e.id === exitId) || from.exits.find((e) => !e.to);
  const i = exit ? from.exits.indexOf(exit) : 0;
  let x = from.x + Math.round((i - (from.exits.length - 1) / 2) * 300);
  const y = from.y + height + 80;
  while (f.nodes.some((n) => Math.abs(n.x - x) < 250 && Math.abs(n.y - y) < 110)) x += 300;
  const id = st.addNode(type, x, y, undefined, exit ? { from: from.id, exit: exit.id } : undefined);
  st.select(id, true);
  return id;
}

export function AiBar({ node }: { node: FlowNode }) {
  const resolve = useStore((s) => s.resolveAi);
  if (!node.ai) return null;
  const k = node.ai.kind;
  return (
    <div className={`flex items-center gap-1.5 rounded-t-[10px] px-2 py-1 text-[11px] font-medium ${k === 'added' ? 'bg-hover text-brand' : k === 'changed' ? 'bg-amber/10 text-amber' : 'bg-red/10 text-red'}`}>
      <Icon name="Sparkles" size={11} />
      <span className="flex-1">{k === 'added' ? t('AI added this') : k === 'changed' ? t('AI changed this') : t('AI suggests removing')}</span>
      <button className="ai-btn nodrag !py-0" onClick={(e) => { e.stopPropagation(); resolve(node.id, true); }} data-testid="ai-keep">{t('Keep')}</button>
      <button className="ai-btn nodrag !py-0" onClick={(e) => { e.stopPropagation(); resolve(node.id, false); }} data-testid="ai-discard">{t('Discard')}</button>
    </div>
  );
}

function copySteps(ids: string[]) {
  const f = useStore.getState().flow;
  const nodes = f.nodes.filter((n) => ids.includes(n.id));
  try { if (nodes.length) localStorage.setItem(CLIP, JSON.stringify(nodes)); } catch { /* storage blocked: copy works within this tab only */ }
  window.dispatchEvent(new CustomEvent('flow-clip', { detail: nodes.length }));
}

/** The + under an unconnected exit. Its menu is drawn over the whole page, so it always fits on screen. Once the step is saved, it also names what usually comes next. */
function AddNext({ open, setOpen, after, tip, hint, onPick }: { open: boolean; setOpen: (o: boolean) => void; after: string; tip: string; hint: boolean; onPick: (t: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const next = nextSteps(after)[0];
  return (
    <>
      <button ref={btn}
        className="nodrag absolute top-full left-1/2 mt-3.5 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-brand bg-white text-[14px] leading-none text-brand shadow-sm hover:bg-brand hover:text-white"
        onClick={(ev) => { ev.stopPropagation(); setOpen(!open); }} data-tip={tip} aria-label={t('Add the next step')} data-testid="add-next"
      >+</button>
      {hint && next && !open && (
        <button className="nodrag absolute top-full left-1/2 mt-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-dashed border-line bg-white/90 px-2 py-0.5 text-[10.5px] whitespace-nowrap text-mute hover:border-brand hover:text-brand"
          onClick={(ev) => { ev.stopPropagation(); onPick(next); }} data-tip={t('Add “{{title}}” here', { title: DEFS[next].title })} data-testid="next-hint"><Icon name="Lightbulb" size={10} />{t('Usually next: {{title}}', { title: DEFS[next].title })}</button>
      )}
      <Drop anchor={btn} open={open} onClose={() => setOpen(false)} align="center" width={264} height={380} className="flex flex-col p-2 text-left">
        <NodePicker autoFocus dense after={after} onPick={onPick} />
      </Drop>
    </>
  );
}

const StepNode = memo(function StepNode({ id, selected }: { id: string; selected?: boolean }) {
  const node = useStore((s) => nodeOf(s.flow, id));
  const isStart = useStore((s) => s.flow.startId === id);
  const remove = useStore((s) => s.requestRemove);
  const assets = useStore((s) => s.assets);
  const [adding, setAdding] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const beingAdded = useStore((s) => s.editing?.id === id && !!s.editing.isNew); // not saved yet
  // why the step is outlined, said in words as well as colour
  const mark = useStore((s) => (s.highlight?.stepIds.includes(id) ? s.highlight.level : null));
  const changed = useStore((s) => changedSteps(s).has(id));
  // languages whose translation of this step is behind the draft: all of them on the default tab, only the one being shown otherwise.
  // Kept as one string so the step is redrawn only when it changes.
  const behind = useStore((s) => (s.lang === 'base' ? langsStarted(s.flow) : [s.lang]).map((l) => { const b = behindOf(s.flow, l, id); return b.missing + b.stale ? `${l}:${b.missing}:${b.stale}` : ''; }).filter(Boolean).join('|'));
  const viewing = useStore((s) => s.lang);
  if (!node) return null;
  // a message with buttons shows as an interactive message, however it was created
  const vt = node.type === 'send_msg' || node.type === 'send_interactive_msg' ? msgType(node.config) : node.type;
  const d = DEFS[vt];
  const color = nodeColor(vt);
  const problems = d.check?.(node.config) || [];
  const ai = node.ai?.kind;
  // what this step saves, shown on the node so it can be copied without opening it
  const vars = (d.output?.(node.config, assets).vars || []).filter(([v]) => !v.includes('<') && !v.endsWith('.category'));
  return (
    <div
      ref={box}
      className={`group w-[260px] rounded-xl bg-white shadow-sm transition-shadow hover:shadow-md ${ai === 'added' ? 'border-2 border-dashed border-brand/60 opacity-90' : ai === 'removed' ? 'border-2 border-dashed border-red/60 opacity-60' : ai === 'changed' ? 'border-2 border-dashed border-amber/70' : 'border'} ${selected ? 'ring-[3px]' : ''}`}
      style={{ borderColor: ai ? undefined : color + '88', ['--tw-ring-color' as any]: color }}
      data-testid={`node-${node.type}`}
    >
      <Handle type="target" position={Position.Top} />
      {isStart && <div className="absolute -top-7 left-0 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold tracking-wider text-white">{t('FLOW START')}</div>}
      {(mark || changed) && (
        <div className="absolute -top-7 right-0 flex gap-1" data-testid="node-marks">
          {mark && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-white ${mark === 'must_fix' ? 'bg-[#b42318]' : 'bg-[#b45309]'}`}>{mark === 'must_fix' ? t('Must fix') : t('Worth a look')}</span>}
          {changed && <span className="rounded-full bg-[#b45309] px-2 py-0.5 text-[10.5px] font-semibold text-white" data-testid="changed-label">{t('Changed')}</span>}
        </div>
      )}
      <AiBar node={node} />
      <div className={`flex items-center gap-2 px-2.5 py-1.5 text-white ${ai ? '' : 'rounded-t-[11px]'}`} style={{ background: color }}>
        <Icon name={d.icon} size={16} color="#fff" />
        <div className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{d.title}</div>
        <button className="nodrag shrink-0 rounded bg-white/20 px-1 font-mono text-[10px] leading-[15px] hover:bg-white/35" onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(id).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1100); }} data-tip={copied ? t('Copied') : t('Step ID · click to copy')} aria-label={t('Step ID {{id}}, click to copy', { id })} data-testid="node-id">#{id}</button>
        <span className="nodrag hidden gap-0.5 group-hover:flex">
          <button className="rounded p-0.5 hover:bg-white/25" onClick={(e) => { e.stopPropagation(); copySteps([id]); }} data-tip={t('Copy step')} aria-label={t('Copy step')}><Icon name="Copy" size={13} color="#fff" /></button>
          <button className="rounded p-0.5 hover:bg-white/25" onClick={(e) => { e.stopPropagation(); remove(id); }} data-tip={t('Delete step')} aria-label={t('Delete step')}><Icon name="Trash2" size={13} color="#fff" /></button>
        </span>
      </div>
      <div className="px-2.5 pt-2 pb-2 text-[12.5px] leading-snug break-words text-ink/90"><SavedInfoText text={d.summary(node.config)} small /></div>
      {vars.length > 0 && <div className="mx-2.5 mb-2 flex flex-wrap items-center gap-1" data-testid="node-vars">{vars.slice(0, 2).map(([v, tip]) => <VarChip key={v} v={v} tip={tip} small />)}{vars.length > 2 && <span className="text-[10.5px] text-mute">+{vars.length - 2}</span>}</div>}
      {behind && (
        <div className="mx-2.5 mb-2 flex flex-wrap items-center gap-1 text-[10.5px] text-[#92400e]" data-testid="node-langs">
          <Icon name="Languages" size={11} />
          {behind.split('|').map((x) => {
            const [l, missing, stale] = x.split(':');
            const why = [+missing ? t('{{n}} not translated', { n: missing }) : '', +stale ? t('{{n}} out of date', { n: stale }) : ''].filter(Boolean).join(', ');
            return (
              <button key={l} className="nodrag rounded border border-amber/50 bg-amber/10 px-1 leading-[15px] font-semibold hover:bg-amber/25" onClick={(e) => { e.stopPropagation(); const st = useStore.getState(); useStore.setState({ lang: l, selectedId: id, editing: canEdit(st) ? { id } : null, highlight: null }); }}
                data-tip={t('{{lang}} is behind the draft here: {{why}}. Click to translate.', { lang: l, why })} aria-label={t('{{lang}} is behind the draft here: {{why}}. Click to translate.', { lang: l, why })} data-testid={`node-lang-${l}`}>{viewing === 'base' ? langCode(l) : why}</button>
            );
          })}
        </div>
      )}
      {problems.length > 0 && <div className="mx-2.5 mb-2 flex items-center gap-1 rounded-md bg-amber/15 px-1.5 py-0.5 text-[11px] font-medium text-amber"><Icon name="TriangleAlert" size={11} />{t('Not finished: {{problem}}', { problem: problems[0] })}</div>}
      <div className="flex border-t border-line">
        {node.exits.map((e) => (
          <div key={e.id} className="relative min-w-0 flex-1 border-r border-line px-1 py-1 text-center text-[11px] last:border-r-0">
            <div className={`flex items-center justify-center gap-0.5 ${e.to ? 'text-ink/70' : 'font-medium text-amber'}`}>
              <span className="truncate">{node.exits.length > 1 || e.name !== 'Next' ? e.name : e.to ? t('then') : t('not connected')}</span>
            </div>
            <Handle type="source" id={e.id} position={Position.Bottom} className={e.to ? '' : 'unlinked'} />
            {!e.to && !node.ai && (
              <AddNext open={adding === e.id} setOpen={(o) => { if (o) useStore.getState().select(id, true); setAdding(o ? e.id : null); }} after={vt} tip={node.exits.length > 1 ? t('Add a step for “{{name}}”', { name: e.name }) : t('Add the next step')}
                hint={node.exits.length === 1 && !beingAdded && !problems.length} onPick={(t) => { setAdding(null); attachBelow(t, id, e.id, box.current?.offsetHeight); }} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

function StickyNode({ id }: { id: string }) {
  const s = useStore((st) => st.flow.stickies.find((x) => x.id === id));
  const commit = useStore((st) => st.commit);
  if (!s) return null;
  const set = (p: any) => commit('Edited note', (f) => void Object.assign(f.stickies.find((x) => x.id === id)!, p));
  return (
    <div className="w-[190px] rounded-lg bg-yellow-100 p-2 shadow-sm ring-1 ring-yellow-300">
      <div className="flex">
        <input className="nodrag w-full bg-transparent text-[12.5px] font-semibold outline-none" value={s.title} onChange={(e) => set({ title: e.target.value })} />
        <button className="nodrag text-mute" onClick={() => commit('Deleted note', (f) => void (f.stickies = f.stickies.filter((x) => x.id !== id)))} aria-label={t('Delete note')}>×</button>
      </div>
      <textarea className="nodrag w-full resize-none bg-transparent text-[12px] outline-none" rows={3} value={s.body} onChange={(e) => set({ body: e.target.value })} />
    </div>
  );
}

// Two levels only: point at a line to see which two steps it joins, click it to keep it selected and remove it.
const EDGE = { idle: '#7f9c8f', hover: '#119656', picked: '#073f24' } as const;
type EdgeState = keyof typeof EDGE;

function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd }: EdgeProps) {
  const d = data as { state: EdgeState; label: string; from: string; to: string; source: string; exit: string };
  const [path, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.35 });
  const on = d.state !== 'idle';
  return (
    <>
      {on && <path d={path} fill="none" stroke={EDGE[d.state]} strokeOpacity={0.18} strokeWidth={11} strokeLinecap="round" />}
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={28} style={{ stroke: EDGE[d.state], strokeWidth: on ? 3.2 : 1.8, cursor: 'pointer', transition: 'stroke .12s' }} />
      {d.state === 'picked' && (
        <EdgeLabelRenderer>
          <button className="nodrag nopan pointer-events-auto absolute flex h-6 w-6 items-center justify-center rounded-full border border-red/40 bg-white text-red shadow-sm hover:bg-red hover:text-white" style={{ transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)`, zIndex: 1000 }} onClick={(e) => { e.stopPropagation(); useStore.getState().connect(d.source, d.exit, null); }} data-tip={t('Remove (or press Delete)')} aria-label={t('Remove the connection from {{from}} to {{to}}', { from: d.from, to: d.to })} data-testid="edge-remove"><Icon name="Trash2" size={12} /></button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { step: StepNode, sticky: StickyNode };
const edgeTypes = { flow: FlowEdge };

function Inner() {
  const flow = useStore((s) => s.flow);
  const selectedId = useStore((s) => s.selectedId);
  const focusTick = useStore((s) => s.focusTick);
  const { select, addNode, connect, requestRemove: removeNode, commit, undo, redo, paste } = useStore.getState();
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const [pickedEdge, setPickedEdge] = useState<string | null>(null); // clicked: stays highlighted until removed or deselected
  const [multi, setMulti] = useState<string[]>([]);
  const editingId = useStore((s) => s.editing?.id);
  const side = useStore((s) => s.side);
  const highlight = useStore((s) => s.highlight);
  const editable = useStore(canEdit);
  const changed = useStore((s) => changedSteps(s));
  const [quick, setQuick] = useState<{ x: number; y: number; fx: number; fy: number; from?: string; exit?: string } | null>(null);
  const quickAt = useRef<HTMLSpanElement>(null);
  const addBtn = useRef<HTMLDivElement>(null);
  const [clip, setClip] = useState(clipCount);
  const [toast, setToast] = useState('');
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNodes((prev) => {
      const m = new Map(prev.map((n) => [n.id, n]));
      return [
        ...flow.nodes.map((n) => ({ ...(m.get(n.id) || {}), id: n.id, type: 'step', position: { x: n.x, y: n.y }, data: {}, className: highlight?.stepIds.includes(n.id) ? `mark-${highlight.level}` : changed.has(n.id) ? 'mark-changed' : '' })),
        ...flow.stickies.map((s) => ({ ...(m.get(s.id) || {}), id: s.id, type: 'sticky', position: { x: s.x, y: s.y }, data: {} })),
      ] as Node[];
    });
  }, [flow, highlight, changed]);
  useEffect(() => {
    setNodes((ns) => ns.map((n) => (!!n.selected === (n.id === selectedId) ? n : { ...n, selected: n.id === selectedId })));
  }, [selectedId]); // not on every flow change, so a group selection survives being moved

  // must keep one identity: React Flow calls the handler again whenever it changes
  const onSel = useCallback(({ nodes: sel }: { nodes: Node[] }) => {
    const ids = sel.filter((n) => n.type === 'step').map((n) => n.id);
    setMulti((m) => (m.length === ids.length && m.every((x, i) => x === ids[i]) ? m : ids));
  }, []);
  const edges: Edge[] = useMemo(
    () =>
      flow.nodes.flatMap((n) =>
        n.exits.filter((e) => e.to && flow.nodes.some((x) => x.id === e.to)).map((e) => {
          const id = `${n.id}-${e.id}`;
          const state: EdgeState = pickedEdge === id ? 'picked' : hoverEdge === id ? 'hover' : 'idle';
          const t = nodeOf(flow, e.to)!;
          return {
            id, source: n.id, sourceHandle: e.id, target: e.to!, type: 'flow', reconnectable: true,
            zIndex: state === 'idle' ? 0 : 10,
            markerEnd: { type: MarkerType.ArrowClosed, color: EDGE[state], width: 16, height: 16 },
            data: { state, label: n.exits.length > 1 ? e.name : '', from: DEFS[n.type].title, to: DEFS[t.type].title, source: n.id, exit: e.id },
          } as Edge;
        }),
      ),
    [flow, hoverEdge, pickedEdge],
  );
  // the two steps a highlighted line joins get an outline, so it is clear what it connects
  const shown = useMemo(() => {
    const hot = edges.find((e) => e.id === (hoverEdge || pickedEdge)) || edges.find((e) => e.id === pickedEdge);
    const both = [hoverEdge, pickedEdge].flatMap((id) => { const e = edges.find((x) => x.id === id); return e ? [e.source, e.target] : []; });
    return hot ? nodes.map((n) => (both.includes(n.id) ? { ...n, className: 'edge-end' } : n)) : nodes;
  }, [nodes, edges, hoverEdge, pickedEdge]);

  /** Bring a step into view. With the step editor open, aim for the part of the canvas it does not cover. */
  const centreOn = (n: FlowNode, zoom = rf.getZoom()) => {
    const r = wrap.current?.getBoundingClientRect();
    const ed = document.querySelector<HTMLElement>('[data-testid=editor]')?.getBoundingClientRect();
    let shift = 0;
    if (r && ed) {
      const freeL = Math.max(0, Math.min(ed.left, r.right) - r.left); // canvas left of the editor
      const freeR = Math.max(0, r.right - Math.max(ed.right, r.left));
      if (freeL >= 200 && freeL >= freeR) shift = r.width / 2 - freeL / 2;
      else if (freeR >= 200) shift = -(r.width / 2 - freeR / 2);
    }
    rf.setCenter(n.x + 130 + shift / zoom, n.y + 110, { zoom, duration: 350 });
  };
  useEffect(() => {
    const n = nodeOf(useStore.getState().flow, useStore.getState().selectedId);
    if (n && focusTick) centreOn(n, Math.max(rf.getZoom(), 0.8));
  }, [focusTick]); // eslint-disable-line
  // opening a step keeps it visible beside the editor, so you can see what comes before and after
  useEffect(() => {
    if (!editingId) return;
    const t = setTimeout(() => { const n = nodeOf(useStore.getState().flow, editingId); if (n) centreOn(n, Math.max(rf.getZoom(), 0.6)); }, 60);
    return () => clearTimeout(t);
  }, [editingId, side]); // eslint-disable-line
  // a different flow was loaded or imported: show all of it
  useEffect(() => { const t = setTimeout(() => { if (rf.getNodes().every((n) => n.measured?.width)) rf.fitView({ padding: 0.2, maxZoom: 1 }); }, 350); return () => clearTimeout(t); }, [flow.id]); // eslint-disable-line

  const tidy = useCallback(() => {
    const pos = layout(useStore.getState().flow);
    commit('Tidied layout', (f) => f.nodes.forEach((n) => Object.assign(n, pos[n.id])));
    setTimeout(() => rf.fitView({ duration: 350, padding: 0.2 }), 60);
  }, [commit, rf]);

  const addSticky = (x: number, y: number) => commit('Added note', (f) => void f.stickies.push({ id: 'st' + uid(), x, y, title: 'New Note', body: '', color: 'yellow' }));
  const [adding, setAdding] = useState(false);
  const centre = () => {
    const r = wrap.current!.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: r.left + r.width / 2 - 130, y: r.top + r.height / 2 - 80 });
  };
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2600); };
  const doCopy = () => {
    const ids = rf.getNodes().filter((n) => n.selected && n.type === 'step').map((n) => n.id);
    if (!ids.length) return say(t('Select a step first. Drag across the canvas to select several.'));
    copySteps(ids);
  };
  const doPaste = () => {
    try {
      const c = centre();
      try { paste(JSON.parse(localStorage.getItem(CLIP) || '[]'), c.x, c.y); } catch { /* nothing to paste */ }
    } catch { /* empty clipboard */ }
  };
  useEffect(() => {
    const onClip = (e: any) => { setClip(clipCount()); say(e.detail > 1 ? t('Copied {{n}} steps. Paste here, or open another flow and paste there.', { n: e.detail }) : t('Copied {{n}} step. Paste here, or open another flow and paste there.', { n: e.detail })); };
    const key = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && pickedEdge) {
        const ed = edges.find((x) => x.id === pickedEdge);
        if (ed) connect(ed.source, ed.sourceHandle!, null);
        return setPickedEdge(null);
      }
      if (useStore.getState().editing || !(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'c') doCopy();
      if (e.key.toLowerCase() === 'v') doPaste();
    };
    window.addEventListener('flow-clip', onClip);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('flow-clip', onClip); window.removeEventListener('keydown', key); };
  }); // eslint-disable-line

  return (
    <div
      ref={wrap}
      className="relative h-full w-full"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const t = e.dataTransfer.getData('node-type');
        if (!t) return;
        const target = (e.target as HTMLElement).closest('.react-flow__node')?.getAttribute('data-id');
        if (target && nodeOf(useStore.getState().flow, target)) return void attachBelow(t, target);
        const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
        addNode(t, p.x - 130, p.y - 30);
      }}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).classList.contains('react-flow__pane')) return;
        const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
        addSticky(p.x, p.y);
      }}
    >
      <ReactFlow
        nodes={shown}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        nodesDraggable={editable}
        nodesConnectable={editable}
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.15}
        // trackpad: two fingers move the canvas, pinch (or ⌘/Ctrl + scroll) zooms
        panOnScroll
        // dragging on empty canvas draws a box that selects every step it touches; Space + drag (or the middle button) moves the canvas
        selectionOnDrag
        selectionMode={SelectionMode.Partial}
        panOnDrag={[1, 2]}
        multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
        onSelectionChange={onSel}
        onEdgeClick={(_, e) => setPickedEdge((p) => (p === e.id ? null : e.id))}
        zoomOnScroll={false}
        zoomOnPinch
        zoomOnDoubleClick={false}
        connectionRadius={70}
        connectionLineStyle={{ stroke: '#119656', strokeWidth: 3, strokeDasharray: '6 5' }}
        deleteKeyCode={['Backspace', 'Delete']}
        onNodesChange={(ch) => setNodes((ns) => applyNodeChanges(ch.filter((c) => c.type !== 'remove'), ns))}
        onNodeClick={(ev, n) => {
          if (n.type !== 'step' || ev.shiftKey || ev.metaKey || ev.ctrlKey) return; // modifier + click adds to the selection
          const st = useStore.getState();
          if (st.editing && st.editing.id !== n.id && editorBridge.dirty) return say(t('Save or discard the step you have open first.'));
          setPickedEdge(null);
          useStore.setState({ selectedId: n.id, editing: canEdit(st) ? { id: n.id } : null, highlight: null });
        }}
        onEdgeMouseEnter={(_, e) => setHoverEdge(e.id)}
        onEdgeMouseLeave={() => setHoverEdge(null)}
        onPaneClick={() => { select(null); setQuick(null); setPickedEdge(null); }}
        onNodeDragStop={(_, __, dragged) =>
          commit('Moved steps', (f) => {
            for (const d of dragged) {
              const t = f.nodes.find((n) => n.id === d.id) || f.stickies.find((s) => s.id === d.id);
              if (t) Object.assign(t, { x: Math.round(d.position.x), y: Math.round(d.position.y) });
            }
          })
        }
        onNodesDelete={(ns) => ns.forEach((n) => (n.type === 'step' ? removeNode(n.id) : commit('Deleted note', (f) => void (f.stickies = f.stickies.filter((s) => s.id !== n.id)))))}
        onConnect={(c) => { if (c.sourceHandle) connect(c.source, c.sourceHandle, c.target); }}
        onReconnect={(old, c) => {
          if (!c.sourceHandle) return;
          if (old.source !== c.source || old.sourceHandle !== c.sourceHandle) connect(old.source, old.sourceHandle!, null);
          connect(c.source, c.sourceHandle, c.target);
        }}
        onConnectEnd={(ev, st: any) => {
          if (st.isValid || !st.fromNode || !st.fromHandle?.id || st.fromHandle.type !== 'source') return;
          const p = 'changedTouches' in ev ? ev.changedTouches[0] : (ev as MouseEvent);
          // dropped anywhere on a step: connect to it
          const over = document.elementFromPoint(p.clientX, p.clientY)?.closest('.react-flow__node')?.getAttribute('data-id');
          if (over && over !== st.fromNode.id && nodeOf(useStore.getState().flow, over)) return connect(st.fromNode.id, st.fromHandle.id, over);
          const fp = rf.screenToFlowPosition({ x: p.clientX, y: p.clientY });
          const box = wrap.current!.getBoundingClientRect();
          setQuick({ x: p.clientX - box.left, y: p.clientY - box.top, fx: fp.x - 130, fy: fp.y, from: st.fromNode.id, exit: st.fromHandle.id });
        }}
      >
        <Background color="#cfd8d2" gap={22} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor={(n) => (n.type === 'sticky' ? '#fde68a' : nodeColor(nodeOf(flow, n.id)?.type || 'send_msg'))} />
        <Panel position="top-left">
          <div className="flex items-center gap-0.5 rounded-xl border border-line bg-white p-1 shadow-sm">
            <div className="relative" ref={addBtn}>
              <button className="flex h-7 items-center gap-1 rounded-lg bg-brand px-2.5 text-[12.5px] font-semibold text-white hover:brightness-95" onMouseDown={(e) => e.stopPropagation()} onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="add-step"><Icon name="Plus" size={14} color="#fff" />{t('Add step')}<Icon name="ChevronDown" size={12} color="#fff" /></button>
              <Drop anchor={addBtn} open={adding} onClose={() => setAdding(false)} width={270} height={460} className="flex flex-col p-2">
                <div className="flex min-h-0 flex-1 flex-col" data-testid="palette" onDragEnd={() => setAdding(false)}>
                  <NodePicker autoFocus draggable after={nodeOf(flow, selectedId)?.type} onPick={(t) => { const st = useStore.getState(); attachBelow(t, st.selectedId || st.flow.nodes[st.flow.nodes.length - 1]?.id); setAdding(false); }} />
                  <div className="hlp mt-1 px-1">{t('Click to add under the selected step, or drag onto the canvas.')}</div>
                </div>
              </Drop>
            </div>
            <span className="mx-1 h-4 w-px bg-line" />
            <button className="ib" onClick={undo} data-tip={t('Undo')} aria-label={t('Undo')}><Icon name="Undo2" size={15} /></button>
            <button className="ib" onClick={redo} data-tip={t('Redo')} aria-label={t('Redo')}><Icon name="Redo2" size={15} /></button>
            <span className="mx-1 h-4 w-px bg-line" />
            <button className="ib !w-auto gap-1 px-2 text-[12px]" onClick={tidy} data-testid="tidy"><Icon name="LayoutDashboard" size={14} />{t('Tidy up')}</button>
            <button className="ib !w-auto gap-1 px-2 text-[12px]" onClick={() => { const c = centre(); addSticky(c.x, c.y); }}><Icon name="StickyNote" size={14} />{t('Add note')}</button>
            <span className="mx-1 h-4 w-px bg-line" />
            <button className="ib !w-auto gap-1 px-2 text-[12px]" onClick={doCopy} data-testid="copy"><Icon name="Copy" size={14} />{t('Copy')}</button>
            <button className="ib !w-auto gap-1 px-2 text-[12px] disabled:opacity-40" disabled={!clip} onClick={doPaste} data-testid="paste"><Icon name="ClipboardPaste" size={14} />{t('Paste')}{clip ? ` (${clip})` : ''}</button>
            <span className="mx-1 h-4 w-px bg-line" />
            <span className="px-1.5 text-[12px] text-mute" data-tip={t('Drag on empty canvas to select several steps. Two fingers, or Space + drag, move the canvas. Pinch, or ⌘ / Ctrl + scroll, to zoom.')}>{Math.round(zoom * 100)}%</span>
          </div>
          {multi.length > 1 && (
            <div className="pop mt-2 flex w-fit items-center gap-1 rounded-xl border border-brand bg-white py-1 pr-1 pl-2.5 text-[12px] shadow-sm" data-testid="multi-bar">
              <b className="text-brand">{t('{{n}} steps selected', { n: multi.length })}</b><span className="mr-1 text-mute">{t('· drag any of them to move the group')}</span>
              <button className="ib !w-auto gap-1 px-2 text-[12px]" onClick={() => copySteps(multi)}><Icon name="Copy" size={13} />{t('Copy')}</button>
              <button className="ib !w-auto gap-1 px-2 text-[12px] hover:!bg-red/10 hover:!text-red" onClick={() => { multi.forEach((i) => removeNode(i)); setMulti([]); }} data-testid="multi-delete"><Icon name="Trash2" size={13} />{t('Delete')}</button>
              <button className="ib" onClick={() => { setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n))); setMulti([]); }} aria-label={t('Clear selection')}><Icon name="X" size={13} /></button>
            </div>
          )}
          {toast && <div className="pop mt-2 w-fit rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white">{toast}</div>}
        </Panel>
        {flow.nodes.length === 0 && (
          <Panel position="top-center">
            <div className="mt-24 w-[380px] rounded-2xl border border-line bg-white p-5 text-center shadow-sm">
              <div className="text-[16px] font-semibold">{t("Let's get started")}</div>
              <p className="my-2 text-[13px] text-mute">{t('We recommend starting your flow by sending a message. It is sent to anybody right after they join the flow.')}</p>
              <button className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-medium text-white" onClick={() => addNode('send_msg', 200, 80)} data-testid="create-message">{t('Create Message')}</button>
              <div className="mt-2 text-[12px] text-mute">{t('or ask the assistant to draft the flow')}</div>
            </div>
          </Panel>
        )}
      </ReactFlow>
      {quick && (
        <div className="absolute z-30" style={{ left: quick.x, top: quick.y }}>
          <span ref={quickAt} className="block h-px w-px" />
          <Drop anchor={quickAt} open onClose={() => setQuick(null)} width={264} height={380} className="flex flex-col p-2">
            <NodePicker autoFocus dense after={nodeOf(flow, quick.from || null)?.type} onPick={(t) => { addNode(t, quick.fx, quick.fy, undefined, quick.from ? { from: quick.from, exit: quick.exit! } : undefined); setQuick(null); }} />
          </Drop>
        </div>
      )}
    </div>
  );
}

export function CanvasDirection() {
  return (
    <div className="h-full min-w-0 flex-1">
      <ReactFlowProvider><Inner /></ReactFlowProvider>
      <DeleteUsedStep />
    </div>
  );
}
