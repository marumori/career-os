import { PatrolGates, SalaryGateResult, SalaryTier } from '../../types';

/**
 * Pay / leave gate with several accepted combinations.
 *
 * People rarely have one number: "at least 60K with 20 days' leave, or 62K if
 * the leave is only 15 days" is common. Each combination is a tier, and a job
 * passes when any one tier passes. When the posting does not say enough, the
 * answer is "unknown": we never guess pay or treat a missing figure as a pass.
 */

const num = (v: string | undefined): number => {
  const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Every combination the user accepts, the main one first. Empty tiers are dropped. */
export function allSalaryTiers(gates: PatrolGates): SalaryTier[] {
  const main: SalaryTier = { minMonthly: gates.minSalaryHkd, minLeaveDays: gates.minAnnualLeaveDays };
  return [main, ...(gates.extraSalaryTiers ?? [])].filter((t) => num(t.minMonthly) > 0 || num(t.minLeaveDays) > 0);
}

const isAnnual = (gates: PatrolGates) => gates.salaryPeriod === 'annual';

/** A tier's pay floor per month, whatever period the user typed it in. */
const monthlyFloor = (gates: PatrolGates, t: SalaryTier) => (isAnnual(gates) ? num(t.minMonthly) / 12 : num(t.minMonthly));

const money = (n: number) => (n >= 1000 && n % 1000 === 0 ? `${n / 1000}K` : n.toLocaleString('en-US'));

/** "月薪 ≥ 60K（年假 ≥ 20 日）或 月薪 ≥ 62K（年假 ≥ 15 日）"; with a currency, "月薪 ≥ GBP 5K". */
export function describeSalaryGate(gates: PatrolGates, zh: boolean, currency = ''): string {
  const tiers = allSalaryTiers(gates);
  if (tiers.length === 0) return zh ? '未設定' : 'not set';
  const word = isAnnual(gates) ? (zh ? '年薪' : 'annual pay') : zh ? '月薪' : 'monthly pay';
  const cur = currency ? `${currency} ` : '';
  return tiers
    .map((t) => {
      const pay = num(t.minMonthly) > 0 ? `${word} ≥ ${cur}${money(num(t.minMonthly))}` : '';
      const leave = num(t.minLeaveDays) > 0 ? (zh ? `年假 ≥ ${num(t.minLeaveDays)} 日` : `annual leave ≥ ${num(t.minLeaveDays)} days`) : '';
      return pay && leave ? `${pay}（${leave}）` : pay || leave;
    })
    .join(zh ? ' 或 ' : ' or ');
}

export interface ParsedPay {
  monthlyMin?: number;
  monthlyMax?: number;
  leaveDays?: number;
}

const ANNUAL = /(per\s+annum|\bp\.\s?a\b\.?|annual(ly)?\s+(salary|package|base)|a\s+year|per\s+year|\/\s?(year|yr)|yearly|年薪)/i;
const MONTHLY = /(per\s+month|a\s+month|\/\s?(month|mth|mo)\b|\bp\.\s?m\b\.?|monthly|月薪|每月)/i;
const AMOUNT = /(\b(?:hk|us|s|a|c|nz|nt)\$|\b(?:rm|hkd|usd|sgd|gbp|eur|aud|cad|nzd|cny|rmb|jpy|myr|inr|chf|twd)\b|[$£€¥₹])?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m)?\b/gi;
const LEAVE = [
  /(\d{1,2})\s*(?:working\s+)?days?'?\s*(?:of\s+)?(?:annual\s+leave|paid\s+leave|holidays?|vacation|AL\b)/i,
  /annual\s+leave[^\d.]{0,25}(\d{1,2})\s*(?:working\s+)?days?/i,
  /(\d{1,2})\s*(?:天|日)\s*(?:有薪)?年假/,
  /年假[^\d]{0,6}(\d{1,2})\s*(?:天|日)/
];

/**
 * Reads pay and annual leave from a salary field and/or job text, as monthly figures.
 * In free text a number only counts as pay next to a currency sign, a "K", or the word salary,
 * so "10,000 employees" is not read as pay.
 * assumeAnnual: the user's market quotes pay per year (their gate is annual), so a bare figure is
 * read as annual unless the text says it is monthly. Otherwise a bare figure is monthly, except one
 * of 400,000 or more, which is almost always a yearly package.
 */
export function parsePay(salaryField: string | undefined, text = '', assumeAnnual = false): ParsedPay {
  const out: ParsedPay = {};
  const values: number[] = [];
  const read = (src: string, strict: boolean) => {
    const annual = ANNUAL.test(src);
    const monthly = !annual && MONTHLY.test(src);
    for (const m of src.matchAll(AMOUNT)) {
      const [, cur, digits, unit] = m;
      const around = src.slice(Math.max(0, (m.index ?? 0) - 30), (m.index ?? 0) + m[0].length + 15).toLowerCase();
      if (strict && !cur && !unit && !/salary|pay|package|薪/.test(around)) continue;
      let v = Number(digits.replace(/,/g, ''));
      if (unit?.toLowerCase() === 'k') v *= 1000;
      if (unit?.toLowerCase() === 'm') v *= 1_000_000;
      if (v < 1000) continue; // days, years, headcount and the like
      if (!assumeAnnual && !annual && v < 5000) continue;
      if (annual || (!monthly && (assumeAnnual || v >= 400_000))) v = Math.round(v / 12);
      values.push(v);
    }
  };
  if (salaryField?.trim()) read(salaryField, false);
  if (values.length === 0 && text) read(text, true);
  if (values.length > 0) {
    out.monthlyMin = Math.min(...values);
    out.monthlyMax = Math.max(...values);
  }
  const all = `${salaryField ?? ''} ${text}`;
  for (const re of LEAVE) {
    const m = re.exec(all);
    if (m) {
      out.leaveDays = Number(m[1]);
      break;
    }
  }
  return out;
}

/**
 * pass: some tier is clearly met. below: every tier clearly fails.
 * unknown: the posting does not say enough (or a range straddles the gate).
 */
export function checkSalaryGate(gates: PatrolGates, pay: ParsedPay): SalaryGateResult {
  const tiers = allSalaryTiers(gates);
  if (tiers.length === 0) return 'not-set';
  let allFail = true;
  for (const t of tiers) {
    const min = monthlyFloor(gates, t);
    const leave = num(t.minLeaveDays);
    const payOk = min === 0 || (pay.monthlyMin !== undefined && pay.monthlyMin >= min);
    const leaveOk = leave === 0 || (pay.leaveDays !== undefined && pay.leaveDays >= leave);
    if (payOk && leaveOk) return 'pass';
    const payFails = min > 0 && pay.monthlyMax !== undefined && pay.monthlyMax < min;
    const leaveFails = leave > 0 && pay.leaveDays !== undefined && pay.leaveDays < leave;
    if (!payFails && !leaveFails) allFail = false;
  }
  return allFail ? 'below' : 'unknown';
}

/** Reads a job's pay the way the user's gate is set up (monthly or annual market). */
export function payForGate(gates: PatrolGates, salaryField: string | undefined, text = ''): ParsedPay {
  return parsePay(salaryField, text, isAnnual(gates));
}
