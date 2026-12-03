import { checkSalaryGate, payForGate } from '../gates/salaryGate';
import {
  AtsFitEvaluation,
  AtsKeyword,
  CareerProfile,
  LinkedInJobListing
} from '../../types';

interface CuratedTerm {
  term: string;
  aliases: string[];
  category: AtsKeyword['category'];
  weight: number;
}

const CURATED_ATS_TERMS: CuratedTerm[] = [
  // Risk, Governance & Resilience
  { term: 'Technology Risk', aliases: ['tech risk', 'it risk', 'technology risk management'], category: 'domain', weight: 10 },
  { term: 'Operational Resilience', aliases: ['op resilience', 'business resilience'], category: 'domain', weight: 10 },
  { term: 'Third-Party Risk Management', aliases: ['tprm', 'vendor risk', 'third party risk', 'outsourcing risk'], category: 'domain', weight: 10 },
  { term: 'Business Continuity', aliases: ['bcm', 'bcp', 'drp', 'disaster recovery', 'continuity management'], category: 'domain', weight: 9 },
  { term: 'GRC', aliases: ['governance risk and compliance', 'governance, risk', 'enterprise risk', 'erm'], category: 'domain', weight: 9 },
  { term: 'Cyber Risk', aliases: ['cybersecurity risk', 'information security', 'infosec', 'cyber resilience'], category: 'domain', weight: 9 },
  { term: 'Second Line of Defense', aliases: ['2lod', 'second line', 'risk oversight', 'risk assurance'], category: 'domain', weight: 9 },
  { term: 'Internal Controls', aliases: ['control testing', 'risk and control', 'rcsa', 'control framework', 'itgc'], category: 'domain', weight: 8 },
  { term: 'Incident Management', aliases: ['crisis management', 'incident response', 'problem management'], category: 'domain', weight: 8 },
  { term: 'IT Audit', aliases: ['technology audit', 'internal audit', 'assurance'], category: 'domain', weight: 8 },
  { term: 'Cloud Governance', aliases: ['cloud risk', 'cloud security', 'aws', 'azure', 'gcp'], category: 'tool', weight: 8 },
  { term: 'Data Governance', aliases: ['data privacy', 'pdpo', 'gdpr', 'data risk'], category: 'domain', weight: 8 },
  { term: 'AI Governance', aliases: ['genai risk', 'model risk', 'ai risk'], category: 'domain', weight: 8 },
  { term: 'Product Management', aliases: ['product manager', 'roadmap', 'product strategy'], category: 'domain', weight: 8 },
  { term: 'Project Management', aliases: ['program management', 'pmo', 'change management', 'agile'], category: 'leadership', weight: 7 },
  { term: 'Stakeholder Management', aliases: ['executive reporting', 'board reporting', 'committee', 'c-suite'], category: 'leadership', weight: 8 },
  { term: 'Financial Services', aliases: ['banking', 'investment bank', 'wealth management', 'asset management', 'fintech', 'insurance'], category: 'domain', weight: 7 },

  // Regulatory & Frameworks
  { term: 'HKMA OR-2', aliases: ['or-2', 'hkma', 'spm', 'tm-g-1', 'tm-g-2', 'sa-2'], category: 'framework', weight: 10 },
  { term: 'C-RAF', aliases: ['craf', 'cyber resilience assessment framework'], category: 'framework', weight: 9 },
  { term: 'SFC Compliance', aliases: ['sfc', 'ia', 'insurance authority', 'mas trm', 'dora'], category: 'framework', weight: 9 },
  { term: 'ISO 27001', aliases: ['iso27001', 'iso 27002'], category: 'framework', weight: 9 },
  { term: 'ISO 22301', aliases: ['iso22301'], category: 'framework', weight: 9 },
  { term: 'NIST CSF', aliases: ['nist', 'nist 800-53', 'cobit', 'coso', 'itil'], category: 'framework', weight: 9 },
  { term: 'SOC 2', aliases: ['soc2', 'soc 1', 'pci-dss', 'pci dss'], category: 'framework', weight: 8 },
  { term: 'CRISC', aliases: ['cisa', 'cism', 'cissp', 'cbci', 'pmp'], category: 'framework', weight: 8 },

  // Tools & Analytics
  { term: 'ServiceNow GRC', aliases: ['servicenow', 'archer', 'rsa archer', 'onetrust', 'metricstream'], category: 'tool', weight: 8 },
  { term: 'Jira', aliases: ['confluence', 'jira service management'], category: 'tool', weight: 6 },
  { term: 'Power BI', aliases: ['tableau', 'sql', 'python', 'excel', 'data analytics'], category: 'tool', weight: 7 },
  { term: 'KRI / KPI Reporting', aliases: ['kri', 'kpi', 'risk appetite', 'risk metrics', 'dashboard'], category: 'leadership', weight: 8 },
  { term: 'Policy & Standards', aliases: ['policy drafting', 'standard operating', 'framework design', 'governance framework'], category: 'leadership', weight: 7 },
  { term: 'Vendor Due Diligence', aliases: ['due diligence', 'sla', 'contract review', 'concentration risk', 'exit plan'], category: 'domain', weight: 8 },
  { term: 'Scenario Testing', aliases: ['tabletop exercise', 'bcp testing', 'dr drill', 'impact tolerance', 'critical operations'], category: 'domain', weight: 8 }
];

// Cross-industry terms so the scan works for any candidate, not only risk/GRC.
const GENERAL_ATS_TERMS: CuratedTerm[] = [
  { term: 'Data Analysis', aliases: ['data analytics', 'analytics', 'data-driven', 'insights'], category: 'tool', weight: 7 },
  { term: 'SQL', aliases: ['mysql', 'postgresql', 'sql server'], category: 'tool', weight: 7 },
  { term: 'Python', aliases: ['pandas', 'numpy'], category: 'tool', weight: 7 },
  { term: 'Excel', aliases: ['vba', 'pivot table', 'advanced excel'], category: 'tool', weight: 5 },
  { term: 'Tableau', aliases: ['looker', 'qlik'], category: 'tool', weight: 6 },
  { term: 'Salesforce', aliases: ['crm', 'hubspot', 'dynamics 365'], category: 'tool', weight: 6 },
  { term: 'SAP', aliases: ['oracle erp', 'erp', 'workday'], category: 'tool', weight: 6 },
  { term: 'Agile / Scrum', aliases: ['scrum', 'kanban', 'sprint planning', 'scrum master'], category: 'tool', weight: 6 },
  { term: 'Budget Management', aliases: ['budgeting', 'p&l', 'cost control', 'forecasting', 'financial planning'], category: 'leadership', weight: 7 },
  { term: 'Team Leadership', aliases: ['people management', 'line management', 'led a team', 'managed a team', 'coaching', 'mentoring'], category: 'leadership', weight: 7 },
  { term: 'Process Improvement', aliases: ['lean', 'six sigma', 'process optimisation', 'process optimization', 'automation', 'continuous improvement'], category: 'leadership', weight: 7 },
  { term: 'Digital Marketing', aliases: ['seo', 'sem', 'social media marketing', 'performance marketing', 'google ads'], category: 'domain', weight: 7 },
  { term: 'Business Development', aliases: ['sales', 'account management', 'client acquisition', 'partnerships'], category: 'domain', weight: 7 },
  { term: 'Customer Experience', aliases: ['customer service', 'client service', 'cx', 'customer success'], category: 'domain', weight: 6 },
  { term: 'Supply Chain', aliases: ['logistics', 'procurement', 'sourcing', 'inventory'], category: 'domain', weight: 7 },
  { term: 'Human Resources', aliases: ['hrbp', 'talent acquisition', 'recruitment', 'employee relations', 'compensation'], category: 'domain', weight: 7 },
  { term: 'Accounting', aliases: ['ifrs', 'hkfrs', 'financial reporting', 'cpa', 'hkicpa', 'acca'], category: 'domain', weight: 7 },
  { term: 'Software Development', aliases: ['javascript', 'typescript', 'java', 'react', 'node.js', 'full stack', 'backend', 'frontend'], category: 'tool', weight: 7 },
  { term: 'Cloud Platforms', aliases: ['google cloud', 'kubernetes', 'docker', 'devops'], category: 'tool', weight: 6 },
  { term: 'Generative AI', aliases: ['llm', 'chatgpt', 'machine learning', 'prompt engineering', 'artificial intelligence'], category: 'tool', weight: 7 },
  { term: 'Cantonese / Mandarin', aliases: ['cantonese', 'mandarin', 'putonghua', 'bilingual', 'trilingual'], category: 'general', weight: 5 }
];

const ALL_CURATED_TERMS: CuratedTerm[] = [...CURATED_ATS_TERMS, ...GENERAL_ATS_TERMS];

/**
 * The curated term a shown keyword belongs to. Keywords are shown the way the CV
 * writes them (e.g. "TPRM"), so this maps an alias back to its term
 * ("Third-Party Risk Management"). Unknown words come back unchanged.
 */
export function canonicalAtsTerm(shown: string): string {
  const s = shown.trim().toLowerCase();
  const hit = ALL_CURATED_TERMS.find((t) => t.term.toLowerCase() === s || t.aliases.includes(s));
  return hit ? hit.term : shown.trim();
}

/** User-defined terms (comma or newline separated) become curated terms for this user. */
export function parseCustomAtsTerms(input: string | undefined): CuratedTerm[] {
  return (input ?? '')
    .split(/[,，;\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .map((term) => ({ term, aliases: [], category: 'general' as const, weight: 9 }));
}

const STOP_WORDS = new Set([
  'big', 'firm', 'firms', 'team', 'teams', 'company', 'role', 'roles', 'years', 'year', 'monthly', 'led', 'managed', 'present', 'senior', 'associate', 'clients', 'client', 'summary', 'experience', 'education', 'professional', 'partnered',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'been', 'will', 'your', 'into',
  'over', 'under', 'across', 'through', 'about', 'using', 'based', 'including', 'within',
  'between', 'their', 'they', 'them', 'were', 'which', 'where', 'when', 'while', 'such',
  'other', 'more', 'most', 'also', 'well', 'work', 'working', 'team', 'teams', 'role', 'roles',
  'year', 'years', 'experience', 'strong', 'skills', 'ability', 'knowledge', 'responsible',
  'support', 'ensure', 'manage', 'management', 'business', 'company', 'global', 'hong', 'kong',
  'limited', 'group', 'senior', 'manager', 'director', 'vice', 'president', 'assistant', 'head',
  'lead', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
  'present', 'current', 'university', 'bachelor', 'master', 'degree', 'email', 'phone', 'mobile',
  'resume', 'curriculum', 'vitae', 'profile', 'summary', 'education', 'certifications', 'languages'
]);

const BENCHMARK_DETECTORS: { label: string; regex: RegExp }[] = [
  { label: 'HKMA OR-2 / SPM', regex: /\b(hkma|or-?2|tm-?g-?[12]|sa-?2|spm)\b/i },
  { label: 'C-RAF', regex: /\bc-?raf\b/i },
  { label: 'SFC / IA', regex: /\b(sfc|insurance authority)\b/i },
  { label: 'ISO 27001 / 22301', regex: /\biso\s?(27001|22301|31000)\b/i },
  { label: 'NIST / COBIT', regex: /\b(nist|cobit|coso|itil)\b/i },
  { label: '2LoD / TPRM / BCM', regex: /\b(2lod|second line|tprm|third[- ]party|bcm|bcp|operational resilience)\b/i },
  { label: 'Tier-1 Bank / FI', regex: /\b(hsbc|standard chartered|citibank|citi|jpmorgan|goldman|morgan stanley|ubs|boc|hang seng|dbs|manulife|aia|prudential|hkex|sfc|hkma)\b/i }
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function decompressBytes(bytes: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream(format));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

async function extractTextFromDocx(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let offset = 0;

  while (offset + 30 < bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) {
      offset += 1;
      continue;
    }
    const compression = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameBytes = bytes.slice(offset + 30, offset + 30 + nameLen);
    const fileName = new TextDecoder().decode(nameBytes);
    const dataStart = offset + 30 + nameLen + extraLen;

    if (fileName === 'word/document.xml') {
      let xmlBytes: Uint8Array | null = null;
      if (compression === 0 && compressedSize > 0) {
        xmlBytes = bytes.slice(dataStart, dataStart + compressedSize);
      } else if (compression === 8) {
        // Find next PK header if compressedSize is 0 (data descriptor used)
        let end = compressedSize > 0 ? dataStart + compressedSize : bytes.length;
        if (compressedSize === 0) {
          for (let i = dataStart; i + 4 < bytes.length; i += 1) {
            if (
              bytes[i] === 0x50 &&
              bytes[i + 1] === 0x4b &&
              (bytes[i + 2] === 0x03 || bytes[i + 2] === 0x01 || bytes[i + 2] === 0x07)
            ) {
              end = i;
              break;
            }
          }
        }
        xmlBytes = await decompressBytes(bytes.slice(dataStart, end), 'deflate-raw');
      }

      if (xmlBytes) {
        const xml = new TextDecoder('utf-8', { fatal: false }).decode(xmlBytes);
        return xml
          .replace(/<\/w:p>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/\s+/g, ' ')
          .trim();
      }
    }

    offset = dataStart + (compressedSize > 0 ? compressedSize : 1);
  }

  return '';
}

function extractReadablePdfStrings(rawChunk: string): string {
  const parts: string[] = [];
  const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null = parenRegex.exec(rawChunk);
  while (match !== null) {
    const cleaned = match[1]
      .replace(/\\n/g, ' ')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    if (/[a-zA-Z0-9\u4e00-\u9fff]{2,}/.test(cleaned)) {
      parts.push(cleaned);
    }
    match = parenRegex.exec(rawChunk);
  }
  return parts.join(' ');
}

async function extractTextFromPdf(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const latin = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];

  // Extract uncompressed text blocks first
  const plainText = extractReadablePdfStrings(latin);
  if (plainText.length > 40) chunks.push(plainText);

  // Decompress FlateDecode streams
  let searchFrom = 0;
  let streamsChecked = 0;
  while (streamsChecked < 40) {
    const streamIdx = latin.indexOf('stream', searchFrom);
    if (streamIdx === -1) break;
    let dataStart = streamIdx + 6;
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
    else if (latin[dataStart] === '\n') dataStart += 1;

    const endIdx = latin.indexOf('endstream', dataStart);
    if (endIdx === -1) break;
    searchFrom = endIdx + 9;
    streamsChecked += 1;

    const slice = bytes.slice(dataStart, endIdx);
    if (slice.length > 12 && slice.length < 2_000_000) {
      const inflated = await decompressBytes(slice, 'deflate');
      if (inflated) {
        const text = new TextDecoder('latin1').decode(inflated);
        const extracted = extractReadablePdfStrings(text);
        if (extracted.length > 10) chunks.push(extracted);
      }
    }
  }

  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

export async function extractTextFromCvFile(file: File): Promise<{
  text: string;
  warning?: string;
}> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')) {
    const text = (await file.text()).trim();
    return { text };
  }

  const buffer = await file.arrayBuffer();
  if (name.endsWith('.docx')) {
    const text = await extractTextFromDocx(buffer);
    if (text.length >= 40) return { text };
    return {
      text,
      warning: 'Could not extract full text from this DOCX. You can paste your CV text below to run the ATS 20-keyword scan.'
    };
  }

  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const text = await extractTextFromPdf(buffer);
    if (text.length >= 40) return { text };
    return {
      text,
      warning: 'This PDF appears image-based or uses custom font encoding. Paste your CV text below to extract all 20 ATS keywords accurately.'
    };
  }

  return {
    text: '',
    warning: 'Unsupported file format for automatic text scan. Paste your CV text below to run the ATS 20-keyword scan.'
  };
}

export function extractTop20AtsKeywords(cvText: string, customTerms?: string): AtsKeyword[] {
  const normalized = cvText.trim();
  if (!normalized) return [];

  const lower = normalized.toLowerCase();
  const results: AtsKeyword[] = [];
  const seen = new Set<string>();

  // 1. Match curated high-signal ATS terms actually present in CV text
  for (const item of [...parseCustomAtsTerms(customTerms), ...ALL_CURATED_TERMS]) {
    const candidates = [item.term.toLowerCase(), ...item.aliases];
    let hits = 0;
    let termHits = 0;
    let bestAlias: { text: string; n: number } | null = null;
    for (const c of candidates) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegex(c)}(?![a-z0-9])`, 'gi');
      const matches = lower.match(re);
      if (!matches) continue;
      hits += matches.length;
      if (c === item.term.toLowerCase()) termHits = matches.length;
      else if (!bestAlias || matches.length > bestAlias.n) {
        // Show the word as the CV actually writes it, not a related term the CV never uses.
        const at = lower.search(re);
        bestAlias = { text: normalized.slice(at, at + c.length), n: matches.length };
      }
    }
    const shown = termHits > 0 || !bestAlias ? item.term : bestAlias.text.replace(/^\w/, (ch) => ch.toUpperCase());
    if (hits > 0 && !seen.has(item.term.toLowerCase()) && !seen.has(shown.toLowerCase())) {
      seen.add(item.term.toLowerCase());
      seen.add(shown.toLowerCase());
      results.push({
        term: shown,
        category: item.category,
        score: item.weight * 10 + Math.min(hits * 3, 15),
        selected: true
      });
    }
  }

  // 2. Fill remaining slots up to 20 with high-frequency multi-word / domain tokens from CV
  if (results.length < 20) {
    // Never suggest the person's name, contact details or e-mail words as keywords.
    const header = normalized.split('\n').filter((l) => l.trim()).slice(0, 3).join(' ');
    const excluded = new Set(
      `${header} ${(normalized.match(/\S+@\S+|https?:\/\/\S+/g) ?? []).join(' ')} example gmail yahoo outlook hotmail com hk`
        .toLowerCase()
        .split(/[^a-z0-9\u4e00-\u9fff]+/)
        .filter(Boolean)
    );
    const body = normalized
      .split('\n')
      .filter((l) => l.trim())
      .slice(3)
      .join('\n')
      .replace(/\S+@\S+|https?:\/\/\S+/g, ' ');
    const words = body
      .replace(/[^a-zA-Z0-9\u4e00-\u9fff+\-/& ]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      // Keep short tokens as separators so "Big 4 firm" never becomes the phrase "Big firm".
      .map((w) => (w.length >= 3 && w.length <= 28 ? w : '§'));

    const freq = new Map<string, { display: string; count: number }>();

    // Collect meaningful bigrams first
    for (let i = 0; i < words.length - 1; i += 1) {
      const w1 = words[i];
      const w2 = words[i + 1];
      const l1 = w1.toLowerCase();
      const l2 = w2.toLowerCase();
      if (l1 === '§' || l2 === '§' || STOP_WORDS.has(l1) || STOP_WORDS.has(l2) || excluded.has(l1) || excluded.has(l2)) continue;
      if (/^\d+$/.test(l1) || /^\d+$/.test(l2)) continue;
      const phrase = `${w1} ${w2}`;
      const key = phrase.toLowerCase();
      if (seen.has(key)) continue;
      const existing = freq.get(key);
      if (existing) existing.count += 1;
      else freq.set(key, { display: phrase, count: 1 });
    }

    // Also collect meaningful unigrams
    for (const w of words) {
      const key = w.toLowerCase();
      if (key === '§' || STOP_WORDS.has(key) || excluded.has(key) || /^\d+$/.test(key) || seen.has(key)) continue;
      const existing = freq.get(key);
      if (existing) existing.count += 1;
      else freq.set(key, { display: w, count: 1 });
    }

    const sortedExtras = Array.from(freq.entries())
      .filter(([, v]) => v.count >= 2 || /^[A-Z]{2,6}$/.test(v.display))
      .sort((a, b) => b[1].count - a[1].count);

    for (const [key, val] of sortedExtras) {
      if (results.length >= 20) break;
      if (seen.has(key)) continue;
      // Skip a single word already covered by a chosen phrase (e.g. "firm" after "Big firm"), and vice versa.
      const parts = key.split(' ');
      if (Array.from(seen).some((s) => (parts.length === 1 && s.split(' ').includes(key)) || (parts.length > 1 && parts.every((p) => seen.has(p))))) continue;
      seen.add(key);
      const acronym = /^[A-Z][A-Z0-9&]{1,7}$/.test(val.display);
      results.push({
        term: acronym ? val.display : val.display.replace(/^\w/, (ch) => ch.toUpperCase()),
        category: 'general',
        score: Math.min(60, 25 + val.count * 5 + (acronym ? 10 : 0)),
        // Professional acronyms (HKFRS, SOX, HKICPA…) are usually what recruiters search for.
        selected: results.length < 8 || acronym
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 20);
}

function splitCsv(input: string): string[] {
  return input
    .split(/[,，;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function evaluateJobAtsFit(
  job: Pick<LinkedInJobListing, 'jobTitle' | 'company' | 'location' | 'salaryRange' | 'descriptionSnippet'>,
  profile: CareerProfile
): AtsFitEvaluation {
  const haystack = `${job.jobTitle} ${job.company} ${job.location} ${job.salaryRange ?? ''} ${job.descriptionSnippet ?? ''}`.toLowerCase();
  const gates = profile.patrolGates;
  const exclusionReasons: string[] = [];

  for (const titleEx of splitCsv(gates.excludedTitles)) {
    if (job.jobTitle.toLowerCase().includes(titleEx.toLowerCase())) {
      exclusionReasons.push(`Excluded title: ${titleEx}`);
    }
  }

  for (const compEx of splitCsv(gates.excludedCompanies)) {
    if (job.company.toLowerCase().includes(compEx.toLowerCase())) {
      exclusionReasons.push(`Excluded company: ${compEx}`);
    }
  }

  for (const condEx of splitCsv(gates.excludedConditions)) {
    if (haystack.includes(condEx.toLowerCase())) {
      exclusionReasons.push(`Excluded condition: ${condEx}`);
    }
  }

  const salaryGate = checkSalaryGate(gates, payForGate(gates, job.salaryRange, job.descriptionSnippet ?? ''));
  if (salaryGate === 'below') {
    exclusionReasons.push('Below salary gate');
  }

  if (gates.permanentOnly && /\b(contract|intern|internship|temporary|part[- ]time)\b/i.test(job.jobTitle)) {
    exclusionReasons.push('Non-permanent role');
  }

  const benchmarkTags = BENCHMARK_DETECTORS.filter((d) => d.regex.test(haystack)).map((d) => d.label);

  const userKeywords = profile.atsKeywords.length > 0
    ? profile.atsKeywords.map((k) => k.term)
    : splitCsv(profile.targetRoles);

  const matchedKeywords: string[] = [];
  const transferableKeywords: string[] = [];

  for (const kw of userKeywords) {
    const kwLower = kw.toLowerCase();
    if (haystack.includes(kwLower)) {
      matchedKeywords.push(kw);
    } else {
      const tokens = kwLower.split(/\s+/).filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
      if (tokens.some((t) => haystack.includes(t))) {
        transferableKeywords.push(kw);
      }
    }
  }

  // Detect JD keywords missing from user's CV keywords
  const userKwSet = new Set(userKeywords.map((k) => k.toLowerCase()));
  const missingKeywords: string[] = [];
  for (const curated of [...parseCustomAtsTerms(profile.customAtsTerms), ...ALL_CURATED_TERMS]) {
    const inJob = [curated.term.toLowerCase(), ...curated.aliases].some((a) => haystack.includes(a));
    if (inJob && !userKwSet.has(curated.term.toLowerCase())) {
      missingKeywords.push(curated.term);
    }
  }

  const locationMatch =
    !profile.preferredLocation ||
    job.location.toLowerCase().includes(profile.preferredLocation.toLowerCase());

  let score = 45;
  score += Math.min(35, matchedKeywords.length * 14);
  score += Math.min(12, transferableKeywords.length * 5);
  if (locationMatch) score += 8;
  score -= Math.min(15, missingKeywords.length * 4);
  score = Math.max(15, Math.min(98, Math.round(score)));

  if (exclusionReasons.length > 0) {
    return {
      score: Math.min(score, 40),
      tier: 'excluded',
      matchedKeywords,
      transferableKeywords,
      missingKeywords: missingKeywords.slice(0, 6),
      benchmarkTags,
      exclusionReasons,
      salaryGate,
      rationale: exclusionReasons.join(' · ')
    };
  }

  const tier: AtsFitEvaluation['tier'] =
    score >= 75 ? 'priority' : score >= 55 ? 'consider' : 'low';

  const rationaleParts: string[] = [];
  if (matchedKeywords.length > 0) {
    rationaleParts.push(`Matched: ${matchedKeywords.slice(0, 4).join(', ')}`);
  }
  if (transferableKeywords.length > 0) {
    rationaleParts.push(`Transferable: ${transferableKeywords.slice(0, 3).join(', ')}`);
  }
  if (missingKeywords.length > 0) {
    rationaleParts.push(`Gap: ${missingKeywords.slice(0, 3).join(', ')}`);
  }
  if (salaryGate === 'unknown') {
    rationaleParts.push('Pay/leave not stated: check before applying');
  }
  if (rationaleParts.length === 0) {
    rationaleParts.push('Upload CV or add ATS keywords for deeper keyword-level fit scoring.');
  }

  return {
    score,
    tier,
    matchedKeywords,
    transferableKeywords,
    missingKeywords: missingKeywords.slice(0, 6),
    benchmarkTags,
    exclusionReasons: [],
    salaryGate,
    rationale: rationaleParts.join(' | ')
  };
}

/**
 * Known ATS terms and aliases (plus the user's own terms) that appear in a text,
 * written as they appear there ("Power BI", "IFRS", "stakeholder management").
 */
export function findAtsTermsIn(text: string, customTerms?: string): string[] {
  const found = new Map<string, string>();
  for (const item of [...parseCustomAtsTerms(customTerms), ...ALL_CURATED_TERMS]) {
    for (const c of [item.term, ...item.aliases]) {
      const key = c.toLowerCase();
      if (found.has(key) || key.length < 2) continue;
      const m = new RegExp(`(^|[^a-z0-9])(${escapeRegex(key)})(?=[^a-z0-9]|$)`, 'i').exec(text);
      if (m) found.set(key, m[2]);
    }
  }
  // Drop a match that sits inside a longer one ("risk" inside "cyber risk").
  const all = Array.from(found.values());
  return all.filter((t) => !all.some((o) => o !== t && o.length > t.length && o.toLowerCase().includes(t.toLowerCase())));
}
