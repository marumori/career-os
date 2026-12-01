import { CareerProfile, ScoringRubric } from '../../types';

/**
 * The user's own 1-5 "should I apply?" scale for the To Apply list.
 * The AI patrol scores each new job against it, and the in-app evaluation is
 * told to calibrate to it, so one score means the same thing everywhere.
 */
export const DEFAULT_RUBRIC: ScoringRubric = {
  levels: [
    '屬排除條件（職稱、公司、地點、語言或其他硬性條件）',
    '職級低於目標，或主要職能不對口',
    '部分對口，或有明顯缺口（年資、合約職、職能偏離、JD 未讀）',
    '核心對口，但薪酬、年假或其他重要條件未知',
    '核心對口目標職能及職級，薪酬已知並達門檻，沒有明顯阻礙'
  ],
  unknownPayMax: 4,
  recommendFrom: 4
};

export const DEFAULT_LEVELS_EN = [
  'Hits an exclusion (title, company, location, language or another hard condition)',
  'Below the target level, or the main function does not match',
  'Partial match, or a clear gap (experience, contract role, different function, JD not read)',
  'Core match, but pay, leave or another important condition is unknown',
  'Core match on function and level, pay known and above the gate, nothing in the way'
];

/** The user's scale, with the default wording (in their language) for any level they left blank. */
export function rubricFor(profile: Pick<CareerProfile, 'scoringRubric'>, zh = true): ScoringRubric {
  const defaults = zh ? DEFAULT_RUBRIC.levels : DEFAULT_LEVELS_EN;
  const r = profile.scoringRubric;
  if (!r) return { ...DEFAULT_RUBRIC, levels: defaults };
  const levels = defaults.map((d, i) => (r.levels?.[i]?.trim() ? r.levels[i].trim() : d));
  return {
    levels,
    unknownPayMax: r.unknownPayMax === null ? null : clampScore(r.unknownPayMax ?? DEFAULT_RUBRIC.unknownPayMax ?? 4),
    recommendFrom: clampScore(r.recommendFrom ?? DEFAULT_RUBRIC.recommendFrom)
  };
}

export function clampScore(n: number): number {
  return Math.max(1, Math.min(5, Math.round(Number(n) || 1)));
}

/** "5＝…\n4＝…" from 5 down to 1. */
export function describeRubric(rubric: ScoringRubric): string {
  return [5, 4, 3, 2, 1].map((n) => `${n}＝${rubric.levels[n - 1]}`).join('；');
}

/** The integer To Apply score for an evaluation's 1.0-5.0, honouring the unknown-pay cap. */
export function toApplyScore(score: number, payUnknown: boolean, rubric: ScoringRubric, hardStop = false): number {
  if (hardStop) return 1;
  const n = clampScore(score);
  return payUnknown && rubric.unknownPayMax !== null ? Math.min(n, rubric.unknownPayMax) : n;
}

export const isRecommended = (score: number | undefined, rubric: ScoringRubric) => score !== undefined && score >= rubric.recommendFrom;
