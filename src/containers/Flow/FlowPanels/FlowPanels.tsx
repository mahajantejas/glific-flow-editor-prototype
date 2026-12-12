// Panels and dialogs around the editor: issues, revisions, translation checklist, settings, publish.
import { useMemo, useRef, useState } from 'react';
import { flowsIn, fromGlific } from '../../../services/GlificFlowJson';
import { autoTranslate, IssueList } from '../FlowAssistant/FlowAssistant';
import { toGlific, validate } from '../../../common/FlowEngine';
import { translatables } from '../NodeEditor/NodeEditor';
import { useStore } from '../../../store/FlowStore';
import { Button, Check, Chip, Dialog, Icon, Row, Sel } from '../../../components/UI/UI';

const Panel = ({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) => {
  const set = useStore((s) => s.set);
  return (
    <div className="flex h-full w-[330px] shrink-0 flex-col border-l border-line bg-white">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Icon name={icon} size={15} />
        <div className="flex-1 text-[13px] font-semibold">{title}</div>
        <button className="ib" onClick={() => set({ side: null })} aria-label="Close panel"><Icon name="X" size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">{children}</div>
    </div>
  );
};

export function IssuesPanel() {
  const flow = useStore((s) => s.flow);
  const lang = useStore((s) => s.lang);
  const issues = useMemo(() => validate(flow, lang), [flow, lang]);
  return (
    <Panel title={`Issues (${issues.length})`} icon="ShieldAlert">
      <div className="hlp mb-2 !mt-0">Checked as you build, not only when you publish. Select an issue to jump to the step.</div>
      {issues.length ? <IssueList issues={issues} /> : <div className="rounded-lg bg-hover p-3 text-[13px]">No problems found. Every path leads somewhere.</div>}
    </Panel>
  );
}

/** The list of saved changes, shown from the Revisions button in the canvas toolbar. */
export function RevisionList({ onRestore }: { onRestore?: () => void }) {
  const revs = useStore((s) => s.revisions);
  const restore = useStore((s) => s.restore);
  return (
    <div data-testid="revisions">
      <div className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-semibold"><Icon name="History" size={14} />Revisions</div>
      <div className="hlp mb-2 !mt-0 px-1">Every change is saved with what changed and who made it.</div>
      {!revs.length && <div className="px-1 pb-1 text-[12.5px] text-mute">No changes in this session yet.</div>}
      <div className="max-h-72 overflow-auto pr-0.5">
        {revs.map((r, i) => (
          <div key={r.id} className="mb-1.5 flex items-center gap-2 rounded-lg border border-line p-2 text-[12.5px]">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{r.label}</div>
              <div className="text-[11px] text-mute">{new Date(r.at).toLocaleTimeString()} · {r.label.startsWith('AI') ? 'Assistant' : r.by} · {r.flow.nodes.length} steps</div>
            </div>
            {i === 0 ? <Chip size="sm" color="success" variant="soft">current</Chip> : <button className="text-[12px] font-medium text-brand" onClick={() => { restore(r); onRestore?.(); }}>Restore</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- dialogs ---------------- */
export function FlowSettings({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const commit = useStore((s) => s.commit);
  const set = (p: any) => commit('Edited flow settings', (f) => void Object.assign(f, p));
  const tog = (k: string, v: boolean) => commit('Edited flow settings', (f) => void (f.settings[k] = v));
  const taken = flow.keywords.split(',').map((k) => k.trim().toLowerCase()).filter((k) => ['th', 'help', 'stop'].includes(k));
  return (
    <Dialog open onClose={onClose} title="Flow settings" footer={<Button onPress={onClose}>Done</Button>}>
      <Row label="Channel" help="A flow stays on the channel it was created for"><Sel value={flow.channel} onChange={() => {}} options={['WhatsApp', 'Web']} disabled /></Row>
      <Row label="Name *"><input className="fld" value={flow.name} onChange={(e) => set({ name: e.target.value })} /></Row>
      <Row label="Keywords" help={taken.length ? undefined : 'Enter comma separated keywords that trigger this flow.'}>
        <input className="fld" value={flow.keywords} onChange={(e) => set({ keywords: e.target.value })} />
        {taken.length > 0 && <div className="mt-1 text-[12px] text-red">The keyword “{taken[0]}” is already used in the “Help” flow. (Checked as you type, not after saving.)</div>}
      </Row>
      <Row label="Description" help="What this flow is for and who owns it. Shown to teammates and in the flow summary."><textarea className="fld" rows={2} value={flow.description} onChange={(e) => set({ description: e.target.value })} /></Row>
      <div className="grid grid-cols-2 gap-x-3">
        <Row help="Users will not be able to change this flow by entering a keyword for any other flow."><Check checked={flow.settings.ignoreKeywords} onChange={(v) => tog('ignoreKeywords', v)}>Ignore Keywords</Check></Row>
        <Row><Check checked={flow.settings.active} onChange={(v) => tog('active', v)}>Is active?</Check></Row>
        <Row><Check checked={flow.settings.pinned} onChange={(v) => tog('pinned', v)}>Is pinned?</Check></Row>
        <Row help="The flow runs without interrupting the contact's current conversation. (New help text.)"><Check checked={flow.settings.background} onChange={(v) => tog('background', v)}>Run this flow in the background</Check></Row>
        <Row help="Bypass validation for results fetched dynamically via the resumeFlow API."><Check checked={flow.settings.skipValidation} onChange={(v) => tog('skipValidation', v)}>Skip Validation</Check></Row>
      </div>
    </Dialog>
  );
}

/** Everything about translation lives here: progress per language, auto translate, review on the canvas, and CSV files. */
export function TranslateDialog({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const lang = useStore((s) => s.lang);
  const set = useStore((s) => s.set);
  const [note, setNote] = useState('');
  const LANGS = useStore((s) => s.assets.languages);
  const keys = useMemo(() => flow.nodes.flatMap((n) => translatables(n).map((t) => t.key)), [flow]);
  const done = (l: string) => keys.filter((k) => flow.i18n[l]?.[k]).length;
  const left = LANGS.reduce((n, l) => n + keys.length - done(l), 0);
  return (
    <Dialog open onClose={onClose} wide title="Translate this flow" footer={<Button onPress={onClose}>Done</Button>}>
      <div className="mb-2 flex items-center gap-2">
        <div className="flex-1 text-[13px] text-mute">{keys.length} pieces of text in this flow: messages, buttons, reply words and path names.</div>
        <button className="ai-btn !py-1.5" disabled={!left} onClick={() => LANGS.forEach((l) => autoTranslate(l))} data-testid="auto-translate-all"><Icon name="Sparkles" size={12} />Auto translate everything missing</button>
      </div>
      <div className="overflow-hidden rounded-xl border border-line" data-testid="translate-langs">
        {LANGS.map((l) => {
          const d = done(l);
          const pct = keys.length ? Math.round((d / keys.length) * 100) : 100;
          return (
            <div key={l} className={`flex items-center gap-3 border-b border-line px-3 py-2 last:border-0 ${lang === l ? 'bg-hover' : 'bg-white'}`}>
              <div className="w-20 text-[13.5px] font-medium">{l}</div>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/70"><div className={`h-full rounded-full ${pct === 100 ? 'bg-brand' : 'bg-amber'}`} style={{ width: `${pct}%` }} /></div>
              <div className="w-24 text-right text-[12px] text-mute">{d} of {keys.length} done</div>
              <button className="ai-btn disabled:opacity-40" disabled={d === keys.length} onClick={() => autoTranslate(l)} data-testid={`auto-${l}`}><Icon name="Sparkles" size={11} />Auto translate</button>
              <button className="rounded-lg border border-brand px-2 py-1 text-[12px] font-medium text-brand hover:bg-hover" onClick={() => { set({ lang: l }); onClose(); }} data-testid={`review-${l}`}>Review on the flow</button>
            </div>
          );
        })}
      </div>
      <div className="hlp">“Review on the flow” switches the flow to that language: open any step to check or edit its translation. Steps with missing translations are listed under Issues.</div>
      <div className="mt-3 mb-1 text-[12.5px] font-semibold">Work in a spreadsheet instead</div>
      <div className="flex flex-wrap gap-1.5">
        {([['Download', 'Export translations (CSV)'], ['Sparkles', 'Export with auto translate (CSV)'], ['Upload', 'Import translations (CSV)']] as const).map(([icon, label]) => (
          <button key={label} className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] hover:bg-page" onClick={() => setNote(`“${label}” is not wired up in this prototype.`)}><Icon name={icon} size={13} />{label}</button>
        ))}
      </div>
      {note && <div className="mt-2 rounded-lg bg-page px-2.5 py-1.5 text-[12px] text-mute">{note}</div>}
    </Dialog>
  );
}

export function PublishDialog({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const lang = useStore((s) => s.lang);
  const { publish, set } = useStore.getState();
  const issues = useMemo(() => validate(flow, lang), [flow, lang]);
  const errors = issues.filter((i) => i.level === 'error');
  const pending = flow.nodes.filter((n) => n.ai).length;
  return (
    <Dialog open onClose={onClose} title={errors.length || pending ? 'Before you publish' : 'Ready to publish?'} footer={<><Button variant="tertiary" onPress={() => { set({ side: 'issues' }); onClose(); }}>Modify</Button><Button isDisabled={pending > 0} onPress={() => { publish(); onClose(); }} data-testid="publish-confirm">{errors.length ? 'Publish anyway' : 'Publish'}</Button></>}>
      {pending > 0 && <div className="mb-2 rounded-lg bg-hover p-2 text-[13px]">{pending} AI change{pending > 1 ? 's are' : ' is'} still waiting for you to keep or discard.</div>}
      {issues.length ? <IssueList issues={issues} /> : <div className="text-[13px]">No problems found. The published flow will be live for contacts using “{flow.keywords}”.</div>}
    </Dialog>
  );
}

export function exportFlow() {
  const st = useStore.getState();
  const blob = new Blob([JSON.stringify({ flows: [{ definition: toGlific(st.flow, st.assets), keywords: st.flow.keywords.split(',').map((k) => k.trim()).filter(Boolean) }] }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${st.flow.name.replace(/\s+/g, '_')}.json`;
  a.click();
}

/** Import a flow exported from Glific, with a summary of what was converted before it replaces the canvas. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const assets = useStore((s) => s.assets);
  const [raw, setRaw] = useState<any>(null);
  const [file, setFile] = useState('');
  const [pick, setPick] = useState(0);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const flows = useMemo(() => (raw ? flowsIn(raw) : []), [raw]);
  const result = useMemo(() => { try { return flows[pick] ? fromGlific(raw, pick, assets) : null; } catch (e: any) { return { error: String(e?.message || e) } as any; } }, [raw, pick, flows, assets]);
  const read = async (f?: File | null) => {
    if (!f) return;
    setErr(''); setRaw(null); setPick(0); setFile(f.name);
    try {
      const j = JSON.parse(await f.text());
      if (!flowsIn(j).length) return setErr('This file has no flows in it. Use the file you get from “Export flow” in Glific.');
      setRaw(j);
    } catch { setErr('This file is not valid JSON.'); }
  };
  const go = () => {
    const { flow, assets: a, report: r } = result;
    useStore.setState((s) => ({ flow, assets: { ...s.assets, ...a }, past: [], future: [], revisions: [], selectedId: null, editing: null, published: null, lang: 'base', side: 'assistant', focusTick: s.focusTick + 1,
      chat: [{ id: 'imp' + Date.now(), from: 'ai', text: `Imported “${r.name}”: ${r.glificNodes} Glific nodes became ${r.steps} steps.${r.languages.length ? ` Translations loaded: ${r.languages.join(', ')}.` : ''}${r.notes.length ? `\n\nWhat changed on the way in:\n${r.notes.map((n: string) => `• ${n}`).join('\n')}` : ' Everything mapped one to one.'}\n\nPositions come from the original flow. Use “Tidy up” if steps overlap, and open the issues panel to see what the checker finds.` }] }));
    onClose();
  };
  const r = result?.report;
  return (
    <Dialog open onClose={onClose} wide title="Import a flow from Glific" footer={<><Button variant="tertiary" onPress={onClose}>Cancel</Button><Button isDisabled={!r} onPress={go} data-testid="import-go">Import and replace current flow</Button></>}>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={(e) => read(e.target.files?.[0])} data-testid="import-file" />
      <button className={`flex w-full flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center ${over ? 'border-brand bg-hover' : 'border-[#b9e4cc] bg-page'}`} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files?.[0]); }}>
        <Icon name="Upload" size={20} color="#119656" />
        <span className="text-[13.5px] font-semibold">{file || 'Choose a flow file, or drop it here'}</span>
        <span className="text-[12px] text-mute">The .json file from More → Export flow in Glific. It is read in your browser only and not uploaded anywhere.</span>
      </button>
      {err && <div className="mt-2 rounded-lg bg-red/10 px-2.5 py-1.5 text-[12.5px] text-red">{err}</div>}
      {flows.length > 1 && (
        <div className="mt-3">
          <div className="mb-1 text-[12.5px] font-semibold">This file has {flows.length} flows. Which one?</div>
          <div className="max-h-36 overflow-auto rounded-xl border border-line">
            {flows.map((f, i) => <button key={i} className={`flex w-full items-center gap-2 border-b border-line px-2.5 py-1.5 text-left text-[13px] last:border-0 ${i === pick ? 'bg-hover font-medium' : 'bg-white'}`} onClick={() => setPick(i)}><span className={`h-3 w-3 rounded-full border ${i === pick ? 'border-brand bg-brand' : 'border-mute/50'}`} />{f.name}<span className="flex-1" /><span className="text-[11.5px] text-mute">{f.nodes} nodes</span></button>)}
          </div>
        </div>
      )}
      {result?.error && <div className="mt-2 rounded-lg bg-red/10 px-2.5 py-1.5 text-[12.5px] text-red">This flow could not be read: {result.error}</div>}
      {r && (
        <div className="mt-3 text-[13px]" data-testid="import-report">
          <div className="font-semibold">{r.name}</div>
          <div className="text-mute">{r.glificNodes} Glific nodes → {r.steps} steps{r.languages.length ? ` · translations: ${r.languages.join(', ')}` : ''}</div>
          <div className="mt-1.5 flex flex-wrap gap-1">{Object.entries(r.byType).sort((a: any, b: any) => b[1] - a[1]).map(([t, n]) => <span key={t} className="rounded-full bg-page px-2 py-0.5 text-[11.5px]">{t} <b>{n as number}</b></span>)}</div>
          {r.notes.length > 0 && (
            <div className="mt-2 rounded-xl bg-amber/10 px-2.5 py-2 text-[12.5px]">
              <div className="mb-0.5 font-semibold text-amber">Converted on the way in</div>
              <ul className="list-disc pl-4">{r.notes.map((n: string) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
