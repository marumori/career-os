/**
 * Converts a CV file (.pdf, .docx, .md, .txt) to clean Markdown, entirely in
 * the browser. The CV never leaves the user's device during conversion.
 *
 * Why Markdown: it is ~5–10x smaller than PDF/DOCX for an AI to read, keeps
 * headings and bullets, and is easy to diff and edit. Every later step (ATS
 * scan, CV review, patrol prompts) works off this Markdown copy.
 */

export interface CvMarkdownResult {
  markdown: string;
  sourceFormat: 'pdf' | 'docx' | 'md' | 'txt';
  warning?: string;
}

export const ACCEPTED_CV_TYPES = '.pdf,.docx,.md,.markdown,.txt';

function tidy(md: string): string {
  return md
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ /g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const DOCX_STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Heading 1'] => h2:fresh",
  "p[style-name='Heading 2'] => h3:fresh",
  "p[style-name='Heading 3'] => h4:fresh"
];

async function docxToMarkdown(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import('mammoth');
  // convertToMarkdown is still shipped by mammoth; HTML→MD fallback below if not.
  const anyMammoth = mammoth as unknown as {
    convertToMarkdown?: (i: { arrayBuffer: ArrayBuffer }, o?: { styleMap: string[] }) => Promise<{ value: string }>;
    convertToHtml: (i: { arrayBuffer: ArrayBuffer }, o?: { styleMap: string[] }) => Promise<{ value: string }>;
    default?: unknown;
  };
  const lib = ((anyMammoth.default as typeof anyMammoth | undefined)?.convertToHtml
    ? (anyMammoth.default as typeof anyMammoth)
    : anyMammoth);
  if (lib.convertToMarkdown) {
    const res = await lib.convertToMarkdown({ arrayBuffer: buffer }, { styleMap: DOCX_STYLE_MAP });
    return res.value.replace(/\\([.\-()#*_[\]!+])/g, '$1').replace(/__(.+?)__/g, '**$1**');
  }
  const html = (await lib.convertToHtml({ arrayBuffer: buffer }, { styleMap: DOCX_STYLE_MAP })).value;
  return htmlToMarkdown(html);
}

export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  const inline = (el: Node): string => {
    let s = '';
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) s += n.textContent ?? '';
      else if (n instanceof HTMLElement) {
        const inner = inline(n);
        if (n.tagName === 'STRONG' || n.tagName === 'B') s += inner.trim() ? `**${inner.trim()}**` : '';
        else if (n.tagName === 'EM' || n.tagName === 'I') s += inner.trim() ? `*${inner.trim()}*` : '';
        else if (n.tagName === 'A') s += `[${inner}](${n.getAttribute('href') ?? ''})`;
        else if (n.tagName === 'BR') s += '\n';
        else s += inner;
      }
    });
    return s;
  };
  const walk = (el: Element, depth = 0) => {
    Array.from(el.children).forEach((c) => {
      const tag = c.tagName;
      if (/^H[1-6]$/.test(tag)) out.push(`${'#'.repeat(Number(tag[1]))} ${inline(c).trim()}`, '');
      else if (tag === 'P') {
        const t = inline(c).trim();
        if (t) out.push(t, '');
      } else if (tag === 'UL' || tag === 'OL') {
        Array.from(c.children).forEach((li, i) => {
          out.push(`${'  '.repeat(depth)}${tag === 'OL' ? `${i + 1}.` : '-'} ${inline(li).trim()}`);
        });
        out.push('');
      } else if (tag === 'TABLE') {
        Array.from(c.querySelectorAll('tr')).forEach((tr, i) => {
          const cells = Array.from(tr.children).map((td) => inline(td).trim().replace(/\|/g, '/'));
          out.push(`| ${cells.join(' | ')} |`);
          if (i === 0) out.push(`| ${cells.map(() => '---').join(' | ')} |`);
        });
        out.push('');
      } else walk(c, depth);
    });
  };
  walk(doc.body);
  return out.join('\n');
}

interface PdfTextItem {
  str: string;
  transform: number[];
  height: number;
  hasEOL?: boolean;
}

async function pdfToMarkdown(buffer: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;

  type Line = { y: number; x: number; size: number; text: string; bold: boolean };
  const pages: Line[][] = [];
  const sizes: number[] = [];

  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const styles = content.styles as Record<string, { fontFamily?: string }>;
    const lines: Line[] = [];
    for (const raw of content.items as (PdfTextItem & { fontName?: string })[]) {
      if (!('str' in raw) || !raw.str) continue;
      const y = Math.round(raw.transform[5]);
      const x = raw.transform[4];
      const size = Math.round(Math.abs(raw.transform[3]) || raw.height || 10);
      const font = `${raw.fontName ?? ''} ${styles[raw.fontName ?? '']?.fontFamily ?? ''}`;
      const bold = /bold|black|heavy|semibold/i.test(font);
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - y) <= 2) {
        const gap = x - last.x;
        last.text += (gap > 1 && !last.text.endsWith(' ') && !raw.str.startsWith(' ') ? ' ' : '') + raw.str;
        last.x = x + raw.str.length * size * 0.45;
        last.size = Math.max(last.size, size);
        last.bold = last.bold && bold;
      } else {
        lines.push({ y, x: x + raw.str.length * size * 0.45, size, text: raw.str, bold });
      }
      sizes.push(size);
    }
    pages.push(lines);
  }

  // Body font size = most common size
  const freq = new Map<number, number>();
  sizes.forEach((s) => freq.set(s, (freq.get(s) ?? 0) + 1));
  const body = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;

  const out: string[] = [];
  let first = true;
  for (const lines of pages) {
    for (const l of lines) {
      const text = l.text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const bullet = /^[•●▪◦‣∙·\-–*]\s*/.test(text);
      if (first && l.size >= body + 3) {
        out.push(`# ${text}`, '');
      } else if (l.size >= body + 1.5 || (l.bold && text.length < 60 && text === text.toUpperCase() && /[A-Z]/.test(text))) {
        out.push('', `## ${text}`, '');
      } else if (bullet) {
        out.push(`- ${text.replace(/^[•●▪◦‣∙·\-–*]\s*/, '')}`);
      } else if (l.bold && text.length < 90) {
        out.push('', `**${text}**`);
      } else {
        // Join wrapped lines: if previous line is a paragraph/bullet without terminal punctuation, append
        const prev = out[out.length - 1];
        if (prev && prev.length > 0 && !prev.startsWith('#') && !/[.:;!?。：]$/.test(prev) && /^[a-z(]/.test(text)) {
          out[out.length - 1] = `${prev} ${text}`;
        } else {
          out.push(text);
        }
      }
      first = false;
    }
  }
  return out.join('\n');
}

export async function convertCvToMarkdown(file: File): Promise<CvMarkdownResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.md') || name.endsWith('.markdown')) {
    return { markdown: tidy(await file.text()), sourceFormat: 'md' };
  }
  if (name.endsWith('.txt') || (file.type.startsWith('text/') && !name.endsWith('.html'))) {
    return { markdown: tidy(await file.text()), sourceFormat: 'txt' };
  }
  const buffer = await file.arrayBuffer();
  if (name.endsWith('.docx')) {
    const md = tidy(await docxToMarkdown(buffer));
    return {
      markdown: md,
      sourceFormat: 'docx',
      warning: md.length < 200 ? 'Very little text was found in this Word file. Please check the Markdown below and paste any missing parts.' : undefined
    };
  }
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const md = tidy(await pdfToMarkdown(buffer));
    return {
      markdown: md,
      sourceFormat: 'pdf',
      warning:
        md.length < 200
          ? 'This PDF looks image-based (scanned), so no text could be read. Export it from Word/Google Docs as a text PDF or .docx, or paste the text below.'
          : undefined
    };
  }
  if (name.endsWith('.doc')) {
    throw new Error('Old .doc files are not supported. Please save it as .docx or PDF first.');
  }
  throw new Error('Unsupported file type. Please upload a .pdf, .docx or .md CV.');
}

export function markdownFileName(originalName: string): string {
  return `${originalName.replace(/\.[^.]+$/, '') || 'CV'}.md`;
}
