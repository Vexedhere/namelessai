'use client';

import { Fragment, memo, useState, type ReactNode } from 'react';
import { Icon } from './ds/Icon';

/**
 * Small, dependency-free, XSS-safe Markdown renderer (no dangerouslySetInnerHTML).
 * Supports: fenced code, headings, lists, blockquotes, tables, hr, bold, italic,
 * inline code and http(s)/mailto links. Tolerates half-finished streaming input.
 */

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div className="ds-code">
      <div className="ds-code-head">
        <span>{lang || 'code'}</span>
        <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={copy} aria-label="Copy code">
          <Icon name={copied ? 'check' : 'copy'} size={14} />
          {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

function safeHref(href: string): string | null {
  return /^(https?:\/\/|mailto:)/i.test(href) ? href : null;
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(INLINE);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="ds-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      if (part.length > 4) return <strong key={i}>{renderInline(part.slice(2, -2))}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{renderInline(part.slice(1, -1))}</em>;
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      const href = safeHref(link[2]);
      if (href) {
        return (
          <a key={i} href={href} target="_blank" rel="noopener noreferrer">
            {link[1]}
          </a>
        );
      }
      return <Fragment key={i}>{link[1]}</Fragment>;
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function renderBlocks(src: string, keyPrefix: string): ReactNode[] {
  const lines = src.split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let k = 0;
  const key = () => `${keyPrefix}-${k++}`;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      const cls = `ds-h ds-h${level}`;
      out.push(<div key={key()} role="heading" aria-level={level} className={cls}>{renderInline(h[2])}</div>);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      out.push(<hr key={key()} />);
      i++;
      continue;
    }

    // Table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      out.push(
        <div key={key()} className="ds-table-wrap">
          <table>
            <thead>
              <tr>{head.map((c, ci) => <th key={ci}>{renderInline(c)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => <td key={ci}>{renderInline(c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(
        <blockquote key={key()}>
          {renderBlocks(buf.join('\n'), key())}
        </blockquote>,
      );
      continue;
    }

    // Lists
    const li = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m && /\d/.test(m[2]) === ordered) {
          items.push(m[3]);
          i++;
        } else if (/^\s{2,}\S/.test(lines[i]) && items.length) {
          items[items.length - 1] += ' ' + lines[i].trim(); // wrapped continuation
          i++;
        } else break;
      }
      const Tag = ordered ? 'ol' : 'ul';
      out.push(
        <Tag key={key()}>
          {items.map((it, ii) => <li key={ii}>{renderInline(it)}</li>)}
        </Tag>,
      );
      continue;
    }

    // Paragraph (until blank line or another block start)
    const buf: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i])
    ) {
      buf.push(lines[i]);
      i++;
    }
    if (buf.length === 0) {
      // safety: never loop forever on an unmatched line
      buf.push(lines[i]);
      i++;
    }
    out.push(
      <p key={key()}>
        {buf.map((l, bi) => (
          <Fragment key={bi}>
            {bi > 0 && <br />}
            {renderInline(l)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return out;
}

function MarkdownImpl({ text }: { text: string }) {
  // Split on fenced code; an unterminated fence (mid-stream) is treated as an open block.
  const segments: ReactNode[] = [];
  const fence = /```([^\n`]*)\n([\s\S]*?)(?:```|$)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = fence.exec(text)) !== null) {
    if (m.index > last) segments.push(...renderBlocks(text.slice(last, m.index), `t${n++}`));
    segments.push(<CodeBlock key={`c${n++}`} lang={m[1].trim()} code={m[2].replace(/\n$/, '')} />);
    last = m.index + m[0].length;
    if (m[0].length === 0) fence.lastIndex++;
  }
  if (last < text.length) segments.push(...renderBlocks(text.slice(last), `t${n++}`));
  return <>{segments}</>;
}

export const Markdown = memo(MarkdownImpl);
