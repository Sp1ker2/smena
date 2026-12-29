export const OFF = 0;
export const DAY = 1;
export const NIGHT = 2;
export type Shift = 0 | 1 | 2;
export type Roster = Record<string, Shift[]>;

export interface Person { id: string; name: string; group: string; share: number; senior: boolean }
export interface Absence { person: string; from: number; to: number; kind: 'ill' | 'vacation' }
export interface Wish { person: string; day: number; want: Shift }
export interface Result { cost: number; bound: number; columns: number; seconds: number; mode: 'new' | 'repair' }
export interface Doc {
  name: string; first: string; before?: Roster; people: Person[]; need: Record<string, [number, number][]>; seniors: Record<string, number>;
  absences: Absence[]; wishes: Wish[]; roster: Roster; pins: [string, number][]; published: Roster | null; shown?: unknown; result: Result | null;
}
export interface About {
  id: string; hours: number; norm: number; nights: number; fair_nights: number; weekends: number; fair_weekends: number;
  wishes: number; granted: number; changed: number[];
}
export interface Cover { have: number; need: number; senior: boolean }
export interface Review { broken: { person: string; day: number; text: string }[]; people: About[]; cover: Record<string, [Cover, Cover][]> }
export interface Department { id: string; version: number; undo: boolean; doc: Doc; review: Review }
export interface Substitute { person: string; ok: boolean; why: string; notes: string[] }
export interface Swap { person: string; day: number; shift: 1 | 2; notes: string[] }
export interface News {
  stage: 'waiting' | 'search' | 'choose' | 'done' | 'impossible' | 'failed' | 'conflict';
  roster?: Roster; cost?: number; bound?: number; columns?: number; seconds?: number; person?: string;
}
export type Change =
  | { kind: 'shift'; person: string; day: number; shift: Shift }
  | { kind: 'swap'; person: string; day: number; other: string; to: number }
  | { kind: 'unpin' | 'return'; person: string; day: number }
  | { kind: 'absence'; person: string; day: number; to: number; why: 'ill' | 'vacation' }
  | { kind: 'wish'; person: string; day: number; want: Shift | null }
  | { kind: 'need'; group: string; day: number; shift: 1 | 2; count: number }
  | { kind: 'publish' | 'clear' | 'undo' | 'next' };
export type Pick =
  | { kind: 'cell'; person: string; day: number }
  | { kind: 'person'; person: string }
  | { kind: 'cover'; group: string; day: number; shift: 1 | 2 };
