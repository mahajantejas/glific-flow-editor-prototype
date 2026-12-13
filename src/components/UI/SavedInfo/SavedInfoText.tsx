// A text with its saved info shown as read-only chips, for places that display a step rather than edit it.
import { parseSavedInfo } from '../../../common/SavedInfo';
import { SavedInfoChip } from './SavedInfoChip';
import { useSavedInfo } from './useSavedInfo';

export interface SavedInfoTextProps { text: string; small?: boolean }

export const SavedInfoText = ({ text, small }: SavedInfoTextProps) => {
  const catalogue = useSavedInfo();
  if (!text.includes('@')) return <>{text}</>;
  return <>{parseSavedInfo(text).map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <SavedInfoChip key={i} reference={s} catalogue={catalogue} small={small} />))}</>;
};
