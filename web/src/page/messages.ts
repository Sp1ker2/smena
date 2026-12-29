export interface Answer { status: number; text: string; name: string }

/** What the page says to the worker. */
export type ToWorker =
  | { t: 'begin'; calculation: boolean } // those who only look do not need it
  | { t: 'adopt'; view: string }
  | { t: 'ask'; id: number; path: string; body?: string }
  | { t: 'plan'; id: number; department: string; mode: string }
  | { t: 'stop' };

/** What the worker answers. */
export type ToPage =
  | { t: 'loaded'; python: number; calculation: number } // parts from 0 to 1
  | { t: 'ready'; what: 'python' | 'calculation' }
  | { t: 'answer'; id: number; answer: Answer }
  | { t: 'news'; id: number; text: string }
  | { t: 'broken' };
