// The settings of one piece of saved info: which value to use, and what to send when there is none.
// Shown in the picker before inserting, and again when a chip is clicked.
import { useId } from 'react';
import { t } from 'i18next';
import type { SavedInfoItem, ValueMode } from '../../../common/SavedInfo';

export interface SavedInfoOptionsProps {
  item?: SavedInfoItem;
  mode: ValueMode;
  fallback: string;
  onMode: (mode: ValueMode) => void;
  onFallback: (fallback: string) => void;
}

const MODES: { id: ValueMode; label: () => string }[] = [
  { id: 'typed', label: () => t('What they typed') },
  { id: 'matched', label: () => t('Matched option') },
];

export const SavedInfoOptions = ({ item, mode, fallback, onMode, onFallback }: SavedInfoOptionsProps) => {
  const id = useId();
  const both = (item?.modes.length ?? 0) > 1 || mode === 'matched';
  return (
    <div className="flex flex-col gap-3">
      {both && (
        <div role="radiogroup" aria-labelledby={`${id}-mode`}>
          <div id={`${id}-mode`} className="mb-1 text-[12px] font-semibold">{t('Which value to use')}</div>
          <div className="flex rounded-lg border border-line p-0.5">
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} data-testid={`saved-info-mode-${m.id}`} className={`flex-1 rounded-md px-2 py-1 text-[12.5px] ${mode === m.id ? 'bg-brand font-semibold text-white' : 'text-ink hover:bg-hover'}`} onClick={() => onMode(m.id)}>
                {m.label()}
                {item && <span className={`block truncate text-[11px] font-normal ${mode === m.id ? 'text-white/85' : 'text-mute'}`}>{(m.id === 'matched' ? item.matchedSample : item.sample) ? t('e.g. {{sample}}', { sample: m.id === 'matched' ? item.matchedSample : item.sample }) : ' '}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <label htmlFor={`${id}-fallback`} className="mb-1 block text-[12px] font-semibold">{t('If it doesn’t exist, send this instead')}</label>
        <input id={`${id}-fallback`} className="fld" value={fallback} placeholder={t('Leave blank to send nothing')} onChange={(e) => onFallback(e.target.value)} data-testid="saved-info-fallback" />
      </div>
    </div>
  );
};
