// The Review panel: checks, the optional AI test, and the two publish actions, in that order. Once there is a test
// version, a fourth block holds its link. The Review button opens the panel at the top; the Publish button opens the
// same panel at the publish block.
import { useEffect, useRef, useState } from 'react';
import { t } from 'i18next';
import { testLinkFor } from '../../../api';
import { Icon } from '../../../components/UI/UI';
import { groupFindings, ignoredOf, livePlan, sameAsTest, worthALookOf, type FindingRow } from '../../../common/Publish';
import { bringBack, ignoreFindings, openReview, openTestLink, runAiTest, showFinding, showFirstMustFix, switchTestLink } from '../../../services/Journey';
import { useStore } from '../../../store/FlowStore';
import { SampleQr, ShareActions } from './PublishSheets';
import { ago, clockTime, useJourney } from './useJourney';

const LEVEL = {
  must_fix: { icon: 'OctagonAlert', color: '#b42318', word: t('Must fix') },
  worth_a_look: { icon: 'TriangleAlert', color: '#b45309', word: t('Worth a look') },
};
/** The title of a row that stands for several findings of the same kind. */
const groupTitle = (code: string, n: number, first: string) => ({
  required_field_empty: t('{{n}} steps are missing something', { n }),
  saved_info_missing: t('{{n}} pieces of saved info were deleted', { n }),
  saved_info_may_be_empty: t('{{n}} pieces of saved info can be empty', { n }),
  template_rejected: t('{{n}} templates were rejected by WhatsApp', { n }),
  template_pending: t('{{n}} templates are waiting for WhatsApp', { n }),
  template_category_changed: t('WhatsApp changed the category of {{n}} templates', { n }),
  form_not_published: t('{{n}} WhatsApp forms are not published', { n }),
  target_deleted: t('{{n}} things this flow uses no longer exist', { n }),
  keyword_clash: t('{{n}} keywords already start another flow', { n }),
  outside_24h_no_template: t('{{n}} messages would be refused by WhatsApp', { n }),
  translation_missing: t('{{n}} languages are incomplete', { n }),
  reply_words_narrow: t('{{n}} questions accept only one way of answering', { n }),
  loop_limit: t('{{n}} steps could repeat too often', { n }),
} as Record<string, string>)[code] || `${first} (${n})`;

const Block = ({ title, children, testid, innerRef }: { title: string; children: React.ReactNode; testid: string; innerRef?: React.Ref<HTMLElement> }) => (
  <section ref={innerRef} className="mb-3 scroll-mt-2 rounded-xl border border-line bg-white p-3" data-testid={testid}>
    <h3 className="mb-2 text-[14px] font-semibold">{title}</h3>
    {children}
  </section>
);
const Group = ({ title, count, children, testid }: { title: string; count: number; children: React.ReactNode; testid: string }) => (
  <div className="mb-2" data-testid={testid}>
    <h4 className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-mute uppercase">{title}<span className="rounded-full bg-line/70 px-1.5 text-[10.5px] text-ink">{count}</span></h4>
    {children}
  </div>
);

function Row({ row }: { row: FindingRow }) {
  const [open, setOpen] = useState(false);
  const set = useStore((s) => s.set);
  const first = row.findings[0];
  const many = row.findings.length > 1;
  const lv = LEVEL[row.level];
  const lines = many ? row.findings.map((f) => ({ f, stepId: f.stepIds[0], text: f.title })) : (first.lines?.length ? first.lines : first.stepIds.map((stepId) => ({ stepId, text: '' }))).filter((l) => l.text).map((l) => ({ f: first, ...l }));
  const count = many ? row.findings.length : first.stepIds.length;
  const expandable = lines.length > 1;
  const title = many ? groupTitle(row.code, count, first.title) : first.title;
  return (
    <div className="mb-1.5 rounded-xl border border-line bg-page/60 p-1" data-testid={`row-${row.code}`}>
      <button className="row-btn" onClick={() => showFinding(first)} aria-label={t('{{level}}: {{title}}. Show the step.', { level: lv.word, title })} data-testid="show-step">
        <Icon name={lv.icon} size={16} color={lv.color} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-snug font-semibold">{title}</span>
          <span className="mt-0.5 block text-[12px] leading-snug text-ink/75">{first.why}</span>
        </span>
        {count > 1 && <span className="shrink-0 rounded-full bg-line/70 px-1.5 text-[11px] font-semibold" aria-label={t('{{n}} steps', { n: count })}>{count}</span>}
      </button>
      {lines.length === 1 && <div className="px-2 pb-1 pl-8 text-[12px] text-mute">{lines[0].text}</div>}
      {expandable && open && (
        <ul className="mb-1 ml-8 border-l border-line pl-2" data-testid="row-lines">
          {lines.map((l, i) => <li key={i}><button className="row-btn !py-1.5 text-[12.5px]" onClick={() => showFinding(l.f, l.stepId)}><Icon name="CornerDownRight" size={13} className="mt-0.5 shrink-0 text-mute" /><span>{l.text}</span></button></li>)}
        </ul>
      )}
      {(expandable || row.level === 'worth_a_look') && (
        <div className="flex flex-wrap items-center gap-1 px-1 pb-0.5">
          {expandable && <button className="btn-plain" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="expand">{open ? t('Hide steps') : t('Show {{n}} steps', { n: lines.length })}</button>}
          {row.code === 'translation_missing' && <button className="btn-plain" onClick={() => set({ sheet: 'translate' })} data-testid="row-translate">{t('Translate')}</button>}
          {row.level === 'worth_a_look' && <button className="btn-plain !text-ink/70" onClick={() => ignoreFindings(row.findings)} data-testid="ignore">{t('ignore this')}</button>}
        </div>
      )}
    </div>
  );
}

function Checks({ onNudge }: { onNudge: () => void }) {
  const { findings, mustFix, checkedAt } = useJourney();
  const must = groupFindings(mustFix);
  const look = groupFindings(worthALookOf(findings));
  const ignored = ignoredOf(findings);
  return (
    <Block title={t('Checks')} testid="checks">
      {must.length > 0 && <Group title={t('Must fix')} count={must.length} testid="must-fix">{must.map((r) => <Row key={r.code} row={r} />)}</Group>}
      {look.length > 0 && <Group title={t('Worth a look')} count={look.length} testid="worth-a-look">{look.map((r) => <Row key={r.code} row={r} />)}</Group>}
      {ignored.length > 0 && (
        <details className="mb-2 rounded-xl border border-line px-2.5 py-1 text-[12.5px]" data-testid="ignored-list">
          <summary className="flex min-h-11 cursor-pointer items-center">{t('Ignored ({{n}})', { n: ignored.length })}</summary>
          {ignored.map((f) => <div key={f.key} className="flex items-center gap-2 border-t border-line py-1"><span className="min-w-0 flex-1">{f.title}</span><button className="btn-plain" onClick={() => bringBack(f)} data-testid="bring-back">{t('Bring back')}</button></div>)}
          <p className="hlp mb-1">{t('An ignored item comes back by itself if its step changes.')}</p>
        </details>
      )}
      {must.length === 0 ? (
        <>
          <p className="flex items-start gap-2 rounded-xl bg-[#e3f3ea] px-2.5 py-2 text-[13px] text-[#0b5c34]" role="status" data-testid="checks-passed">
            <Icon name="CircleCheck" size={16} className="mt-0.5 shrink-0" />
            <span><span className="font-semibold">{t('Checks passed · no known errors')}</span><span className="block text-[12px]">{t('Last checked {{time}}', { time: clockTime(checkedAt) })}</span></span>
          </p>
          <button className="btn-plain mt-1 !px-1" onClick={onNudge} data-testid="ai-nudge">{t('Next: let AI test this flow')}<Icon name="ArrowDown" size={13} /></button>
        </>
      ) : <p className="hlp">{t('Checks run by themselves every time the draft changes. A row goes away as soon as it is fixed.')}</p>}
    </Block>
  );
}

function AiTest({ innerRef }: { innerRef: React.Ref<HTMLElement> }) {
  const { mustFix, pub } = useJourney();
  const [busy, setBusy] = useState(false);
  const passed = mustFix.length === 0;
  const run = pub.aiTest;
  const today = run && new Date(run.ranAt).toDateString() === new Date().toDateString();
  return (
    <Block title={t('AI test (optional)')} testid="ai-test" innerRef={innerRef}>
      <button className="btn-quiet w-full" disabled={!passed || busy} aria-describedby="ai-test-help" onClick={async () => { setBusy(true); try { await runAiTest(); } finally { setBusy(false); } }} data-testid="ai-test-btn"><Icon name="Sparkles" size={14} />{t('Let AI test this flow')}</button>
      <p className="hlp" id="ai-test-help" data-testid="ai-test-help">{passed ? t('Opens Glific AI, which drafts test scenarios, runs them on your draft in simulation, and lists suggestions there. You can skip this.') : t('Available when checks pass')}</p>
      {run && <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px]" data-testid="ai-test-line"><Icon name="ListChecks" size={14} className="shrink-0 text-mute" />{t('AI test run {{when}} · {{n}} scenarios · {{s}} suggestions', { when: today ? t('today') : ago(run.ranAt), n: run.scenarios, s: run.suggestions })}</p>}
    </Block>
  );
}

function Publish({ innerRef }: { innerRef: React.Ref<HTMLElement> }) {
  const { mustFix, fs } = useJourney();
  const set = useStore((s) => s.set);
  const n = groupFindings(mustFix).length;
  const plan = livePlan(fs);
  const noTest = n > 0 ? '' : sameAsTest(fs) ? t('The draft is the same as test version {{n}}.', { n: fs.testVersion!.number }) : '';
  const noLive = n > 0 ? '' : plan.from === 'none' ? t('The draft is the same as the live version.') : '';
  return (
    <Block title={t('Publish this draft')} testid="publish-block" innerRef={innerRef}>
      {n > 0 && (
        <p className="mb-2 flex flex-wrap items-center gap-x-2 rounded-xl bg-[#fdecec] px-2.5 py-1 text-[13px] font-medium text-[#b42318]" role="status" data-testid="fix-nudge">
          <Icon name="OctagonAlert" size={15} className="shrink-0" />
          <span className="flex-1">{n === 1 ? t('Fix 1 item before publishing') : t('Fix {{n}} items before publishing', { n })}</span>
          <button className="btn-plain !text-[#b42318] underline" onClick={showFirstMustFix} data-testid="fix-show-me">{t('Show me')}</button>
        </p>
      )}
      <button className="btn-quiet w-full" disabled={n > 0 || !!noTest} aria-describedby="pub-test-help" onClick={() => set({ sheet: 'publish_test', sheetArg: null })} data-testid="publish-test">{t('Publish as test version')}</button>
      <p className="hlp mb-2.5" id="pub-test-help">{noTest || t('For your team to try. End users are not affected.')}</p>
      <button className="btn-main w-full" disabled={n > 0 || !!noLive} aria-describedby="pub-live-help" onClick={() => set({ sheet: 'publish_live', sheetArg: null })} data-testid="publish-live">{t('Publish as live version')}</button>
      <p className="hlp" id="pub-live-help">{noLive || t('End users get this version.')}</p>
    </Block>
  );
}

/** The live version, with the ways to share it, so they are one press on "Publish" away. */
function LiveVersion() {
  const { fs } = useJourney();
  const v = fs.liveVersion!;
  return (
    <Block title={t('Live version')} testid="live-version-block">
      <p className="mb-2 text-[13px]" data-testid="live-version-line"><span className="font-semibold">{t('Version {{n}} is live', { n: v.number })}</span> · {t('published {{when}}', { when: ago(v.madeLiveAt!) })}</p>
      <p className="lbl">{t('Share it with your users')}</p>
      <ShareActions stacked />
    </Block>
  );
}

/** The test version's link: a drafted message to copy, a QR code, and the switch that turns the link on and off. */
function TestVersion({ innerRef }: { innerRef: React.Ref<HTMLElement> }) {
  const { fs } = useJourney();
  const v = fs.testVersion!;
  const link = testLinkFor(fs.channel, fs.testKeyword!);
  const drafted = t('Please test {{flow}} (test version {{n}}) and tell me if anything looks wrong: {{link}}', { flow: v.definition.name, n: v.number, link });
  const [message, setMessage] = useState(drafted);
  const [done, setDone] = useState('');
  useEffect(() => { setMessage(drafted); setDone(''); }, [drafted]);
  const on = fs.testLinkEnabled;
  const copy = () => { navigator.clipboard?.writeText(message).catch(() => {}); setDone(t('Message copied.')); };
  const download = () => {
    const svg = document.querySelector('[data-testid=test-qr] svg')?.outerHTML;
    if (!svg) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    a.download = `${v.definition.name.replace(/\s+/g, '_')}_test_version_${v.number}_qr.svg`;
    a.click();
    setDone(t('QR code downloaded.'));
  };
  return (
    <Block title={t('Test version')} testid="test-version-block" innerRef={innerRef}>
      <p className="mb-2 text-[13px]" data-testid="test-version-line"><span className="font-semibold">{t('Test version {{n}}', { n: v.number })}</span> · {t('published {{when}}', { when: ago(v.createdAt) })}</p>
      <div className="mb-2 flex min-h-11 items-center gap-2">
        <button role="switch" aria-checked={on} aria-label={t('Test link')} className={`relative h-7 w-12 after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] shrink-0 rounded-full transition-colors ${on ? 'bg-[#0c7742]' : 'bg-[#9aa5a0]'}`} onClick={() => switchTestLink(!on)} data-testid="test-link-switch"><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left] ${on ? 'left-[22px]' : 'left-0.5'}`} /></button>
        <span className="text-[13px] font-medium" data-testid="test-link-state">{on ? t('Test link on') : t('Test link off')}</span>
      </div>
      {on ? (
        <>
          <label className="lbl" htmlFor="test-message">{t('Message for your team')}</label>
          <textarea id="test-message" className="fld" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="test-message" />
          <p className="hlp">{fs.channel === 'web' ? t('The link opens the web chat running this test version.') : t('The link opens WhatsApp with the test keyword “{{kw}}” typed in.', { kw: fs.testKeyword })}</p>
          <button className="btn-quiet mt-1.5 w-full" onClick={copy} data-testid="copy-message"><Icon name="Copy" size={14} />{t('Copy message')}</button>
          <div className="mt-2.5 flex items-center gap-3">
            <div className="shrink-0 rounded-xl border border-line bg-white p-1.5" data-testid="test-qr"><SampleQr text={link} size={96} /></div>
            <div className="min-w-0 text-[12px] text-mute">
              <p>{t('The QR code opens the same link.')}</p>
              <p className="mt-0.5">{t('Sample code for the prototype. It does not scan.')}</p>
              <button className="btn-quiet mt-1.5" onClick={download} data-testid="download-qr"><Icon name="Download" size={14} />{t('Download')}</button>
            </div>
          </div>
          <button className="btn-plain mt-1.5 !px-1" onClick={openTestLink} data-testid="open-test-link"><Icon name="Smartphone" size={14} />{t('See what a tester sees')}</button>
        </>
      ) : <p className="rounded-xl bg-[#eef0ee] px-2.5 py-2 text-[13px] text-[#4b5563]" role="status" data-testid="test-link-off">{t('This test link is turned off.')} <span className="block text-[12px]">{t('The test keyword “{{kw}}” does not respond. Turn the link on and the same link works again.', { kw: fs.testKeyword })}</span></p>}
      {done && <p className="mt-1.5 text-[12.5px] font-medium text-[#0b5c34]" role="status" data-testid="test-status">{done}</p>}
      <p className="hlp mt-2">{t('Found a problem? Change the draft, then publish as test version again. The same link then serves the new version.')}</p>
    </Block>
  );
}

const Shell = ({ title, sub, testid, onClose, closeLabel, scroller, children, footer }: { title: string; sub: string; testid: string; onClose: () => void; closeLabel: string; scroller: React.Ref<HTMLDivElement>; children: React.ReactNode; footer?: React.ReactNode }) => (
  <aside className="flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-page" aria-label={title} data-testid={testid}>
    <div className="flex items-start gap-2 border-b border-line bg-white px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <div className="mt-0.5 text-[12px] leading-snug text-mute">{sub}</div>
      </div>
      <button className="ib !h-11 !w-11" onClick={onClose} aria-label={closeLabel}><Icon name="X" size={16} /></button>
    </div>
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto p-3">{children}</div>
    {footer}
  </aside>
);

/** Review: what the checks found and the optional AI test. Publishing has its own panel, one press away at the bottom. */
export function ReviewPanel() {
  const { mustFix } = useJourney();
  const set = useStore((s) => s.set);
  const focus = useStore((s) => s.reviewFocus);
  const scroller = useRef<HTMLDivElement>(null);
  const ai = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focus.block === 'ai') ai.current?.scrollIntoView({ block: 'start' });
    else scroller.current?.scrollTo({ top: 0 });
  }, [focus.tick]); // eslint-disable-line
  const n = groupFindings(mustFix).length;
  return (
    <Shell title={t('Review')} sub={t('Only “Must fix” items stop publishing. Everything else can be skipped.')} testid="review-panel" closeLabel={t('Close Review')} scroller={scroller} onClose={() => set({ side: null, highlight: null })}
      footer={
        <div className="border-t border-line bg-white p-3" data-testid="review-next">
          <p className={`mb-1.5 text-[12.5px] ${n ? 'font-medium text-[#b42318]' : 'text-[#0b5c34]'}`} role="status">{n === 0 ? t('Nothing stops you from publishing.') : n === 1 ? t('Fix 1 item before publishing') : t('Fix {{n}} items before publishing', { n })}</p>
          <button className="btn-quiet w-full" onClick={() => openReview('publish')} data-testid="to-publish">{t('Publish')}<Icon name="ArrowRight" size={14} /></button>
        </div>
      }>
      <Checks onNudge={() => openReview('ai')} />
      <AiTest innerRef={ai} />
    </Shell>
  );
}

/** Publish: the two publish buttons, then the live version with its share options and the test version with its link. */
export function PublishPanel() {
  const { fs, mustFix, checkedAt } = useJourney();
  const set = useStore((s) => s.set);
  const focus = useStore((s) => s.reviewFocus);
  const scroller = useRef<HTMLDivElement>(null);
  const publish = useRef<HTMLElement>(null);
  const test = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focus.block === 'test') test.current?.scrollIntoView({ block: 'start' });
    else scroller.current?.scrollTo({ top: 0 });
  }, [focus.tick]); // eslint-disable-line
  return (
    <Shell title={t('Publish')} sub={t('Choose who gets this draft: your team, or your end users.')} testid="publish-panel" closeLabel={t('Close Publish')} scroller={scroller} onClose={() => set({ side: null })}>
      {mustFix.length === 0 && (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-[#e3f3ea] px-2.5 py-1 text-[13px] text-[#0b5c34]" role="status" data-testid="publish-checks">
          <Icon name="CircleCheck" size={16} className="shrink-0" />
          <span className="flex-1"><span className="font-semibold">{t('Checks passed · no known errors')}</span><span className="block text-[12px]">{t('Last checked {{time}}', { time: clockTime(checkedAt) })}</span></span>
          <button className="btn-plain" onClick={() => openReview('top')} data-testid="open-review">{t('Review')}</button>
        </p>
      )}
      <Publish innerRef={publish} />
      {fs.liveVersion && <LiveVersion />}
      {fs.testVersion && <TestVersion innerRef={test} />}
    </Shell>
  );
}
