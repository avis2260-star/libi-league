'use client';

import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { filterLocations, locationKey } from '@/lib/saved-locations';

const PANEL_MAX_H = 280; // list (max-h-56) + header + new-address note

/**
 * A location field that offers the locations already used on games, while
 * still taking any new address typed in. Opening it (focus / ▾) lists every
 * saved location; typing filters the list; ↑ ↓ Enter pick, Esc closes.
 *
 * The list is drawn in a portal at the field's position, so the admin cards
 * (which clip their content with overflow-hidden) can't cut it off; it opens
 * upward when there's no room below, and follows the field on scroll.
 */
export default function LocationCombobox({
  value,
  onChange,
  options,
  placeholder,
  inputClassName,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  inputClassName?: string;
  /** Classes for the wrapper (e.g. flex-1 inside a row). */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // filter only after typing
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const shown = useMemo(() => (typed ? filterLocations(options, value) : options), [typed, options, value]);
  const isNew = value.trim() !== '' && !options.some((o) => locationKey(o) === locationKey(value));
  const hasOptions = options.length > 0;
  const visible = open && hasOptions;

  // Place the panel under the field (or above it when the screen has no room).
  const place = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < PANEL_MAX_H && r.top > below;
    setPos({
      position: 'fixed',
      left: r.left,
      width: r.width,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      direction: getComputedStyle(el).direction as CSSProperties['direction'],
    });
  }, []);

  useLayoutEffect(() => {
    if (!visible) return;
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [visible, place]);

  // Close when clicking anywhere outside the field and its list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  function openList() {
    setTyped(false);
    setActive(-1);
    setOpen(true);
  }

  function pick(option: string) {
    onChange(option);
    setOpen(false);
    setTyped(false);
    inputRef.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) { openList(); return; }
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (active >= 0 && shown[active]) pick(shown[active]);
      else setOpen(false);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const panel = (
    <div
      ref={panelRef}
      style={pos ?? { position: 'fixed', visibility: 'hidden' }}
      className="z-[100] overflow-hidden rounded-xl border border-gray-700 bg-gray-900 shadow-2xl"
    >
      <p className="border-b border-gray-800 px-3 py-1.5 text-[11px] font-bold text-gray-500">
        📍 מיקומים שמורים ({shown.length === options.length ? options.length : `${shown.length} מתוך ${options.length}`})
      </p>
      <ul id={listId} role="listbox" className="max-h-56 overflow-y-auto py-1">
        {shown.map((o, i) => (
          <li
            key={o}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(o)}
            onMouseEnter={() => setActive(i)}
            className={`cursor-pointer px-3 py-2 text-sm ${
              i === active ? 'bg-orange-500/20 text-white' : locationKey(o) === locationKey(value) ? 'text-orange-300' : 'text-gray-200'
            }`}
          >
            {o}
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-3 py-2 text-xs text-gray-500">אין מיקום שמור שמתאים</li>
        )}
      </ul>
      {isNew && (
        <p className="border-t border-gray-800 bg-emerald-500/[0.06] px-3 py-2 text-[11px] font-bold text-emerald-300">
          ➕ כתובת חדשה: «{value.trim()}» — תישמר ותתווסף לרשימה כשתשמור את המשחק
        </p>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={`relative ${className ?? ''}`}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={openList}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        className={`${inputClassName ?? ''} ${hasOptions ? 'pe-9' : ''}`}
      />
      {hasOptions && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="הצג מיקומים שמורים"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (open ? setOpen(false) : (inputRef.current?.focus(), openList()))}
          className="absolute inset-y-0 end-0 flex w-9 items-center justify-center text-gray-500 hover:text-orange-400"
        >
          <span className={`text-xs transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
        </button>
      )}
      {visible && typeof document !== 'undefined' && createPortal(panel, document.body)}
    </div>
  );
}
