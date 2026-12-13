// How one piece of saved info looks inside a text: an icon, the name the user gave it, and its settings.
// The same chip is used inside inputs (clickable) and in read-only places such as the canvas.
import { t } from 'i18next';
import { resolveReference, type ReferenceStatus, type SavedInfoCatalogue, type SavedInfoKind, type SavedInfoReference } from '../../../common/SavedInfo';
import { Icon } from '../UI';

export const KIND_ICON: Record<SavedInfoKind, string> = { contact: 'CircleUserRound', answers: 'MessageSquareReply', webhook: 'Webhook', whatsappForm: 'ClipboardList', system: 'CalendarClock' };

const LOOK: Record<ReferenceStatus, string> = {
  ok: 'border-brand/50 bg-tint text-ink',
  broken: 'border-red bg-red/10 text-red outline outline-1 outline-red',
  maybeEmpty: 'border-dashed border-amber bg-amber/10 text-ink',
  unavailable: 'border-dashed border-amber bg-amber/10 text-ink',
};

export interface SavedInfoChipProps {
  reference: SavedInfoReference;
  catalogue: SavedInfoCatalogue;
  /** Leave out for a read-only chip. */
  onClick?: (el: HTMLElement) => void;
  selected?: boolean;
  small?: boolean;
}

export const SavedInfoChip = ({ reference, catalogue, onClick, selected, small }: SavedInfoChipProps) => {
  const found = resolveReference(reference, catalogue);
  const needsFallback = (found.status === 'maybeEmpty' || found.status === 'unavailable') && !reference.fallback;
  const tip = found.status === 'broken' ? found.reason : needsFallback ? `${found.reason}. ${t('Click to add a fallback.')}` : undefined;
  const body = (
    <>
      <Icon name={found.status === 'broken' ? 'TriangleAlert' : KIND_ICON[found.item?.kind ?? (reference.path.startsWith('contact') ? 'contact' : 'answers')]} size={small ? 10 : 12} className="shrink-0" />
      <span className="truncate">{found.label}</span>
      {reference.mode === 'matched' && <span className="shrink-0 font-normal opacity-70">{t('(matched option)')}</span>}
      {reference.fallback && <span className="max-w-28 shrink truncate font-normal opacity-70">{t('or “{{fallback}}”', { fallback: reference.fallback })}</span>}
      {needsFallback && <Icon name="CircleAlert" size={small ? 9 : 11} className="shrink-0 text-amber" />}
      {onClick && <Icon name="ChevronDown" size={small ? 9 : 11} className="shrink-0 opacity-60" />}
    </>
  );
  const cls = `inline-flex max-w-full items-center gap-1 rounded-md border align-baseline font-medium ${small ? 'px-1 text-[10.5px] leading-[1.45]' : 'px-1.5 text-[12px] leading-[1.5]'} ${LOOK[found.status]} ${selected ? 'ring-2 ring-brand' : ''}`;
  if (!onClick) return <span className={cls} data-status={found.status} data-testid="saved-info-chip" title={tip}>{body}</span>;
  return (
    <button type="button" className={`${cls} cursor-pointer hover:brightness-95`} data-status={found.status} data-testid="saved-info-chip" title={tip} aria-label={t('{{label}}: saved info. Press to change its settings.', { label: found.label })} aria-haspopup="dialog" onClick={(e) => onClick(e.currentTarget)}>
      {body}
    </button>
  );
};
