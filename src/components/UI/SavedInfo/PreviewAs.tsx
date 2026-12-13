// "Preview as": which sample contact the previews are filled in for. One of them has details missing on purpose,
// so an empty value is seen here and not by a real contact.
import { useId } from 'react';
import { t } from 'i18next';
import { useStore } from '../../../store/FlowStore';

export const PreviewAs = ({ className }: { className?: string }) => {
  const id = useId();
  const contacts = useStore((s) => s.sampleContacts);
  const current = useStore((s) => s.previewContactId);
  if (contacts.length < 2) return null;
  return (
    <div className={`flex items-center gap-1.5 text-[12px] ${className || ''}`}>
      <label htmlFor={id} className="shrink-0 text-mute">{t('Preview as')}</label>
      <select id={id} className="fld !py-1 !text-[12px]" value={current ?? ''} onChange={(e) => useStore.setState({ previewContactId: e.target.value })} data-testid="preview-as">
        {contacts.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.note})</option>)}
      </select>
    </div>
  );
};
