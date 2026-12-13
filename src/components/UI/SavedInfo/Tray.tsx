// A small floating panel anchored to a point on screen (the caret, a chip, or a button), drawn above everything else.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface TrayProps {
  /** Where to attach: the tray opens just below this rectangle, or above it when there is no room. */
  anchor: DOMRect;
  label: string;
  onClose: () => void;
  width?: number;
  children: ReactNode;
}

export const Tray = ({ anchor, label, onClose, width = 340, children }: TrayProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(anchor.bottom + 6);
  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    const below = anchor.bottom + 6;
    setTop(below + height > window.innerHeight - 8 && anchor.top - height - 6 > 8 ? anchor.top - height - 6 : Math.min(below, Math.max(8, window.innerHeight - height - 8)));
  }, [anchor, children]);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('mousedown', down);
    window.addEventListener('resize', onClose);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('resize', onClose); };
  }, [onClose]);
  return createPortal(
    <div ref={ref} role="dialog" aria-label={label} data-testid="saved-info-tray" className="pop fixed z-[3000] flex max-h-[min(420px,calc(100vh-16px))] flex-col overflow-hidden rounded-xl border border-line bg-white text-ink shadow-xl" style={{ top, left: Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)), width }}>
      {children}
    </div>,
    document.body,
  );
};
