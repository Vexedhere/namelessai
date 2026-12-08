'use client';

import { TOOL_LABELS } from '@/lib/toolDefs';
import type { ToolCall } from '@/lib/types';
import { Icon, type IconName } from './ds/Icon';

function iconFor(name: string): IconName {
  if (name.includes('alarm') || name === 'set_timer') return 'bell';
  if (name.includes('email') || name.includes('contact')) return 'message';
  if (name.includes('search') || name.includes('wikipedia') || name.includes('news')) return 'search';
  if (name.includes('webpage') || name.includes('website')) return 'globe';
  return 'wrench';
}

function summarize(c: ToolCall): string {
  try {
    const a = JSON.parse(c.args || '{}') as Record<string, unknown>;
    if (c.name === 'send_email') return `${a.to ?? ''} · ${a.subject ?? ''}`;
    if (c.name === 'get_weather') return String(a.location ?? '');
    if (c.name === 'calculate') return String(a.expression ?? '');
    if (c.name === 'web_search') return String(a.query ?? '');
    if (c.name === 'read_webpage' || c.name === 'open_website') return String(a.url ?? '');
    if (c.name === 'wikipedia_summary') return String(a.topic ?? '');
    if (c.name === 'define_word') return String(a.word ?? '');
    if (c.name === 'convert_currency') return `${a.amount ?? ''} ${a.from ?? ''} → ${a.to ?? ''}`;
    if (c.name === 'convert_units') return `${a.value ?? ''} ${a.from ?? ''} → ${a.to ?? ''}`;
    if (c.name === 'world_time') return String(a.place ?? '');
    if (c.name === 'get_news') return String(a.topic ?? 'top headlines');
    if (c.name === 'get_crypto_price') return String(a.coin ?? '');
    if (c.name === 'country_info') return String(a.country ?? '');
    if (c.name === 'finance_calc' || c.name === 'date_calc' || c.name === 'manage_expenses' || c.name === 'track_habit' || c.name === 'manage_bookmarks') return String(a.kind ?? a.action ?? '');
    if (c.name === 'set_theme') return String(a.theme ?? '');
    if (c.name === 'manage_tasks') return `${a.action ?? ''}${a.text ? `: ${a.text}` : ''}`;
  } catch {
    /* ignore */
  }
  return '';
}

export function ToolChips({ calls }: { calls: ToolCall[] }) {
  return (
    <div className="ds-tools" aria-label="Tool activity">
      {calls.map((c) => {
        const bad = c.status === 'error';
        const live = c.status === 'running' || c.status === 'awaiting';
        const done = c.status === 'done';
        const detail = done || bad || c.status === 'cancelled' ? c.result?.replace(/^Error: /, '') : summarize(c);
        const cls = bad ? 'is-error' : done ? 'is-done' : c.status === 'cancelled' ? 'is-cancelled' : live ? 'is-running' : '';
        return (
          <div key={c.id} className={`ds-tool ${cls}`}>
            <span className="ds-tool-ico">
              <Icon name={bad ? 'alert' : done ? 'check' : iconFor(c.name)} size={15} />
            </span>
            <div style={{ minWidth: 0 }}>
              <b>
                {TOOL_LABELS[c.name] ?? c.name}
                {c.status === 'awaiting' && <em>waiting for your OK</em>}
              </b>
              {detail && <p>{detail}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
