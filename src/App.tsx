import { useEffect, useState } from 'react';
import { t } from 'i18next';
import { Assistant } from './containers/Flow/FlowAssistant/FlowAssistant';
import { CanvasDirection } from './containers/Flow/FlowCanvas/FlowCanvas';
import { NodeEditor } from './containers/Flow/NodeEditor/NodeEditor';
import { useStore } from './store/FlowStore';
import { behindOf, langsStarted } from './common/FlowEngine';
import { type Sheet } from './store/FlowStore';
import { Phone } from './components/simulator/Simulator';
import { exportFlow, FlowSettings, ImportDialog, TranslateDialog } from './containers/Flow/FlowPanels/FlowPanels';
import { FlowList } from './containers/FlowList/FlowList';
import { ActionBar, NotificationList, ProposalBar, SaveState, Toasts, ViewingBar } from './containers/Flow/Publish/ActionBar';
import { ProtoMenu } from './containers/Flow/Publish/ProtoMenu';
import { DeleteSheet, KeywordList, PublishLiveSheet, PublishTestSheet, ShareSheet } from './containers/Flow/Publish/PublishSheets';
import { PublishPanel, ReviewPanel } from './containers/Flow/Publish/ReviewPanel';
import { VersionHistory } from './containers/Flow/Publish/VersionHistory';
import glificMark from './assets/images/glific-mark.png';
import { Chip, Dialog, Icon, Pop } from './components/UI/UI';

function Header() {
  const flow = useStore((s) => s.flow);
  const everLive = useStore((s) => !!s.pub.liveVersion);
  const set = useStore((s) => s.set);
  const [more, setMore] = useState(false);
  const sheet = (id: Sheet, arg: any = null) => () => { set({ sheet: id, sheetArg: arg }); setMore(false); };
  const items: ([string, () => void, string?] | null)[] = [
    everLive ? [t('Share and start'), sheet('share'), 'menu-share'] : null,
    [t('Flow settings'), sheet('settings'), 'menu-settings'],
    [t('All keywords'), sheet('keywords'), 'menu-keywords'],
    [t('Delete flow'), sheet('delete'), 'menu-delete'],
    ['—', () => {}],
    [t('Import flow from Glific…'), sheet('import')],
    [t('Export flow'), () => { exportFlow(); setMore(false); }],
  ];
  return (
    <div className="flex min-h-[58px] shrink-0 flex-wrap items-center gap-2 border-b border-line bg-page px-3 py-1.5">
      <button className="ib" aria-label={t('Back to flows')} onClick={() => set({ page: 'flows' })} data-testid="back-to-flows"><Icon name="ChevronLeft" size={18} /></button>
      <button className="min-w-0 text-left" onClick={sheet('settings')} data-tip={t('Flow settings')}>
        <div className="flex items-center gap-1.5 truncate text-[15px] font-semibold" data-testid="flow-name">{flow.name}<Icon name="Settings2" size={13} className="text-mute" /></div>
        <div className="truncate text-[11.5px] text-mute">{t('Keywords: {{keywords}}', { keywords: flow.keywords || t('none') })}</div>
      </button>
      <SaveState />
      <Chip size="sm" variant="soft" color="success">{flow.channel}</Chip>
      <div className="flex-1" />
      <ProtoMenu />
      <div className="relative">
        <button className="btn-plain !px-2 !text-[13px]" onClick={() => setMore(!more)} aria-expanded={more} data-testid="flow-menu">{t('More')}<Icon name="ChevronDown" size={13} /></button>
        <Pop open={more} onClose={() => setMore(false)} className="top-full right-0 mt-1 w-56">
          {items.map((it, i) => (!it ? null : it[0] === '—' ? <div key={i} className="my-1 border-t border-line" /> : <button key={i} className="block min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-hover" onClick={it[1]} data-testid={it[2]}>{it[0]}</button>))}
        </Pop>
      </div>
      <ActionBar />
    </div>
  );
}

/** The one dialog that is open. Any surface can open any of them by setting `sheet`. */
function Sheets() {
  const sheet = useStore((s) => s.sheet);
  const set = useStore((s) => s.set);
  const close = () => set({ sheet: null, sheetArg: null });
  switch (sheet) {
    case 'publish_test': return <PublishTestSheet onClose={close} />;
    case 'publish_live': return <PublishLiveSheet onClose={close} />;
    case 'share': return <ShareSheet onClose={close} />;
    case 'delete': return <DeleteSheet onClose={close} />;
    case 'settings': return <FlowSettings onClose={close} />;
    case 'translate': return <TranslateDialog onClose={close} />;
    case 'import': return <ImportDialog onClose={close} />;
    case 'keywords': return <Dialog open onClose={close} title={t('All keywords')}><KeywordList /></Dialog>;
    default: return null;
  }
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
  const unread = useStore((s) => s.notifications.length);
  const [bell, setBell] = useState(false);
  // the assistant is reachable from every page, so it opens from this rail
  const btn = ({ icon, id, label, badge, badgeColor, dot }: RailItem) => {
    const ai = id === 'Glific AI';
    const on = ai && side === 'assistant';
    if (id === 'Notifications') return (
      <div key={id} className="relative">
        <button className="ib tip-l relative !h-9 !w-9 !text-ink/70" aria-label={unread ? t('{{label}}, {{badge}} new', { label, badge: unread }) : label} aria-expanded={bell} onClick={() => setBell(!bell)} data-tip={label} data-testid="global-Notifications">
          <Icon name={icon} size={19} />
          {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[15px] rounded-full bg-brand px-1 text-center text-[9.5px] leading-[15px] font-semibold text-white">{unread}</span>}
        </button>
        <NotificationList open={bell} onClose={() => setBell(false)} />
      </div>
    );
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

/** The languages of the flow. Each tab says how far that language is behind the draft, and Translate sits with them. */
function LangBar() {
  const lang = useStore((s) => s.lang);
  const langs = useStore((s) => s.assets.languages);
  const flow = useStore((s) => s.flow);
  const set = useStore((s) => s.set);
  const started = langsStarted(flow);
  const behind = (l: string) => { const b = behindOf(flow, l); return { ...b, n: b.missing + b.stale }; };
  const now = lang !== 'base' ? behind(lang) : null;
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-line bg-white px-3 py-1 text-[12px]" data-testid="lang-bar">
      <Icon name="Languages" size={13} className="text-mute" />
      {['base', ...langs].map((l) => {
        const b = l !== 'base' && started.includes(l) ? behind(l) : null;
        return (
          <button key={l} className={`flex items-center gap-1 rounded-md px-2 py-0.5 ${lang === l ? 'bg-hover font-semibold text-brand' : 'text-mute hover:text-ink'}`} onClick={() => set({ lang: l })}
            data-tip={b?.n ? t('{{lang}} is behind the draft: {{missing}} not translated, {{stale}} out of date', { lang: l, missing: b.missing, stale: b.stale }) : undefined} data-testid={`lang-${l}`}>
            {l === 'base' ? t('Default') : l}
            {b && b.n > 0 && <span className="rounded-full bg-amber/15 px-1 text-[10px] leading-[14px] font-semibold text-[#92400e]" data-testid={`lang-behind-${l}`}>{b.n}</span>}
          </button>
        );
      })}
      <span className="mx-1 h-4 w-px bg-line" />
      <button className="flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold text-brand hover:bg-hover" onClick={() => set({ sheet: 'translate', sheetArg: null })} data-testid="translate-btn"><Icon name="Sparkles" size={12} />{t('Translate')}</button>
      {now && (
        <span className="ml-2 rounded bg-yellow-100 px-1.5 py-0.5 text-[11px]" data-testid="lang-note">
          {now.n ? t('Showing {{lang}}: {{n}} texts are behind the draft. Steps that need it are marked; open one to translate it.', { lang, n: now.n }) : t('Showing {{lang}}: everything is translated. Open a step to check or edit its translation.', { lang })}
        </span>
      )}
    </div>
  );
}

export default function App() {
  const side = useStore((s) => s.side);
  const tryRun = useStore((s) => s.tryRun);
  const page = useStore((s) => s.page);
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
        {page === 'flows' ? <FlowList /> : (
          <>
            <Header />
            <ViewingBar />
            <LangBar />
            <div className="flex min-h-0 flex-1">
              <div className="relative flex min-w-0 flex-1"><CanvasDirection /><ProposalBar /></div>
              {tryRun && <Phone key={tryRun.kind} onClose={() => useStore.getState().set({ tryRun: null })} />}
              {side === 'assistant' && <Assistant />}
              {side === 'review' && <ReviewPanel />}
              {side === 'publish' && <PublishPanel />}
              {side === 'versions' && <VersionHistory />}
            </div>
          </>
        )}
      </div>
      <GlobalRail />
      {page === 'editor' && <NodeEditor />}
      <Sheets />
      <Toasts />
    </div>
  );
}
