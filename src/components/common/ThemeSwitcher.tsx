import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { setTheme, ThemeChoice, useTheme } from '../../store/theme';

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor }
];

/** Light, dark, or whatever the device uses. */
export const ThemeOptions: React.FC = () => {
  const current = useTheme();
  return (
    <div role="group" aria-label="Color theme" className="flex gap-1 p-1 rounded-xl bg-zinc-100">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={current === value}
          onClick={() => setTheme(value)}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
            current === value ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <Icon className="w-4 h-4" />
          {label}
        </button>
      ))}
    </div>
  );
};

/** Navbar button that opens the options. On phones they are in the main menu instead. */
export const ThemeMenu: React.FC = () => {
  const current = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { icon: Icon, label } = OPTIONS.find(o => o.value === current)!;

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const closeOnEscape = (e: KeyboardEvent) => e.key === 'Escape' && setIsOpen(false);
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div ref={ref} className="hidden md:block relative">
      <button
        id="nav-theme-btn"
        type="button"
        aria-label={`Color theme: ${label}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
        className="p-2 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors"
      >
        <Icon className="w-5 h-5" />
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 p-2 rounded-2xl bg-white shadow-xl border border-zinc-200 z-50">
          <ThemeOptions />
        </div>
      )}
    </div>
  );
};
