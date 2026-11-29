import React from 'react';

/** Tiny, safe Markdown renderer (no HTML injection): headings, lists, tables, bold, links. */
function renderInline(text: string, key: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) parts.push(<strong key={`${key}-${i}`}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) parts.push(<code key={`${key}-${i}`} className="rounded bg-slate-100 px-1">{tok.slice(1, -1)}</code>);
    else {
      const label = tok.slice(1, tok.indexOf(']'));
      parts.push(
        <a key={`${key}-${i}`} href={m[2]} target="_blank" rel="noreferrer noopener" className="text-indigo-600 underline">
          {label}
        </a>
      );
    }
    last = m.index + tok.length;
    i += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export const MarkdownView: React.FC<{ markdown: string; className?: string }> = ({ markdown, className }) => {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `b${i}`;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) {
          rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
        }
        i += 1;
      }
      blocks.push(
        <div key={k} className="my-2 overflow-x-auto">
          <table className="min-w-full border-collapse text-xs">
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={ri === 0 ? 'bg-slate-50 font-semibold' : 'border-t border-slate-100'}>
                  {r.map((c, ci) => (
                    <td key={ci} className="border border-slate-200 px-2 py-1 align-top">
                      {renderInline(c, `${k}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const size = ['text-lg', 'text-base', 'text-sm', 'text-sm'][h[1].length - 1];
      blocks.push(
        <div key={k} className={`${size} mt-3 font-semibold text-slate-900`}>
          {renderInline(h[2], k)}
        </div>
      );
    } else if (/^\s*([-*•]|\d+\.)\s+/.test(line)) {
      const indent = (line.match(/^\s*/)?.[0].length ?? 0) >= 2;
      blocks.push(
        <div key={k} className={`flex gap-1.5 text-sm text-slate-700 ${indent ? 'pl-5' : 'pl-1'}`}>
          <span className="text-slate-400">{line.trim().match(/^\d+\./)?.[0] ?? '•'}</span>
          <span>{renderInline(line.replace(/^\s*([-*•]|\d+\.)\s+/, ''), k)}</span>
        </div>
      );
    } else if (/^---+\s*$/.test(line)) {
      blocks.push(<hr key={k} className="my-3 border-slate-200" />);
    } else if (line.trim()) {
      blocks.push(
        <p key={k} className="text-sm leading-relaxed text-slate-700">
          {renderInline(line, k)}
        </p>
      );
    } else {
      blocks.push(<div key={k} className="h-2" />);
    }
    i += 1;
  }
  return <div className={className}>{blocks}</div>;
};
