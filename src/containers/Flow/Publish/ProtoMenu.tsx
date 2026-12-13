// Prototype only: jump to any state of the journey, and play the parts the backend would play. Not part of the product.
import { useState } from 'react';
import { t } from 'i18next';
import { Icon, Pop } from '../../../components/UI/UI';
import { JUMP_STATES, jumpTo, templateDecided, templateInUse } from '../../../services/Journey';
import { forget } from '../../../services/Persist';
import { useStore } from '../../../store/FlowStore';

export function ProtoMenu() {
  const [open, setOpen] = useState(false);
  const proto = useStore((s) => s.proto);
  const status = useStore((s) => s.pub.status);
  const { set, notify } = useStore.getState();
  const item = (label: string, fn: () => void, id?: string) => <button key={label} className="block min-h-9 w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-hover" onClick={() => { fn(); setOpen(false); }} data-testid={id}>{label}</button>;
  const head = (text: string) => <div className="mt-1.5 border-t border-line px-2 pt-2 pb-0.5 text-[11px] font-semibold tracking-wide text-mute uppercase">{text}</div>;
  const flip = (k: keyof typeof proto, label: string) => <label key={k} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] hover:bg-hover"><input type="checkbox" className="h-4 w-4 accent-[#0c7742]" checked={proto[k]} onChange={() => set({ proto: { ...proto, [k]: !proto[k] } })} data-testid={`proto-${k}`} />{label}</label>;
  const pending = templateInUse('Pending');
  const approved = templateInUse('Approved');
  return (
    <div className="relative">
      <button className="btn-plain !min-h-9 !px-2 !text-[12.5px] !text-mute" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="proto-menu"><Icon name="FlaskConical" size={14} />{t('Prototype')}</button>
      <Pop open={open} onClose={() => setOpen(false)} className="top-full right-0 mt-1 max-h-[78vh] w-72 overflow-auto">
        <div className="px-2 pb-1 text-[12px] text-mute">{t('For reviewing the design. None of this is in the product.')}</div>
        {item(t('Start over'), () => { forget(); set({ proto: { requireTest: false, trial: false, hasNumber: true } }); void jumpTo('fix'); }, 'start-over')}
        {head(t('Jump to a state'))}
        {JUMP_STATES.map(([id, label]) => item(label, () => void jumpTo(id), `jump-${id}`))}
        {head(t('This account'))}
        {flip('requireTest', t('Require a test run before going live'))}
        {flip('trial', t('Trial account (no WhatsApp number yet)'))}
        {flip('hasNumber', t('My profile has a WhatsApp number'))}
        {head(t('Play the backend'))}
        {pending && item(t('WhatsApp approves {{name}}', { name: pending }), () => templateDecided(pending, true), 'sim-approve')}
        {pending && item(t('WhatsApp rejects {{name}}', { name: pending }), () => templateDecided(pending, false), 'sim-reject')}
        {status === 'live' && approved && item(t('A problem appears on the live flow'), () => templateDecided(approved, false), 'sim-problem')}
        {item(t('Another editor updates a live flow'), () => notify(t('Lata updated Help to version 4: “Shorter welcome message”.')), 'sim-other-editor')}
      </Pop>
    </div>
  );
}
