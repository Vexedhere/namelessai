'use client';

import { useEffect, useRef, useState } from 'react';
import { PERSONAS, getPersona } from '@/lib/personas';
import { Icon } from './ds/Icon';

/** Dropdown to pick the assistant's working mode (coder, tutor, marketer…). */
export function PersonaButton({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const cur = getPersona(value);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="ds-btn ds-btn-outline ds-btn-sm" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-expanded={open} title={`Mode: ${cur.name}`}>
        <span aria-hidden>{cur.emoji}</span> {cur.name} <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="ds-menu" style={{ right: 0, top: 'calc(100% + 8px)', width: 280 }} role="listbox">
          {PERSONAS.map((p) => (
            <button
              type="button"
              key={p.id}
              role="option"
              aria-selected={p.id === value}
              className="ds-menu-item"
              onClick={() => {
                onChange(p.id);
                setOpen(false);
              }}
            >
              <span style={{ fontSize: 18 }}>{p.emoji}</span>
              <span style={{ minWidth: 0 }}>
                {p.name}
                <small>{p.blurb}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
