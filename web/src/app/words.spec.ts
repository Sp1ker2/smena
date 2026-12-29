import { alone, dayName, holes, isWeekend, dayOf, lines, monthName, plural } from './words';

describe('words', () => {
  it('names days and months', () => {
    expect(monthName('2027-03-01')).toBe('березень 2027');
    expect(dayName('2027-03-01', 6)).toContain('7 березня');
    expect([4, 5, 6, 7].map((d) => isWeekend(dayOf('2027-03-01', d)))).toEqual([false, true, true, false]);
    expect([1, 3, 11, 22].map((n) => plural(n, 'місце', 'місця', 'місць'))).toEqual(['місце', 'місця', 'місць', 'місця']);
  });

  it('counts empty places, extra people do not fill others', () => {
    const c = (have: number, need: number) => ({ have, need, senior: true });
    expect(holes({ a: [[c(1, 3), c(5, 2)]], b: [[c(0, 1), c(1, 1)]] })).toBe(3);
    expect(alone({ a: [[c(1, 1), { ...c(1, 1), senior: false }]] })).toBe(1);
  });

  it('draws the cost above the bound', () => {
    const l = lines([{ t: 0, cost: 400, bound: 0 }, { t: 2, cost: 100, bound: 81 }], 300, 80);
    expect(l.cost).toBe('M0.0 0.0L300.0 40.0');
    expect(l.boundY).toBeGreaterThan(l.costY);
    expect(lines([], 300, 80).cost).toBe('');
  });
});
