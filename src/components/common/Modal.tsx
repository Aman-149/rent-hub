import React, { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

interface ModalProps {
  /** Id of the heading inside the dialog, or use `label` when there is none. */
  labelledBy?: string;
  label?: string;
  onClose: () => void;
  className?: string;
  overlayClassName?: string;
  children: React.ReactNode;
}

/**
 * A dialog over the page. Closes with Escape or a click outside, keeps keyboard
 * focus inside while open, and returns it to where it was afterwards.
 */
export const Modal: React.FC<ModalProps> = ({
  labelledBy,
  label,
  onClose,
  className = '',
  overlayClassName = 'bg-black/60 backdrop-blur-sm p-4',
  children
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first) {
        e.preventDefault();
      } else if (!ref.current.contains(active) || (e.shiftKey && (active === first || active === ref.current))) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-center justify-center ${overlayClassName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        tabIndex={-1}
        className={`outline-none max-h-full overflow-y-auto ${className}`}
      >
        {children}
      </div>
    </div>
  );
};
