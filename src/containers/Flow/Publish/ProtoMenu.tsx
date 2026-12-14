// Prototype only: jump to any state of the publish journey, and play the parts the backend would play. Not part of the product.
import { useState } from 'react';
import { t } from 'i18next';
import { Icon, Pop } from '../../../components/UI/UI';
import { JUMP_STATES, jumpTo, openSample, templateDecided, templateInUse } from '../../../services/Journey';
import { forget } from '../../../services/Persist';
import { useStore } from '../../../store/FlowStore';

export function ProtoMenu() {
  const [open, setOpen] = useState(false);
  const live = useStore((s) => !!s.pub.liveVersion);
  const { notify } = useStore.getState();
  const item = (label: string, fn: () => void, id?: string) => <button key={label} className="block min-h-11 w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-hover" onClick={() => { fn(); setOpen(false); }} data-testid={id}>{label}</button>;
  const head = (text: string) => <div className="mt-1.5 border-t border-line px-2 pt-2 pb-0.5 text-[11px] font-semibold tracking-wide text-mute uppercase">{text}</div>;
  const pending = templateInUse('Pending');
  const approved = templateInUse('Approved');
  return (
    <div className="relative">
      <button className="btn-plain !px-2 !text-[12.5px] !text-mute" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="proto-menu"><Icon name="FlaskConical" size={14} />{t('Prototype')}</button>
      <Pop open={open} onClose={() => setOpen(false)} className="top-full right-0 mt-1 max-h-[78vh] w-72 overflow-auto">
        <div className="px-2 pb-1 text-[12px] text-mute">{t('For reviewing the design. None of this is in the product.')}</div>
        {item(t('Start over'), () => { forget(); void jumpTo('must_fix'); }, 'start-over')}
        {head(t('Jump to a state (Enrolment)'))}
        {JUMP_STATES.map(([id, label]) => item(label, () => void jumpTo(id), `jump-${id}`))}
        {head(t('Other sample flows'))}
        {item(t('Clinic finder, a flow on the web channel'), () => void openSample('web-clinic'), 'open-web-sample')}
        {head(t('Play the backend'))}
        {pending && item(t('WhatsApp approves {{name}}', { name: pending }), () => templateDecided(pending, true), 'sim-approve')}
        {pending && item(t('WhatsApp rejects {{name}}', { name: pending }), () => templateDecided(pending, false), 'sim-reject')}
        {live && approved && item(t('WhatsApp rejects a template this flow uses'), () => templateDecided(approved, false), 'sim-problem')}
        {item(t('Another editor publishes a live version'), () => notify(t('Lata published version 4 of Help as the live version: “Shorter welcome message”.')), 'sim-other-editor')}
      </Pop>
    </div>
  );
}
