'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { filterLocations, locationKey } from '@/lib/saved-locations';

/**
 * A location field that offers the locations already used on games, while
 * still taking any new address typed in. Opening it (focus / ▾) lists every
 * saved location; typing filters the list; ↑ ↓ Enter pick, Esc closes.
 */
export default function LocationCombobox({
  value,
  onChange,
  options,
  placeholder,
  inputClassName,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // filter only after typing
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const shown = useMemo(() => (typed ? filterLocations(options, value) : options), [typed, options, value]);
  const isNew = value.trim() !== '' && !options.some((o) => locationKey(o) === locationKey(value));

  // Close when clicking anywhere outside the field.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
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

  const hasOptions = options.length > 0;

  return (
    <div ref={rootRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open && hasOptions}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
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

      {open && hasOptions && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-gray-700 bg-gray-900 shadow-2xl">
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
              ➕ כתובת חדשה: «{value.trim()}» — תישמר ותתווסף לרשימה כשתלחץ Apply
            </p>
          )}
        </div>
      )}
    </div>
  );
}
