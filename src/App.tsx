import { useEffect, useMemo, useState } from 'react';
import { t } from 'i18next';
import { Assistant } from './containers/Flow/FlowAssistant/FlowAssistant';
import { CanvasDirection } from './containers/Flow/FlowCanvas/FlowCanvas';
import { validate } from './common/FlowEngine';
import { NodeEditor } from './containers/Flow/NodeEditor/NodeEditor';
import { useStore } from './store/FlowStore';
import { Phone } from './components/simulator/Simulator';
import { loadFlow } from './services/FlowSync';
import type { SampleFlowId } from './api/types';
import { exportFlow, FlowSettings, ImportDialog, IssuesPanel, PublishDialog, TranslateDialog } from './containers/Flow/FlowPanels/FlowPanels';
import glificMark from './assets/images/glific-mark.png';
import { Button, Chip, Icon, Pop } from './components/UI/UI';

function Header() {
  const flow = useStore((s) => s.flow);
  const phone = useStore((s) => s.phone);
  const published = useStore((s) => s.published);
  const set = useStore((s) => s.set);
  const [more, setMore] = useState(false);
  const [dlg, setDlg] = useState<'settings' | 'translate' | 'publish' | 'import' | null>(null);
  const load = async (id: SampleFlowId) => { const f = await loadFlow(id); useStore.setState({ flow: f, past: [], future: [], revisions: [], selectedId: null, published: null, chat: [] }); setMore(false); };
  const publishedAt = useStore((s) => s.publishedAt);
  const side = useStore((s) => s.side);
  const lang = useStore((s) => s.lang);
  const assets = useStore((s) => s.assets);
  const issues = useMemo(() => validate(flow, lang, assets).length, [flow, lang, assets]);
  const dirty = published !== flow;
  const when = publishedAt ? new Date(publishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const status = !published ? { c: '#6b7280', bg: '#eef0ee', t: t('Draft'), s: t('Never published') } : dirty ? { c: '#d97706', bg: '#fdf3e3', t: t('Unpublished changes'), s: t('Live version is from {{when}}', { when }) } : { c: '#119656', bg: '#e3f3ea', t: t('Published'), s: t('Live since {{when}}', { when }) };
  return (
    <div className="flex h-[58px] shrink-0 items-center gap-2 border-b border-line bg-page px-3">
      <button className="ib" aria-label={t('Back to flows')}><Icon name="ChevronLeft" size={18} /></button>
      <button className="min-w-0 text-left" onClick={() => setDlg('settings')} data-tip={t('Flow settings')}>
        <div className="flex items-center gap-1.5 truncate text-[15px] font-semibold">{flow.name}<Icon name="Settings2" size={13} className="text-mute" /></div>
        <div className="truncate text-[11.5px] text-mute">{t('Keywords: {{keywords}}', { keywords: flow.keywords || t('none') })}</div>
      </button>
      <Chip size="sm" variant="soft" color="success">{flow.channel}</Chip>
      <div className="ml-2 flex items-center gap-2 rounded-full py-1 pr-3 pl-2.5" style={{ background: status.bg }} data-testid="status">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: status.c }} />
        <span className="text-[13px] font-semibold" style={{ color: status.c }}>{status.t}</span>
        <span className="text-[12px] text-ink/70">{status.s}</span>
      </div>
      <div className="flex-1" />
      <div className="relative">
        <Button size="sm" variant="tertiary" onPress={() => setMore(!more)}>{t('More')}<Icon name="ChevronDown" size={13} /></Button>
        <Pop open={more} onClose={() => setMore(false)} className="top-full right-0 mt-1 w-56">
          {[
            [t('Import flow from Glific…'), () => { setDlg('import'); setMore(false); }],
            [t('Export flow'), () => { exportFlow(); setMore(false); }],
            [t('Reset flow count'), () => setMore(false)],
            [t('Share Responder Link'), () => setMore(false)],
            ['—', null],
            [t('Load sample: Registration'), () => load('registration')],
            [t('Load sample: large survey'), () => load('large-survey')],
            [t('Start with an empty flow'), () => load('empty')],
          ].map(([label, fn], i) => (fn ? <button key={i} className="block w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-hover" onClick={fn as any}>{label as string}</button> : <div key={i} className="my-1 border-t border-line" />))}
        </Pop>
      </div>
      <Button size="sm" variant={side === 'issues' ? 'secondary' : 'outline'} onPress={() => set({ side: side === 'issues' ? null : 'issues' })} data-testid="issues-btn"><Icon name="ShieldAlert" size={14} />{t('Issues')}{issues > 0 && <span className="rounded-full bg-amber px-1.5 text-[10.5px] leading-[16px] font-semibold text-white">{issues}</span>}</Button>
      <Button size="sm" variant="outline" onPress={() => setDlg('translate')} data-testid="translate-btn"><Icon name="Languages" size={14} />{t('Translate')}</Button>
      <Button size="sm" variant="outline" onPress={() => set({ phone: !phone })} data-testid="preview">{phone ? t('Hide preview') : t('Preview')}</Button>
      <Button size="sm" isDisabled={!!published && !dirty} onPress={() => setDlg('publish')} data-testid="publish">{published ? (dirty ? t('Publish changes') : t('Published')) : t('Publish')}</Button>
      {dlg === 'settings' && <FlowSettings onClose={() => setDlg(null)} />}
      {dlg === 'translate' && <TranslateDialog onClose={() => setDlg(null)} />}
      {dlg === 'publish' && <PublishDialog onClose={() => setDlg(null)} />}
      {dlg === 'import' && <ImportDialog onClose={() => setDlg(null)} />}
    </div>
  );
}

type NavItem = { icon: string; id: string; label: string; badge?: number };
// Information architecture from the Glific home design: three groups separated by dividers.
const NAV: NavItem[][] = [
  [{ icon: 'House', id: 'Home', label: t('Home') }, { icon: 'MessagesSquare', id: 'Chats', label: t('Chats'), badge: 11 }, { icon: 'Workflow', id: 'Flows', label: t('Flows') }],
  [{ icon: 'LibraryBig', id: 'Library', label: t('Library') }, { icon: 'Bot', id: 'AI assistants', label: t('AI assistants') }, { icon: 'ChartColumn', id: 'Data analytics', label: t('Data analytics') }],
  [{ icon: 'Users', id: 'Contacts', label: t('Contacts') }],
];
const ACTIVE = 'Flows';

function AppMenu() {
  const [open, setOpen] = useState(true);
  return (
    <nav className={`flex shrink-0 flex-col py-3 text-ink transition-[width] ${open ? 'w-[212px]' : 'w-[60px]'}`} aria-label={t('Main')} data-testid="app-menu">
      <div className={`mb-3 flex h-10 items-center gap-3 ${open ? 'px-4' : 'justify-center'}`}>
        <button className="ib !h-8 !w-8 !text-ink/70" onClick={() => setOpen(!open)} aria-label={open ? t('Collapse menu') : t('Expand menu')} data-testid="menu-toggle"><Icon name="PanelLeft" size={18} /></button>
        {open && <img src={glificMark} alt={t('Glific')} className="h-8 w-auto" />}
      </div>
      {NAV.map((group, gi) => (
        <div key={gi} className={`mx-2 flex flex-col gap-0.5 ${gi ? 'mt-2 border-t border-line pt-2' : ''}`}>
          {group.map(({ icon, id, label, badge }) => {
            const on = id === ACTIVE;
            return (
              <button key={id} className={`relative flex h-10 items-center gap-3 rounded-xl border-[1.5px] text-left text-[14.5px] ${open ? 'px-3' : 'justify-center'} ${on ? 'border-ink bg-white font-medium shadow-sm' : 'border-transparent text-ink/75 hover:bg-black/5'}`} aria-label={label} aria-current={on ? 'page' : undefined} data-tip={open ? undefined : label} data-testid={`nav-${id}`}>
                <Icon name={icon} size={18} className="shrink-0" />
                {open && <span className="flex-1 truncate">{label}</span>}
                {badge != null && (open
                  ? <span className="rounded-full bg-[#e5342f] px-1.5 text-[11px] leading-[18px] font-semibold text-white">{badge}</span>
                  : <span className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-[#e5342f]" />)}
              </button>
            );
          })}
        </div>
      ))}
      <div className="flex-1" />
      <button className={`mx-2 flex items-center gap-3 rounded-xl py-2 text-left hover:bg-black/5 ${open ? 'px-3' : 'justify-center'}`} aria-label={t('Wallet balance $4.32, about 2 days left')} data-tip={open ? undefined : t('$4.32 · About 2 days left')} data-testid="nav-wallet">
        <Icon name="Wallet" size={18} className="shrink-0" color="#b45309" />
        {open && <span className="min-w-0"><span className="block text-[14px] leading-tight font-semibold">$4.32</span><span className="block truncate text-[12.5px] text-[#b45309]">{t('About 2 days left')}</span></span>}
      </button>
      <button className={`mx-2 mt-1 flex items-center gap-2.5 rounded-xl py-2 text-left hover:bg-black/5 ${open ? 'px-2.5' : 'justify-center'}`} aria-label={t('Organisation: {{name}}', { name: 'Protsahan' })} data-tip={open ? undefined : 'Protsahan'} data-testid="nav-org">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-white">P</span>
        {open && <span className="truncate text-[14.5px] text-ink/80">Protsahan</span>}
      </button>
    </nav>
  );
}

type RailItem = { icon: string; id: string; label: string; badge?: number; badgeColor?: string; dot?: boolean };
const GLOBAL_TOP: RailItem[] = [
  { icon: 'Sparkles', id: 'Glific AI', label: t('Glific AI') },
  { icon: 'CalendarDays', id: 'Calendar', label: t('Calendar') },
  { icon: 'Activity', id: 'Activity', label: t('Activity'), badge: 5, badgeColor: '#c0262d' },
  { icon: 'Bell', id: 'Notifications', label: t('Notifications'), dot: true },
  { icon: 'LifeBuoy', id: 'Support', label: t('Support'), badge: 3, badgeColor: '#8a5a12' },
];
const GLOBAL_BOTTOM: RailItem[] = [{ icon: 'BookOpen', id: 'Guides', label: t('Guides') }];

function GlobalRail() {
  const side = useStore((s) => s.side);
  const set = useStore((s) => s.set);
  // the assistant is reachable from every page, so it opens from this rail
  const btn = ({ icon, id, label, badge, badgeColor, dot }: RailItem) => {
    const ai = id === 'Glific AI';
    const on = ai && side === 'assistant';
    return (
    <button key={id} className={`ib tip-l relative !h-9 !w-9 ${ai ? (on ? '!rounded-xl !bg-ink !text-white shadow-sm' : '!rounded-xl !bg-brand !text-white shadow-sm hover:brightness-95') : '!text-ink/70'}`} aria-label={badge ? t('{{label}}, {{badge}} new', { label, badge }) : label} aria-pressed={ai ? on : undefined} onClick={ai ? () => set({ side: on ? null : 'assistant' }) : undefined} data-tip={ai ? (on ? t('Close AI chat') : t('Open AI chat')) : label} data-testid={`global-${id}`}>
      <Icon name={icon} size={19} />
      {badge != null && <span className="absolute -top-0.5 -right-0.5 min-w-[15px] rounded-full px-1 text-center text-[9.5px] leading-[15px] font-semibold text-white" style={{ background: badgeColor }}>{badge}</span>}
      {dot && <span className="absolute top-1 right-1.5 h-2 w-2 rounded-full bg-brand ring-2 ring-[#f3f4f2]" />}
    </button>
    );
  };
  return (
    <aside className="flex w-[52px] shrink-0 flex-col items-center gap-3 py-4" aria-label={t('Global tools')} data-testid="global-rail">
      {GLOBAL_TOP.map(btn)}
      <div className="flex-1" />
      {GLOBAL_BOTTOM.map(btn)}
    </aside>
  );
}

function LangBar() {
  const lang = useStore((s) => s.lang);
  const langs = useStore((s) => s.assets.languages);
  const set = useStore((s) => s.set);
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-line bg-white px-3 py-1 text-[12px]">
      <Icon name="Languages" size={13} className="text-mute" />
      {['base', ...langs].map((l) => (
        <button key={l} className={`rounded-md px-2 py-0.5 ${lang === l ? 'bg-hover font-semibold text-brand' : 'text-mute hover:text-ink'}`} onClick={() => set({ lang: l })} data-testid={`lang-${l}`}>
          {l === 'base' ? t('Default') : l}
        </button>
      ))}
      {lang !== 'base' && <span className="ml-2 rounded bg-yellow-100 px-1.5 py-0.5 text-[11px]">{t('Showing {{lang}}: open a step to check or edit its translation. Use Translate to fill in what is missing.', { lang })}</span>}
    </div>
  );
}

export default function App() {
  const side = useStore((s) => s.side);
  const phone = useStore((s) => s.phone);
  const set = useStore((s) => s.set);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        if (e.shiftKey) useStore.getState().redo();
        else useStore.getState().undo();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div className="flex h-full bg-[#f3f4f2]">
      <AppMenu />
      <div className="my-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-page shadow-sm">
        <Header />
        <LangBar />
        <div className="flex min-h-0 flex-1">
          <CanvasDirection />
          {phone && <Phone onClose={() => set({ phone: false })} />}
          {side === 'assistant' && <Assistant />}
          {side === 'issues' && <IssuesPanel />}
        </div>
      </div>
      <GlobalRail />
      <NodeEditor />
    </div>
  );
}
