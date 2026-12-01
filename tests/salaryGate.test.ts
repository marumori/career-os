import { describe, expect, it } from 'vitest';
import { allSalaryTiers, checkSalaryGate, describeSalaryGate, parsePay } from '../src/lib/gates/salaryGate';
import { DEFAULT_PATROL_GATES } from '../src/lib/storage/localWorkspace';
import { evaluateJobAtsFit } from '../src/lib/ats/atsEngine';
import { DEFAULT_CAREER_PROFILE } from '../src/lib/storage/localWorkspace';

const gates = {
  ...DEFAULT_PATROL_GATES,
  minSalaryHkd: '60000',
  minAnnualLeaveDays: '20',
  extraSalaryTiers: [{ minMonthly: '62000', minLeaveDays: '15' }]
};

describe('reading pay from a posting', () => {
  it('reads monthly ranges, K notation and annual packages', () => {
    expect(parsePay('HK$60,000 - 70,000 per month')).toMatchObject({ monthlyMin: 60000, monthlyMax: 70000 });
    expect(parsePay('65K-75K')).toMatchObject({ monthlyMin: 65000, monthlyMax: 75000 });
    expect(parsePay('HKD 900,000 p.a.')).toMatchObject({ monthlyMin: 75000 });
  });

  it('only treats numbers in free text as pay next to a currency, K or the word salary', () => {
    expect(parsePay('', 'A bank with 10,000 employees across 20 markets').monthlyMax).toBeUndefined();
    expect(parsePay('', 'Attractive salary up to HK$70,000 and 18 days annual leave')).toMatchObject({ monthlyMax: 70000, leaveDays: 18 });
  });

  it('reads leave in Chinese', () => {
    expect(parsePay('', '月薪 $65,000，20日年假').leaveDays).toBe(20);
  });
});

describe('salary gate with several accepted combinations', () => {
  it('lists every combination', () => {
    expect(allSalaryTiers(gates)).toHaveLength(2);
    expect(describeSalaryGate(gates, true)).toBe('月薪 ≥ 60K（年假 ≥ 20 日） 或 月薪 ≥ 62K（年假 ≥ 15 日）');
    expect(describeSalaryGate(DEFAULT_PATROL_GATES, true)).toBe('未設定');
  });

  it('passes when any one combination is met', () => {
    expect(checkSalaryGate(gates, { monthlyMin: 61000, monthlyMax: 61000, leaveDays: 20 })).toBe('pass');
    expect(checkSalaryGate(gates, { monthlyMin: 63000, monthlyMax: 63000, leaveDays: 15 })).toBe('pass');
  });

  it('is below only when every combination clearly fails', () => {
    expect(checkSalaryGate(gates, { monthlyMin: 61000, monthlyMax: 61000, leaveDays: 15 })).toBe('below');
    expect(checkSalaryGate(gates, { monthlyMin: 40000, monthlyMax: 50000 })).toBe('below');
  });

  it('never treats missing pay or leave as a pass', () => {
    expect(checkSalaryGate(gates, {})).toBe('unknown');
    expect(checkSalaryGate(gates, { monthlyMin: 70000, monthlyMax: 70000 })).toBe('unknown');
    expect(checkSalaryGate(gates, { monthlyMin: 55000, monthlyMax: 70000, leaveDays: 20 })).toBe('unknown');
    expect(checkSalaryGate(DEFAULT_PATROL_GATES, {})).toBe('not-set');
  });

  it('feeds the job fit check', () => {
    const profile = { ...DEFAULT_CAREER_PROFILE, patrolGates: gates };
    const low = evaluateJobAtsFit({ jobTitle: 'Risk Manager', company: 'X', location: 'Hong Kong', salaryRange: 'HK$45,000 - 50,000' }, profile);
    expect(low.tier).toBe('excluded');
    expect(low.exclusionReasons).toContain('Below salary gate');
    const unknown = evaluateJobAtsFit({ jobTitle: 'Risk Manager', company: 'X', location: 'Hong Kong' }, profile);
    expect(unknown.salaryGate).toBe('unknown');
    expect(unknown.tier).not.toBe('excluded');
  });
});

describe('pay in other markets', () => {
  it('reads other currencies and treats bare figures as annual when the gate is annual', async () => {
    const { payForGate } = await import('../src/lib/gates/salaryGate');
    const annual = { ...DEFAULT_PATROL_GATES, minSalaryHkd: '60000', salaryPeriod: 'annual' as const };
    expect(payForGate(annual, '£55,000 - £65,000')).toMatchObject({ monthlyMin: Math.round(55000 / 12), monthlyMax: Math.round(65000 / 12) });
    expect(checkSalaryGate(annual, payForGate(annual, '£65,000'))).toBe('pass');
    expect(checkSalaryGate(annual, payForGate(annual, '£45,000 - £50,000'))).toBe('below');
    expect(payForGate(annual, '£5,000 per month')).toMatchObject({ monthlyMin: 5000 });
    expect(parsePay('S$8,000 - S$9,500')).toMatchObject({ monthlyMin: 8000, monthlyMax: 9500 });
    expect(parsePay('', 'Base salary EUR 70k per annum')).toMatchObject({ monthlyMin: Math.round(70000 / 12) });
    expect(describeSalaryGate(annual, true, 'GBP')).toBe('年薪 ≥ GBP 60K');
  });
});
