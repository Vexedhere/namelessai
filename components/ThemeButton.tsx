'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { THEMES, MOOD_THEMES, applyTheme, getCurrentTheme, getTheme } from '@/lib/theme';
import { Icon } from './ds/Icon';

const grad = (s: readonly string[]) => `linear-gradient(135deg, ${s[0]}, ${s[1]})`;

/** Theme picker: curated moods first (dark and light), then all 390 generated themes. */
export function ThemeButton() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('obsidian');
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrent(getCurrentTheme());
    const on = (e: Event) => setCurrent((e as CustomEvent<string>).detail);
    window.addEventListener('nameless-theme', on);
    return () => window.removeEventListener('nameless-theme', on);
  }, []);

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

  const mood = MOOD_THEMES.find((x) => x.id === current);
  const active = getTheme(current);
  const activeName = mood?.name || active?.name || 'Custom theme';
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? THEMES.filter((t) => t.name.toLowerCase().includes(q)) : THEMES), [q]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="ds-btn ds-btn-outline ds-btn-sm" onClick={() => setOpen((o) => !o)} aria-label="Change theme" aria-expanded={open} title={`Theme: ${activeName}`}>
        <span className="ds-theme-dot" style={{ background: mood ? grad(mood.swatch) : active ? grad(active.swatch) : '#777' }} />
        {activeName}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="ds-menu ds-theme-menu">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <p className="ds-eyebrow" style={{ margin: 0 }}>Curated moods</p>
            <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={() => applyTheme(THEMES[Math.floor(Math.random() * THEMES.length)].id)}>
              <Icon name="sparkles" size={14} /> Surprise me
            </button>
          </div>
          <div className="ds-swatches">
            {MOOD_THEMES.map((t) => (
              <button type="button" key={t.id} className="ds-swatch" onClick={() => applyTheme(t.id)} aria-pressed={current === t.id}>
                <i style={{ background: grad(t.swatch) }} />
                <span style={{ flex: 1, minWidth: 0 }}>{t.name}</span>
                {current === t.id && <Icon name="check" size={15} style={{ color: 'var(--ds-accent-hi)' }} />}
              </button>
            ))}
          </div>
          <p className="ds-eyebrow" style={{ margin: '16px 0 8px' }}>All {THEMES.length} themes</p>
          <input className="ds-input" style={{ marginBottom: 10 }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: ruby, neon, midnight…" aria-label="Search themes" />
          <div className="ds-dots-grid ds-scroll">
            {shown.map((t) => (
              <button type="button" key={t.id} title={t.name} aria-label={t.name} aria-pressed={t.id === current} onClick={() => applyTheme(t.id)} style={{ background: grad(t.swatch) }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
