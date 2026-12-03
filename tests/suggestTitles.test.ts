import { describe, expect, it } from 'vitest';
import { extractTop20AtsKeywords, canonicalAtsTerm } from '../src/lib/ats/atsEngine';
import { addRoles, removeRoles, splitRoles, suggestJobTitles, toggleRole } from '../src/lib/ats/suggestTitles';

const CV = `Technology Risk & Information Security professional. TPRM and outsourcing, vendor risk reviews,
operational resilience and BCM, BIA, HKMA OR-2, TM-G-1, C-RAF 2.0, ISO 27001, SOC 2, RCSA, RSA Archer, KRI reporting.
CISA, CRISC. Business development of cybersecurity services.`;

describe('suggested job titles', () => {
  it('maps a shown alias back to its curated term', () => {
    expect(canonicalAtsTerm('TPRM')).toBe('Third-Party Risk Management');
    expect(canonicalAtsTerm('Something Else')).toBe('Something Else');
  });

  it('suggests up to 10 titles linked to the CV keywords', () => {
    const titles = suggestJobTitles(extractTop20AtsKeywords(CV), 10);
    expect(titles.length).toBe(10);
    const names = titles.map((t) => t.title);
    expect(names).toContain('Technology Risk Manager');
    expect(names).toContain('Third Party Risk Manager');
    expect(new Set(names).size).toBe(names.length);
    titles.forEach((t) => expect(t.keywords.length).toBeGreaterThan(0));
  });

  it('ignores keywords the user unselected', () => {
    const kws = extractTop20AtsKeywords(CV).map((k) => ({ ...k, selected: false }));
    expect(suggestJobTitles(kws)).toEqual([]);
  });

  it('toggles a title in the comma-separated target roles', () => {
    expect(toggleRole('IT Risk Manager', 'Vendor Risk Manager')).toBe('IT Risk Manager, Vendor Risk Manager');
    expect(toggleRole('IT Risk Manager, vendor risk manager', 'Vendor Risk Manager')).toBe('IT Risk Manager');
    expect(splitRoles(' a ，b,, ')).toEqual(['a', 'b']);
  });
});

describe('add and clear all suggested titles', () => {
  it('adds only missing titles and keeps the user own roles', () => {
    expect(addRoles('My Own Role, IT Risk Manager', ['it risk manager', 'Vendor Risk Manager'])).toBe('My Own Role, IT Risk Manager, Vendor Risk Manager');
  });
  it('clears only the suggested titles', () => {
    expect(removeRoles('My Own Role, IT Risk Manager, Vendor Risk Manager', ['IT Risk Manager', 'vendor risk manager'])).toBe('My Own Role');
  });
});
