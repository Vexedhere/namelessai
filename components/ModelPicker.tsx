'use client';

import { useEffect, useRef, useState } from 'react';
import { MODELS, getModel, type ModelDef } from '@/lib/models';
import { Icon } from './ds/Icon';

type Tier = 'FREE' | 'BASE' | 'PLUS' | 'PRO';

export function ModelOrb({ model, size = 28 }: { model: ModelDef; size?: number }) {
  return (
    <span
      aria-hidden
      className="ds-orb"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${model.accent[0]}, ${model.accent[1]})`, boxShadow: `0 0 ${Math.round(size * 0.7)}px ${model.accent[0]}44` }}
    />
  );
}

/** Plan required for a model. Display only: the server enforces the real limits. */
export function requiredTier(id: string): 'FREE' | 'PLUS' | 'PRO' {
  return id === 'aether-pro' ? 'PLUS' : id === 'quasar-apex' ? 'PRO' : 'FREE';
}
export function isLocked(id: string, tier: Tier): boolean {
  const r = requiredTier(id);
  return r === 'PLUS' ? tier === 'FREE' || tier === 'BASE' : r === 'PRO' ? tier !== 'PRO' : false;
}

export function ModelPicker({
  value,
  onChange,
  disabled,
  tier = 'FREE',
  placement = 'up',
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  tier?: Tier;
  placement?: 'up' | 'down';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = getModel(value);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', esc);
    document.addEventListener('mousedown', away);
    return () => {
      window.removeEventListener('keydown', esc);
      document.removeEventListener('mousedown', away);
    };
  }, [open]);

  return (
    <div className="ds-model" ref={ref}>
      <button type="button" className="ds-model-btn" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`Model: ${current.name}`}>
        <ModelOrb model={current} size={18} />
        <span className="ds-model-name-text">{current.name}</span>
        <Icon name="chevronDown" size={15} />
      </button>
      {open && (
        <div role="listbox" className={`ds-menu ds-model-menu ${placement === 'up' ? 'is-up' : 'is-down'}`}>
          <p className="ds-menu-label">Choose a model</p>
          {MODELS.map((m) => {
            const locked = isLocked(m.id, tier);
            return (
              <button
                key={m.id}
                role="option"
                aria-selected={m.id === value}
                disabled={locked}
                className="ds-menu-item ds-model-item"
                onClick={() => {
                  onChange(m.id);
                  setOpen(false);
                }}
              >
                <ModelOrb model={m} size={28} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className="ds-model-name">
                    {m.name}
                    <span className={`ds-tier ${locked ? 'is-locked' : ''}`}>{locked ? `${requiredTier(m.id)} plan` : m.badge}</span>
                  </span>
                  <small>{m.tagline}</small>
                </span>
                {m.id === value && <Icon name="check" size={16} style={{ color: 'var(--ds-accent-hi)', flex: 'none', marginTop: 4 }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
