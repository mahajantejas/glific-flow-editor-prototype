// The readiness panel: what must be fixed before going live, what is worth a look, what the flow depends on,
// who has tried it, and the AI review. Everything shown here is read from the flow's one readiness object.
import { useEffect, useState } from 'react';
import { t } from 'i18next';
import { AI_PASSES, getSinceUpdating, reviewPass, testWebhook } from '../../../api';
import { Icon } from '../../../components/UI/UI';
import { advisoriesOf, blockersOf, currentTries, findingSig, groupFindings, isCurrent, panelTitle, proposalCount, setAsideOf, settled, suggestionsOf, type Finding, type TryRecord } from '../../../common/Publish';
import { bringBack, fixAllWithAi, fixFinding, setAside, showFinding } from '../../../services/Journey';
import { canEdit, useStore } from '../../../store/FlowStore';
import { ago, useJourney } from './useJourney';

const LEVEL = {
  blocker: { icon: 'OctagonAlert', color: '#b42318', word: t('Must fix') },
  advisory: { icon: 'TriangleAlert', color: '#b45309', word: t('Worth a look') },
  suggestion: { icon: 'Sparkles', color: '#0c7742', word: t('Suggestion') },
};
/** The title of a row that stands for several findings of the same kind. */
const groupTitle = (code: string, n: number, first: string) => ({
  required_field_empty: t('{{n}} steps are missing something', { n }),
  saved_info_missing: t('{{n}} pieces of saved info were deleted', { n }),
  saved_info_may_be_empty: t('{{n}} pieces of saved info can be empty', { n }),
  template_rejected: t('{{n}} templates were rejected by WhatsApp', { n }),
  template_pending: t('{{n}} templates are waiting for WhatsApp', { n }),
  template_category_changed: t('WhatsApp changed the category of {{n}} templates', { n }),
  target_deleted: t('{{n}} things this flow uses no longer exist', { n }),
  keyword_clash: t('{{n}} keywords already start another flow', { n }),
  outside_24h_no_template: t('{{n}} messages would be refused by WhatsApp', { n }),
  translation_missing: t('{{n}} languages are incomplete', { n }),
  reply_words_narrow: t('{{n}} questions accept only one way of answering', { n }),
  loop_limit: t('{{n}} steps could repeat too often', { n }),
} as Record<string, string>)[code] || `${first} (${n})`;
/** Rows whose main action is something other than opening the step. */
const SHORTCUT = ['reply_words_narrow', 'translation_missing', 'keyword_clash'];

const Section = ({ title, count, children, testid }: { title: string; count?: number; children: React.ReactNode; testid: string }) => (
  <section className="mb-4" data-testid={testid}>
    <h3 className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-mute uppercase">{title}{count != null && <span className="rounded-full bg-line/70 px-1.5 text-[10.5px] text-ink">{count}</span>}</h3>
    {children}
  </section>
);

function Row({ row }: { row: ReturnType<typeof groupFindings>[number] }) {
  const flow = useStore((s) => s.flow);
  const editable = useStore(canEdit);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = row.findings[0];
  const many = row.findings.length > 1;
  const lv = LEVEL[row.level];
  const lines = many ? row.findings.map((f) => ({ f, stepId: f.stepIds[0], text: f.title })) : (first.lines?.length ? first.lines : first.stepIds.map((stepId) => ({ stepId, text: '' }))).filter((l) => l.text).map((l) => ({ f: first, ...l }));
  const count = many ? row.findings.length : first.stepIds.length;
  const expandable = lines.length > 1;
  const proposing = proposalCount(flow) > 0;
  return (
    <div className="card mb-2 p-1" data-testid={`row-${row.code}`}>
      <button className="row-btn" onClick={() => showFinding(first)} aria-label={t('{{level}}: {{title}}. Show me.', { level: lv.word, title: many ? groupTitle(row.code, count, first.title) : first.title })} data-testid="show-me">
        <Icon name={lv.icon} size={16} color={lv.color} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-snug font-semibold">{many ? groupTitle(row.code, count, first.title) : first.title}</span>
          <span className="mt-0.5 block text-[12px] leading-snug text-ink/75">{first.why}</span>
        </span>
        {count > 1 && <span className="shrink-0 rounded-full bg-line/70 px-1.5 text-[11px] font-semibold" aria-label={t('{{n}} steps', { n: count })}>{count}</span>}
      </button>
      {lines.length === 1 && <div className="px-2 pb-1 pl-8 text-[12px] text-mute">{lines[0].text}</div>}
      {expandable && open && (
        <ul className="mb-1 ml-8 border-l border-line pl-2" data-testid="row-lines">
          {lines.map((l, i) => <li key={i}><button className="row-btn !min-h-9 !py-1.5 text-[12.5px]" onClick={() => showFinding(l.f, l.stepId)}><Icon name="CornerDownRight" size={13} className="mt-0.5 shrink-0 text-mute" /><span>{l.text}</span></button></li>)}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-1 px-1 pb-1">
        {expandable && <button className="btn-plain" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="expand">{open ? t('Hide steps') : t('Show {{n}} steps', { n: lines.length })}</button>}
        {SHORTCUT.includes(row.code) && editable && <button className="btn-plain" onClick={() => fixFinding(first)} data-testid="fix">{first.fixLabel}</button>}
        {row.code === 'reply_no_exit' && first.stepIds.length >= 2 && editable && <button className="btn-plain" disabled={busy || proposing} onClick={async () => { setBusy(true); await fixAllWithAi(first); setBusy(false); }} data-testid="fix-all"><Icon name={busy ? 'LoaderCircle' : 'Sparkles'} size={13} className={busy ? 'spin' : ''} />{t('Fix all with AI')}</button>}
        {row.level === 'advisory' && note === null && <button className="btn-plain !text-ink/70" onClick={() => setNote('')} data-testid="intended">{t('This is intended')}</button>}
      </div>
      {note !== null && (
        <div className="px-2 pb-2">
          <label className="lbl" htmlFor={`note-${row.code}`}>{t('Why is this intended? (optional)')}</label>
          <input id={`note-${row.code}`} className="fld" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: these people get a phone call instead')} />
          <div className="mt-1.5 flex gap-1">
            <button className="btn-quiet" onClick={() => { row.findings.forEach((f) => setAside(f, note, findingSig(settled(flow), f))); setNote(null); }} data-testid="set-aside">{t('Set aside')}</button>
            <button className="btn-plain" onClick={() => setNote(null)}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Templates, sheets, collections, webhooks and sub-flows the flow uses, each with how it stands. */
function DependsOn() {
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  const [tests, setTests] = useState<Record<string, string>>({});
  const nodes = settled(flow).nodes;
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  type Dep = { kind: string; icon: string; name: string; status: string; ok: boolean | null; url?: string };
  const deps: Dep[] = [
    ...uniq(nodes.filter((n) => n.config.useTemplate || n.type === 'send_broadcast').map((n) => n.config.template)).map((name): Dep => { const s = assets.templates.find((x) => x.name === name)?.status; return { kind: t('Template'), icon: 'LayoutTemplate', name, status: s === 'Approved' ? t('Approved') : s === 'Pending' ? t('Waiting for WhatsApp') : s === 'Rejected' || s === 'Failed' ? t('Rejected') : t('Deleted'), ok: s === 'Approved' ? true : s === 'Pending' ? null : false }; }),
    ...uniq(nodes.filter((n) => n.type === 'link_google_sheet').map((n) => n.config.sheet)).map((name): Dep => { const s = assets.sheets.find((x) => x.name === name); return { kind: t('Sheet'), icon: 'Sheet', name, status: !s ? t('Deleted') : s.noAccess ? t('No access') : t('Connected'), ok: !!s && !s.noAccess }; }),
    ...uniq(nodes.filter((n) => ['add_contact_groups', 'remove_contact_groups', 'split_by_groups'].includes(n.type)).flatMap((n) => n.config.collections || [])).map((name): Dep => ({ kind: t('Collection'), icon: 'Users', name, status: assets.collections.includes(name) ? t('Exists') : t('Deleted'), ok: assets.collections.includes(name) })),
    ...uniq(nodes.filter((n) => n.type === 'call_webhook').map((n) => n.config.url)).map((url): Dep => ({ kind: t('Webhook'), icon: 'Webhook', name: url.replace(/^https?:\/\//, ''), url, status: tests[url] || t('Not tested'), ok: tests[url] ? !tests[url].startsWith(t('No answer')) : null })),
    ...uniq(nodes.filter((n) => n.type === 'enter_flow' || n.type === 'start_session').map((n) => n.config.flow)).map((name): Dep => ({ kind: t('Flow'), icon: 'Workflow', name, status: assets.flows.includes(name) ? t('Exists') : t('Deleted'), ok: assets.flows.includes(name) })),
  ];
  if (!deps.length) return null;
  const test = async (url: string) => { setTests((x) => ({ ...x, [url]: t('Testing…') })); const r = await testWebhook(url); setTests((x) => ({ ...x, [url]: r.ok ? t('Answered in {{ms}} ms', { ms: r.ms }) : t('No answer') })); };
  return (
    <Section title={t('Depends on')} testid="depends-on">
      <div className="card divide-y divide-line">
        {deps.map((d) => (
          <div key={d.kind + d.name} className="flex min-h-11 items-center gap-2 px-2.5 py-1.5 text-[12.5px]">
            <Icon name={d.icon} size={14} className="shrink-0 text-mute" />
            <span className="min-w-0 flex-1 truncate"><span className="text-mute">{d.kind}</span> {d.name}</span>
            <span className={`pill sm ${d.ok === true ? 'green' : d.ok === false ? 'red' : 'amber'}`}>{d.status}</span>
            {d.url && <button className="btn-plain !px-2" onClick={() => test(d.url!)} data-testid="test-now">{t('Test now')}</button>}
          </div>
        ))}
      </div>
    </Section>
  );
}

const KIND = { editor: ['MonitorPlay', t('tried it here in the editor')], whatsapp: ['Smartphone', t('tried it on WhatsApp')], invite: ['UserPlus', t('tried it from an invitation')], scenarios: ['ListChecks', t('ran the scenarios')] } as const;

function TriedSoFar() {
  const { readiness, pub } = useJourney();
  const set = useStore((s) => s.set);
  const setPub = useStore((s) => s.setPub);
  const editable = useStore(canEdit);
  const current = currentTries(readiness, pub.rev);
  const waiting = readiness.tried.filter((r) => r.waiting && !r.stopped);
  const stale = readiness.tried.filter((r) => !isCurrent(r, pub.rev) && !r.waiting);
  const notes = readiness.tried.flatMap((r) => (r.notes || []).map((n, i) => ({ r, n, i }))).filter((x) => !x.n.resolved);
  const patch = (id: string, p: Partial<TryRecord>) => setPub({ tried: pub.tried.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const ran = pub.scenarios.filter((s) => s.result !== 'not_run');
  const line = (r: TryRecord, old?: boolean) => (
    <div key={r.id} className={`flex min-h-11 items-center gap-2 px-2.5 py-1.5 text-[12.5px] ${old ? 'text-mute' : ''}`} data-testid={`tried-${r.kind}`}>
      <Icon name={KIND[r.kind][0]} size={14} className="shrink-0" />
      <span className="min-w-0 flex-1">{r.who} {KIND[r.kind][1]}{r.language ? ` · ${r.language}` : ''} · {r.paths === 1 ? t('1 path') : t('{{n}} paths', { n: r.paths })} · {ago(r.at)}{old && <span className="block">{t('Before the last change, so it no longer counts.')}</span>}</span>
      {old && r.kind === 'invite' && !r.stopped && <button className="btn-plain !px-2" onClick={() => set({ sheet: 'try', sheetArg: { option: 'invite' } })}>{t('Ask them to try again')}</button>}
    </div>
  );
  return (
    <Section title={t('Tried so far')} testid="tried">
      <div className="card divide-y divide-line">
        {!current.length && !waiting.length && <div className="px-2.5 py-2.5 text-[12.5px] text-mute" data-testid="nobody-tried">{t('Nobody has tried this version yet.')}</div>}
        {current.map((r) => line(r))}
        {waiting.map((r) => (
          <div key={r.id} className="flex min-h-11 items-center gap-2 px-2.5 py-1.5 text-[12.5px]" data-testid="tried-waiting">
            <Icon name="LoaderCircle" size={14} className="spin shrink-0" /><span className="min-w-0 flex-1">{t('Invited {{who}}. Waiting for them to try.', { who: r.who })}</span>
            <button className="btn-plain !px-2" onClick={() => patch(r.id, { stopped: true, waiting: false })} data-testid="stop-access">{t('Stop access')}</button>
          </div>
        ))}
        {stale.slice(0, 3).map((r) => line(r, true))}
        <div className="flex min-h-11 items-center gap-2 px-2.5 py-1.5 text-[12.5px]" data-testid="paths-tried"><Icon name="Route" size={14} className="shrink-0 text-mute" /><span className="flex-1">{t('{{n}} of {{m}} paths tried', { n: readiness.pathsTried, m: readiness.pathsTotal })}</span></div>
        {ran.length > 0 && <div className="flex min-h-11 items-center gap-2 px-2.5 py-1.5 text-[12.5px]" data-testid="scenarios-line"><Icon name="ListChecks" size={14} className="shrink-0 text-mute" /><span className="flex-1">{ran.every((s) => s.result === 'pass') ? t('{{n}} of {{m}} scenarios still pass', { n: ran.length, m: ran.length }) : t('{{n}} of {{m}} scenarios pass', { n: ran.filter((s) => s.result === 'pass').length, m: ran.length })}</span><button className="btn-plain !px-2" onClick={() => set({ sheet: 'try', sheetArg: { option: 'scenarios' } })}>{t('Open')}</button></div>}
      </div>
      {notes.length > 0 && (
        <div className="mt-2" data-testid="tester-notes">
          <div className="mb-1 text-[12px] font-semibold">{t('Notes from testers')}</div>
          {notes.map(({ r, n, i }) => (
            <div key={r.id + i} className="card mb-1.5 p-2 text-[12.5px]">
              <button className="text-left" onClick={() => useStore.getState().select(n.stepId, true)}><b>{r.who}:</b> {n.text}</button>
              <div><button className="btn-plain !px-2" onClick={() => patch(r.id, { notes: r.notes!.map((x, j) => (j === i ? { ...x, resolved: true } : x)) })} data-testid="resolve-note">{t('Resolve')}</button></div>
            </div>
          ))}
        </div>
      )}
      {editable && <button className="btn-quiet mt-2 w-full" onClick={() => set({ sheet: 'try', sheetArg: null })} data-testid="panel-try"><Icon name="Play" size={14} />{t('Try this draft')}</button>}
    </Section>
  );
}

function Suggestion({ f }: { f: Finding }) {
  const flow = useStore((s) => s.flow);
  const editable = useStore(canEdit);
  const apply = () => {
    const st = useStore.getState();
    // the change goes on the canvas as a proposal: keep it or discard it there
    st.applyAi([{ op: 'update', id: f.stepIds[0], config: f.patch! }], `AI review: ${f.title}`);
    const p = useStore.getState().pub;
    st.setPub({ suggestions: p.suggestions.filter((x) => x.key !== f.key), aiReview: p.aiReview && { ...p.aiReview, applied: p.aiReview.applied + 1 } });
    st.select(f.stepIds[0], true);
  };
  const dismiss = () => { const st = useStore.getState(); const p = st.pub; st.setPub({ dismissed: { ...p.dismissed, [f.key]: findingSig(settled(flow), f) }, aiReview: p.aiReview && { ...p.aiReview, setAside: p.aiReview.setAside + 1 } }); };
  return (
    <div className="card mb-1.5 p-1" data-testid="suggestion">
      <button className="row-btn" onClick={() => showFinding(f)} aria-label={t('Suggestion: {{title}}. Show me.', { title: f.title })}>
        <Icon name="Sparkles" size={15} color="#0c7742" className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1"><span className="block text-[13px] leading-snug font-semibold">{f.title}</span><span className="mt-0.5 block text-[12px] leading-snug text-ink/75">{f.why}</span></span>
      </button>
      <div className="flex flex-wrap gap-1 px-1 pb-1">
        <button className="btn-plain" onClick={() => showFinding(f)}>{t('Show me')}</button>
        {f.patch && editable && <button className="btn-plain" onClick={apply} data-testid="apply-suggestion">{t('Apply')}</button>}
        <button className="btn-plain !text-ink/70" onClick={dismiss} data-testid="not-needed">{t('Not needed')}</button>
      </div>
    </div>
  );
}

function AiReview() {
  const { readiness, pub } = useJourney();
  const [setup, setSetup] = useState(false);
  const [ticked, setTicked] = useState<string[]>(AI_PASSES.map((p) => p.id));
  const [purpose, setPurpose] = useState(pub.purpose);
  const [running, setRunning] = useState<Record<string, 'wait' | number> | null>(null);
  const [more, setMore] = useState<string[]>([]);
  const needsPurpose = ticked.includes('job') && !pub.purpose.trim();
  const run = async () => {
    const st = useStore.getState();
    if (ticked.includes('job') && purpose.trim()) st.setPub({ purpose: purpose.trim() });
    setSetup(false);
    const state: Record<string, 'wait' | number> = Object.fromEntries(ticked.map((p) => [p, 'wait']));
    setRunning({ ...state });
    const found: Finding[] = [];
    // the editor stays usable while this runs; each pass reports as it finishes
    await Promise.all(ticked.map(async (p) => { const r = await reviewPass(useStore.getState().flow, p, purpose); found.push(...r); state[p] = r.length; setRunning({ ...state }); }));
    const order = AI_PASSES.map((p) => p.label);
    useStore.getState().setPub({ suggestions: found.sort((a, b) => order.indexOf(a.pass!) - order.indexOf(b.pass!)), dismissed: {}, aiReview: { ranAt: new Date().toISOString(), passes: ticked, applied: 0, setAside: 0 } });
  };
  const suggestions = suggestionsOf(readiness);
  const review = readiness.aiReview;
  return (
    <Section title={t('AI review')} testid="ai-review">
      {review && <div className="mb-2 text-[12.5px]" data-testid="ai-summary">{t('AI review: {{date}}, {{n}} passes, {{a}} applied, {{b}} set aside', { date: new Date(review.ranAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), n: review.passes.length, a: review.applied, b: review.setAside })}</div>}
      {running && (
        <div className="card mb-2 divide-y divide-line" data-testid="ai-passes">
          {AI_PASSES.filter((p) => p.id in running).map((p) => (
            <div key={p.id} className="flex min-h-10 items-center gap-2 px-2.5 text-[12.5px]"><Icon name={running[p.id] === 'wait' ? 'LoaderCircle' : running[p.id] ? 'Sparkles' : 'Check'} size={14} className={running[p.id] === 'wait' ? 'spin' : ''} /><span className="flex-1">{p.label}</span><span className="text-mute">{running[p.id] === 'wait' ? t('Reviewing…') : running[p.id] ? (running[p.id] === 1 ? t('1 suggestion') : t('{{n}} suggestions', { n: running[p.id] })) : t('Looks good')}</span></div>
          ))}
        </div>
      )}
      {[...new Set(suggestions.map((s) => s.pass!))].map((pass) => {
        const all = suggestions.filter((s) => s.pass === pass);
        const shown = more.includes(pass) ? all : all.slice(0, 5);
        return <div key={pass} className="mb-2"><div className="mb-1 text-[12px] font-semibold">{pass}</div>{shown.map((f) => <Suggestion key={f.key} f={f} />)}{all.length > 5 && !more.includes(pass) && <button className="btn-plain" onClick={() => setMore([...more, pass])}>{t('Show more')}</button>}</div>;
      })}
      {setup ? (
        <div className="card p-2.5" data-testid="ai-setup">
          <div className="mb-1 text-[12.5px] font-semibold">{t('What should the AI look at?')}</div>
          {AI_PASSES.map((p) => <label key={p.id} className="flex min-h-9 items-center gap-2 text-[13px]"><input type="checkbox" className="h-4 w-4 accent-[#0c7742]" checked={ticked.includes(p.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, p.id] : ticked.filter((x) => x !== p.id))} />{p.label}</label>)}
          {needsPurpose && <div className="mt-2"><label className="lbl" htmlFor="purpose">{t('In one sentence, what is this flow for?')}</label><input id="purpose" className="fld" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t('For example: sign new mothers up for weekly nutrition tips')} data-testid="purpose" /><div className="hlp">{t('Saved with the flow, so you are asked once.')}</div></div>}
          <div className="mt-2 flex gap-1"><button className="btn-main" disabled={!ticked.length || (needsPurpose && !purpose.trim())} onClick={run} data-testid="ai-run">{t('Start review')}</button><button className="btn-plain" onClick={() => setSetup(false)}>{t('Cancel')}</button></div>
        </div>
      ) : <button className="btn-quiet w-full" onClick={() => setSetup(true)} data-testid="ask-ai"><Icon name="Sparkles" size={14} />{review ? t('Ask AI to review again') : t('Ask AI to review')}</button>}
      <div className="hlp">{t('Suggestions never stop a flow going live, and nothing changes unless you apply it.')}</div>
    </Section>
  );
}

/** Mocked figures for the day after an update, next to the same figures for the version before. */
function SinceUpdating() {
  const updatedAt = useStore((s) => s.pub.updatedAt);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getSinceUpdating>> | null>(null);
  useEffect(() => { void getSinceUpdating().then(setStats); }, []);
  if (!updatedAt || Date.now() - updatedAt > 86400000 || !stats) return null;
  const cell = (label: string, now: number, was: number) => <div className="flex-1"><div className="text-[18px] font-semibold">{now}</div><div className="text-[11.5px] text-mute">{label}</div><div className="text-[11px] text-mute">{t('was {{n}}', { n: was })}</div></div>;
  return (
    <Section title={t('Since updating')} testid="since-updating">
      <div className="card flex gap-2 p-3">{cell(t('Started'), stats.started, stats.before.started)}{cell(t('Completed'), stats.completed, stats.before.completed)}{cell(t('Errors'), stats.errors, stats.before.errors)}</div>
      <div className="hlp">{t('Sample figures. Shown for 24 hours after an update, compared with the version before.')}</div>
    </Section>
  );
}

export function ReadinessPanel() {
  const { readiness, fs, pub } = useJourney();
  const set = useStore((s) => s.set);
  const blockers = groupFindings(blockersOf(readiness));
  const advisories = groupFindings(advisoriesOf(readiness));
  const aside = setAsideOf(readiness);
  return (
    <aside className="flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-page" aria-label={t('Readiness')} data-testid="readiness-panel">
      <div className="flex items-start gap-2 border-b border-line bg-white px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold" data-testid="readiness-title">{panelTitle(fs, pub.rev)}</h2>
          <div className="mt-0.5 text-[12px] leading-snug text-mute">{t('Checked as you build. Only ‘Must fix’ stops a flow going live.')}</div>
        </div>
        <button className="ib !h-9 !w-9" onClick={() => set({ side: null, highlight: null })} aria-label={t('Close panel')}><Icon name="X" size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <SinceUpdating />
        {blockers.length > 0 && <Section title={t('Must fix before going live')} count={blockersOf(readiness).length} testid="must-fix">{blockers.map((r) => <Row key={r.code} row={r} />)}</Section>}
        {(advisories.length > 0 || aside.length > 0) && (
          <Section title={t('Worth a look')} count={advisories.length || undefined} testid="worth-a-look">
            {advisories.map((r) => <Row key={r.code} row={r} />)}
            {aside.length > 0 && (
              <details className="card px-2.5 py-1 text-[12.5px]" data-testid="set-aside-list">
                <summary className="flex min-h-9 cursor-pointer items-center">{t('Set aside ({{n}})', { n: aside.length })}</summary>
                {aside.map((f) => <div key={f.key} className="border-t border-line py-1.5"><div className="font-medium">{f.title}</div>{f.setAside?.note && <div className="text-mute">{f.setAside.note}</div>}<button className="btn-plain !px-2" onClick={() => bringBack(f)}>{t('Bring back')}</button></div>)}
              </details>
            )}
          </Section>
        )}
        <DependsOn />
        <TriedSoFar />
        <AiReview />
      </div>
    </aside>
  );
}
