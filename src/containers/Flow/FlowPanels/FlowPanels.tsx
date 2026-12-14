// Dialogs around the editor: draft history, flow settings, translation checklist, import and export.
import { useMemo, useRef, useState } from 'react';
import { t } from 'i18next';
import { flowsIn, fromGlific } from '../../../services/GlificFlowJson';
import { flowFile } from '../../../services/FlowSync';
import { autoTranslate } from '../FlowAssistant/FlowAssistant';
import { KeywordInput } from '../Publish/PublishSheets';
import { behindOf, langsStarted } from '../../../common/FlowEngine';
import { canEdit, freshJourney, useStore } from '../../../store/FlowStore';
import { Button, Check, Dialog, Icon, Row, Sel } from '../../../components/UI/UI';

/** Each change to the draft, newest first, with a way back to it. Shown inside the Draft card of Version history. */
export function RevisionList({ onRestore }: { onRestore?: () => void }) {
  const revs = useStore((s) => s.revisions);
  const restore = useStore((s) => s.restore);
  const editable = useStore(canEdit);
  if (!revs.length) return <p className="text-[12.5px] text-mute" data-testid="revisions">{t('No changes in this session yet.')}</p>;
  return (
    <ol className="max-h-72 overflow-auto" data-testid="revisions">
      {revs.map((r, i) => (
        <li key={r.id} className="flex min-h-11 items-center gap-2 border-t border-line py-1 text-[12.5px] first:border-t-0">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{r.label}</div>
            <div className="text-[11.5px] text-mute">{new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {r.label.startsWith('AI') ? t('Assistant') : r.by} · {t('{{n}} steps', { n: r.flow.nodes.length })}</div>
          </div>
          {i === 0 ? <span className="px-2 text-[12px] font-medium text-[#0b5c34]">{t('Current')}</span> : <button className="btn-plain" disabled={!editable} onClick={() => { restore(r); onRestore?.(); }} data-testid="revision-restore">{t('Restore')}</button>}
        </li>
      ))}
    </ol>
  );
}

/* ---------------- dialogs ---------------- */
export function FlowSettings({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const pub = useStore((s) => s.pub);
  const editable = useStore(canEdit);
  const { commit, setPub } = useStore.getState();
  const set = (p: any) => commit('Edited flow settings', (f) => void Object.assign(f, p));
  const tog = (k: string, v: boolean) => commit('Edited flow settings', (f) => void (f.settings[k] = v));
  // the answers given at the first live publish, kept in step with the flow's own settings so they export with it
  const behave = (v: NonNullable<typeof pub.settings>) => { setPub({ settings: v }); commit('Edited flow settings', (f) => { f.settings.ignoreKeywords = v.onOtherKeyword === 'ignore'; f.settings.background = v.runInBackground; }); };
  return (
    <Dialog open onClose={onClose} title={t('Flow settings')} footer={<Button onPress={onClose}>{t('Done')}</Button>}>
      {!editable && <div className="mb-2 rounded-lg bg-[#fdf3e3] px-2.5 py-1.5 text-[12.5px] text-[#92400e]" role="status">{t('You are viewing version {{n}}. Go back to the draft to change settings.', { n: pub.viewing })}</div>}
      <fieldset disabled={!editable} className="contents">
        <Row label={t('Channel')} help={t('A flow stays on the channel it was created for')}><Sel value={flow.channel} onChange={() => {}} options={['WhatsApp', 'Web']} disabled /></Row>
        <Row label={t('Name *')}><input className="fld" value={flow.name} onChange={(e) => set({ name: e.target.value })} /></Row>
        <Row><KeywordInput /></Row>
        <Row label={t('Description')} help={t('What this flow is for and who owns it. Shown to teammates and in the flow summary.')}><textarea className="fld" rows={2} value={flow.description} onChange={(e) => set({ description: e.target.value })} /></Row>
        {pub.settings ? (
          <>
            <Row label={t('If someone types another keyword while in this flow')}><Sel value={pub.settings.onOtherKeyword} onChange={(v) => behave({ ...pub.settings!, onOtherKeyword: v as 'switch' | 'ignore' })} options={[{ id: 'switch', label: t('Switch to that flow') }, { id: 'ignore', label: t('Ignore it and stay here') }]} /></Row>
            <Row help={t("The flow runs without interrupting the contact's current conversation.")}><Check checked={pub.settings.runInBackground} onChange={(v) => behave({ ...pub.settings!, runInBackground: v })}>{t('Run this flow in the background')}</Check></Row>
          </>
        ) : <div className="hlp">{t('How the flow behaves when someone sends another keyword is asked once, the first time it is published as the live version.')}</div>}
        <div className="grid grid-cols-2 gap-x-3">
          <Row><Check checked={flow.settings.pinned} onChange={(v) => tog('pinned', v)}>{t('Is pinned?')}</Check></Row>
          <Row help={t('Bypass validation for results fetched dynamically via the resumeFlow API.')}><Check checked={flow.settings.skipValidation} onChange={(v) => tog('skipValidation', v)}>{t('Skip Validation')}</Check></Row>
        </div>
      </fieldset>
      {pub.liveVersion && <div className="hlp">{t('These are the draft’s settings. End users get them when the draft is published as the live version.')}</div>}
    </Dialog>
  );
}

/** Translation in one place. It opens on the one thing most people came for: fill in everything that is not translated yet. */
export function TranslateDialog({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const lang = useStore((s) => s.lang);
  const set = useStore((s) => s.set);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState(false);
  const LANGS = useStore((s) => s.assets.languages);
  // a language nobody has started is offered below, not counted as work that is waiting
  const started = langsStarted(flow);
  const rows = useMemo(() => LANGS.map((l) => ({ lang: l, on: started.includes(l), ...behindOf(flow, l) })), [flow, LANGS]); // eslint-disable-line
  const lacking = rows.filter((r) => r.on && r.missing > 0);
  const old = rows.filter((r) => r.stale > 0);
  const missing = lacking.reduce((n, r) => n + r.missing, 0);
  const stale = old.reduce((n, r) => n + r.stale, 0);
  const names = (list: typeof rows) => (list.length > 3 ? t('{{first}} and {{n}} more', { first: list.slice(0, 2).map((r) => r.lang).join(', '), n: list.length - 2 }) : list.map((r) => r.lang).join(', '));
  const run = async (what: 'missing' | 'stale') => {
    setBusy(what);
    for (const r of what === 'missing' ? lacking : old) await autoTranslate(r.lang, undefined, what === 'stale');
    setBusy('');
  };
  const begin = async (l: string) => { setBusy(l); await autoTranslate(l); setBusy(''); };
  return (
    <Dialog open onClose={onClose} wide title={t('Translate this flow')} footer={<Button onPress={onClose}>{t('Done')}</Button>}>
      <div className={`rounded-xl border p-3 ${missing ? 'border-brand/40 bg-hover' : 'border-line bg-page'}`} data-testid="translate-recommended">
        {missing > 0 ? (
          <>
            <div className="mb-0.5 text-[11px] font-semibold tracking-wider text-brand uppercase">{t('Recommended')}</div>
            <div className="text-[14.5px] font-semibold">{missing > 1 ? t('{{n}} texts are not translated yet', { n: missing }) : t('{{n}} text is not translated yet', { n: missing })}</div>
            <div className="mt-0.5 mb-2.5 text-[12.5px] text-ink/80">{t('In {{languages}}. Auto-translate fills in only what is empty and leaves the translations you already have alone. You can check every one on the flow afterwards, and undo it.', { languages: names(lacking) })}</div>
            <button className="btn-main" disabled={!!busy} onClick={() => run('missing')} data-testid="auto-translate-all"><Icon name={busy === 'missing' ? 'LoaderCircle' : 'Sparkles'} size={14} className={busy === 'missing' ? 'spin' : ''} />{busy === 'missing' ? t('Translating…') : t('Auto-translate everything untranslated')}</button>
          </>
        ) : started.length ? (
          <div className="flex items-center gap-2 text-[13.5px] font-semibold"><Icon name="CircleCheck" size={16} color="#0c7742" />{t('Everything is translated in {{languages}}.', { languages: started.join(', ') })}</div>
        ) : (
          <div className="text-[13px]"><b>{t('This flow is only in its default language.')}</b> {t('Choose a language below to translate it.')}</div>
        )}
        {stale > 0 && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2 text-[12.5px]" data-testid="translate-stale">
            <Icon name="TriangleAlert" size={13} className="shrink-0 text-amber" />
            <span className="flex-1">{t('{{n}} translations in {{languages}} are out of date: the default text changed after they were written.', { n: stale, languages: names(old) })}</span>
            <button className="ai-btn shrink-0" disabled={!!busy} onClick={() => run('stale')} data-testid="auto-translate-stale">{busy === 'stale' ? t('Translating…') : t('Translate them again')}</button>
          </div>
        )}
      </div>

      <div className="mt-3 mb-1 text-[12.5px] font-semibold">{t('By language')}</div>
      <div className="overflow-hidden rounded-xl border border-line" data-testid="translate-langs">
        {rows.map((r) => {
          const pct = r.total ? Math.round(((r.total - r.missing) / r.total) * 100) : 100;
          return (
            <div key={r.lang} className={`flex items-center gap-3 border-b border-line px-3 py-1.5 last:border-0 ${lang === r.lang ? 'bg-hover' : 'bg-white'}`} data-testid={`translate-row-${r.lang}`}>
              <div className="w-20 text-[13px] font-medium">{r.lang}</div>
              {r.on ? (
                <>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/70"><div className={`h-full rounded-full ${pct === 100 ? 'bg-brand' : 'bg-amber'}`} style={{ width: `${pct}%` }} /></div>
                  <div className="w-40 text-right text-[12px] text-mute">{t('{{done}} of {{total}}', { done: r.total - r.missing, total: r.total })}{r.stale > 0 && <span className="text-[#92400e]"> · {t('{{n}} out of date', { n: r.stale })}</span>}</div>
                  <button className="w-32 text-right text-[12px] font-medium text-brand hover:underline" onClick={() => { set({ lang: r.lang }); onClose(); }} data-testid={`review-${r.lang}`}>{t('Review on the flow')}</button>
                </>
              ) : (
                <>
                  <div className="flex-1 text-[12px] text-mute">{t('Not started')}</div>
                  <button className="w-32 text-right text-[12px] font-medium text-brand hover:underline disabled:opacity-40" disabled={!!busy || !r.total} onClick={() => begin(r.lang)} data-testid={`auto-${r.lang}`}>{busy === r.lang ? t('Translating…') : t('Auto-translate')}</button>
                </>
              )}
            </div>
          );
        })}
      </div>

      <button className="mt-3 flex items-center gap-1 text-[12.5px] font-medium text-brand" onClick={() => setMore(!more)} aria-expanded={more} data-testid="translate-more"><Icon name={more ? 'ChevronDown' : 'ChevronRight'} size={13} />{t('Work in a spreadsheet instead')}</button>
      {more && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {([['Download', t('Export translations (CSV)')], ['Sparkles', t('Export with auto translate (CSV)')], ['Upload', t('Import translations (CSV)')]] as const).map(([icon, label]) => (
            <button key={label} className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] hover:bg-page" onClick={() => setNote(t('“{{label}}” is not wired up in this prototype.', { label }))}><Icon name={icon} size={13} />{label}</button>
          ))}
        </div>
      )}
      {note && <div className="mt-2 rounded-lg bg-page px-2.5 py-1.5 text-[12px] text-mute">{note}</div>}
    </Dialog>
  );
}

export function exportFlow() {
  const st = useStore.getState();
  const blob = new Blob([JSON.stringify(flowFile(st.flow), null, 2)], { type: 'application/json' });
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
      if (!flowsIn(j).length) return setErr(t('This file has no flows in it. Use the file you get from “Export flow” in Glific.'));
      setRaw(j);
    } catch { setErr(t('This file is not valid JSON.')); }
  };
  const go = () => {
    const { flow, assets: a, report: r } = result;
    useStore.setState((s) => ({ flow, assets: { ...s.assets, ...a }, past: [], future: [], revisions: [], selectedId: null, editing: null, pub: freshJourney(), highlight: null, lang: 'base', side: 'assistant', focusTick: s.focusTick + 1,
      chat: [{ id: 'imp' + Date.now(), from: 'ai', text: `${t('Imported “{{name}}”: {{nodes}} Glific nodes became {{steps}} steps.', { name: r.name, nodes: r.glificNodes, steps: r.steps })}${r.languages.length ? ` ${t('Translations loaded: {{languages}}.', { languages: r.languages.join(', ') })}` : ''}${r.notes.length ? `\n\n${t('What changed on the way in:')}\n${r.notes.map((n: string) => `• ${n}`).join('\n')}` : ` ${t('Everything mapped one to one.')}`}\n\n${t('Positions come from the original flow. Use “Tidy up” if steps overlap, and open Review to see what needs fixing before publishing.')}` }] }));
    onClose();
  };
  const r = result?.report;
  return (
    <Dialog open onClose={onClose} wide title={t('Import a flow from Glific')} footer={<><Button variant="tertiary" onPress={onClose}>{t('Cancel')}</Button><Button isDisabled={!r} onPress={go} data-testid="import-go">{t('Import and replace current flow')}</Button></>}>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={(e) => read(e.target.files?.[0])} data-testid="import-file" />
      <button className={`flex w-full flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center ${over ? 'border-brand bg-hover' : 'border-[#b9e4cc] bg-page'}`} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files?.[0]); }}>
        <Icon name="Upload" size={20} color="#119656" />
        <span className="text-[13.5px] font-semibold">{file || t('Choose a flow file, or drop it here')}</span>
        <span className="text-[12px] text-mute">{t('The .json file from More → Export flow in Glific. It is read in your browser only and not uploaded anywhere.')}</span>
      </button>
      {err && <div className="mt-2 rounded-lg bg-red/10 px-2.5 py-1.5 text-[12.5px] text-red">{err}</div>}
      {flows.length > 1 && (
        <div className="mt-3">
          <div className="mb-1 text-[12.5px] font-semibold">{t('This file has {{n}} flows. Which one?', { n: flows.length })}</div>
          <div className="max-h-36 overflow-auto rounded-xl border border-line">
            {flows.map((f, i) => <button key={i} className={`flex w-full items-center gap-2 border-b border-line px-2.5 py-1.5 text-left text-[13px] last:border-0 ${i === pick ? 'bg-hover font-medium' : 'bg-white'}`} onClick={() => setPick(i)}><span className={`h-3 w-3 rounded-full border ${i === pick ? 'border-brand bg-brand' : 'border-mute/50'}`} />{f.name}<span className="flex-1" /><span className="text-[11.5px] text-mute">{t('{{n}} nodes', { n: f.nodes })}</span></button>)}
          </div>
        </div>
      )}
      {result?.error && <div className="mt-2 rounded-lg bg-red/10 px-2.5 py-1.5 text-[12.5px] text-red">{t('This flow could not be read:')} {result.error}</div>}
      {r && (
        <div className="mt-3 text-[13px]" data-testid="import-report">
          <div className="font-semibold">{r.name}</div>
          <div className="text-mute">{t('{{nodes}} Glific nodes → {{steps}} steps', { nodes: r.glificNodes, steps: r.steps })}{r.languages.length ? ` · ${t('translations: {{languages}}', { languages: r.languages.join(', ') })}` : ''}</div>
          <div className="mt-1.5 flex flex-wrap gap-1">{Object.entries(r.byType).sort((a: any, b: any) => b[1] - a[1]).map(([t, n]) => <span key={t} className="rounded-full bg-page px-2 py-0.5 text-[11.5px]">{t} <b>{n as number}</b></span>)}</div>
          {r.notes.length > 0 && (
            <div className="mt-2 rounded-xl bg-amber/10 px-2.5 py-2 text-[12.5px]">
              <div className="mb-0.5 font-semibold text-amber">{t('Converted on the way in')}</div>
              <ul className="list-disc pl-4">{r.notes.map((n: string) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
