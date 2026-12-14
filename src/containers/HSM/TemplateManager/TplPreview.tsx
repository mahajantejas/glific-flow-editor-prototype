// How a template looks on the contact's phone, and the small status and category labels used around it.
import i18next from 'i18next';
import type { Template, TplCategory, TplStatus } from '../../../api/types';
import { fillVars } from '../../../common/Templates';
import { Icon } from '../../../components/UI/UI';

export const STATUS: Record<TplStatus, { c: string; bg: string; icon: string; what: string }> = {
  Approved: { c: '#119656', bg: '#e3f3ea', icon: 'CircleCheck', what: i18next.t('Ready to send.') },
  Pending: { c: '#d97706', bg: '#fdf3e3', icon: 'Clock', what: i18next.t('WhatsApp is reviewing it. This usually takes a few minutes, sometimes up to 24 hours.') },
  Rejected: { c: '#dc2626', bg: '#fdeaea', icon: 'CircleX', what: i18next.t('WhatsApp did not approve it. Fix the problem below and submit again.') },
  Failed: { c: '#dc2626', bg: '#fdeaea', icon: 'TriangleAlert', what: i18next.t('The submission did not go through. Nothing was reviewed. Submit it again.') },
  Deleted: { c: '#6b7280', bg: '#eef0ee', icon: 'Trash2', what: i18next.t('Removed. It can no longer be sent, and the same name cannot be reused for 30 days.') },
};
export const CATEGORY: Record<TplCategory, { c: string; bg: string; what: string; cost: string }> = {
  Utility: { c: '#1d4ed8', bg: '#e8effd', what: i18next.t('About something the contact already signed up for or asked about: reminders, confirmations, updates. Usually approved fastest and costs least.'), cost: i18next.t('Lowest price per message.') },
  Marketing: { c: '#7e22ce', bg: '#f3e8fd', what: i18next.t('Invitations, announcements, awareness or anything that asks the contact to start something new. Costs more per message.'), cost: i18next.t('Highest price per message, and WhatsApp limits how many marketing messages one contact gets.') },
  Authentication: { c: '#4b5563', bg: '#eef0ee', what: i18next.t('One-time codes only. WhatsApp fixes the wording; no links or emojis.'), cost: i18next.t('Priced separately from Utility and Marketing.') },
};

export const StatusChip = ({ s }: { s: TplStatus }) => (
  <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: STATUS[s].c, background: STATUS[s].bg }}><Icon name={STATUS[s].icon} size={11} />{s}</span>
);
/** The category a template is in. `changed` marks one WhatsApp moved and nobody has looked at yet. */
export const CategoryChip = ({ t }: { t: Pick<Template, 'category' | 'categoryChange'> }) => {
  const moved = t.categoryChange;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: CATEGORY[t.category].c, background: CATEGORY[t.category].bg }} title={moved ? i18next.t('WhatsApp changed this from {{from}} to {{to}}', { from: moved.from, to: t.category }) : CATEGORY[t.category].what} data-testid="tpl-category">
      {moved && <Icon name="ArrowRightLeft" size={10} />}{t.category}{moved && !moved.accepted && <span className="font-medium">· {i18next.t('was {{from}}', { from: moved.from })}</span>}
    </span>
  );
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (s: string) => esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>');
const BTN_ICON: Record<string, string> = { url: 'ExternalLink', phone: 'Phone', form: 'ClipboardList', copy: 'Copy' };

export function TplPreview({ t, vars = [], lang }: { t: Pick<Template, 'header' | 'body' | 'footer' | 'buttons' | 'samples'>; vars?: string[]; lang?: string }) {
  return (
    <div className="wa-bg rounded-xl p-3" data-testid="tpl-preview">
      {lang && <div className="mb-1.5 text-[10.5px] text-white/70">{lang}</div>}
      <div className="w-fit max-w-full min-w-[160px]">
        <div className="wa-in rounded-lg p-2 text-[13px] text-black">
          {t.header?.kind === 'Text' && t.header.text && <div className="mb-1 font-semibold">{t.header.text}</div>}
          {t.header && t.header.kind !== 'Text' && <div className="mb-1.5 flex h-20 items-center justify-center gap-1.5 rounded bg-black/10 text-[12px] text-black/60"><Icon name={t.header.kind === 'Image' ? 'Image' : t.header.kind === 'Video' ? 'Video' : 'FileText'} size={14} />{t.header.kind}</div>}
          {t.body ? <div className="break-words whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: fmt(fillVars(t.body, vars, t.samples)) }} /> : <span className="text-black/40">{i18next.t('Your message appears here')}</span>}
          {t.footer && <div className="mt-1 text-[11px] text-black/50">{t.footer}</div>}
        </div>
        {t.buttons.filter((b) => b.text).map((b, i) => (
          <div key={i} className="wa-in mt-1 flex items-center justify-center gap-1 rounded-lg py-1.5 text-[12.5px] font-medium text-sky-700">
            {BTN_ICON[b.kind] && <Icon name={BTN_ICON[b.kind]} size={12} />}{b.text}
          </div>
        ))}
      </div>
    </div>
  );
}
