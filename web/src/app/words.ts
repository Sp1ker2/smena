import type { Cover, Shift } from './types';

export const shiftName: Record<Shift, string> = { 0: 'вихідний', 1: 'день', 2: 'ніч' };
export const groupName: Record<string, string> = { doctors: 'Лікарі', nurses: 'Медсестри' };

export function plural(n: number, one: string, few: string, many: string): string {
  const [d, h] = [n % 10, n % 100];
  if (d === 1 && h !== 11) return one;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

export function dayOf(first: string, day: number): Date {
  const [y, m] = first.split('-').map(Number) as [number, number];
  return new Date(y, m - 1, 1 + day);
}
const long = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', weekday: 'short' });
export const dayName = (first: string, day: number) => long.format(dayOf(first, day));
export const weekday = (d: Date) => ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][d.getDay()]!;
export const isWeekend = (d: Date) => d.getDay() % 6 === 0;
export const monthName = (first: string) => new Intl.DateTimeFormat('uk', { month: 'long', year: 'numeric' }).format(dayOf(first, 0)).replace(' р.', '');

/** Places for people that nobody has taken. */
export function holes(cover: Record<string, [Cover, Cover][]>): number {
  return Object.values(cover).flat(2).reduce((n, c) => n + Math.max(0, c.need - c.have), 0);
}

/** Shifts where people are, but no senior among them. */
export function alone(cover: Record<string, [Cover, Cover][]>): number {
  return Object.values(cover).flat(2).filter((c) => !c.senior).length;
}

export interface Point { t: number; cost: number; bound: number }
/** Lines of the calculation chart: the cost goes down, the proven least goes up. */
export function lines(points: Point[], width: number, height: number): { cost: string; bound: string; costY: number; boundY: number } {
  const last = points.at(-1);
  if (!last) return { cost: '', bound: '', costY: 0, boundY: 0 };
  const end = Math.max(last.t, 1);
  // The first costs are huge: the square root keeps the end of the chart visible.
  const top = Math.sqrt(Math.max(...points.map((p) => p.cost), 1));
  const x = (t: number) => (t / end) * width;
  const y = (v: number) => height - (Math.sqrt(Math.max(0, v)) / top) * height;
  const path = (key: 'cost' | 'bound') => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p[key]).toFixed(1)}`).join('');
  return { cost: path('cost'), bound: path('bound'), costY: y(last.cost), boundY: y(last.bound) };
}
