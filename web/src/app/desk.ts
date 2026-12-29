import { computed, Injectable, signal } from '@angular/core';
import type { Change, Department, News, Pick, Roster, Substitute, Swap } from './types';
import type { Point } from './words';

/** Where the site lives: "/" or a folder. */
const root = new URL('.', document.baseURI).pathname;
/** The end of an address like /d/… or /v/…. */
const link = (letter: 'd' | 'v') => new RegExp(`^${root}${letter}/([\\w-]+)$`).exec(location.pathname)?.[1];

class Refused extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
}

async function ask<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Refused('Немає зв’язку із сервером. Перевірте інтернет.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Refused(typeof data?.error === 'string' ? data.error : 'Сервер не відповів. Спробуйте ще раз.', response.status);
  return data as T;
}

/** The department on the screen: what the server has, and the calculation that goes on. */
@Injectable({ providedIn: 'root' })
export class Desk {
  readonly now = signal<Department | null>(null);
  /** Opened by the link for the staff: everything is to be looked at, nothing to be changed. */
  readonly viewer = signal(false);
  readonly problem = signal('');
  readonly pick = signal<Pick | null>(null);
  readonly stage = signal<News['stage'] | null>(null);
  readonly points = signal<Point[]>([]);
  readonly columns = signal(0);
  private readonly draft = signal<Roster | null>(null);
  /** While the calculation goes, its last roster is shown. */
  readonly roster = computed(() => this.draft() ?? this.now()?.doc.roster ?? {});
  /** A new roster has just come: the cells jump into their places. */
  readonly arrived = signal(false);
  readonly planning = computed(() => this.stage() !== null);
  private source?: EventSource;

  constructor() {
    // A phone shows a page that was opened days ago: the roster must be of today.
    document.addEventListener('visibilitychange', () => {
      if (this.viewer() && !document.hidden) void this.look();
    });
  }

  /** The place of this department on the server. */
  path(): string {
    return this.viewer() ? `views/${key()}` : `departments/${this.now()!.id}`;
  }

  private async look(): Promise<void> {
    try {
      this.now.set(await ask<Department>(`views/${key()}`));
      this.problem.set('');
    } catch (e) {
      this.problem.set((e as Error).message);
    }
  }

  /** The address for the staff. A fresh one closes the old one. */
  async share(fresh: boolean): Promise<string> {
    const { key } = await ask<{ key: string }>(`${this.path()}/view`, { fresh });
    return `${location.origin}${root}v/${key}`;
  }

  async open(): Promise<void> {
    this.problem.set('');
    this.viewer.set(!!key());
    if (this.viewer()) return this.look();
    const given = link('d');
    const id = given ?? recall();
    try {
      this.now.set(await (id ? ask<Department>(`departments/${id}`) : ask<Department>('departments', {})));
    } catch (e) {
      // An old department was deleted: make a new one, unless somebody gave a link.
      if ((e as Refused).status === 404 && !given) {
        remember('');
        return this.open();
      }
      this.problem.set((e as Error).message);
      return;
    }
    remember(this.now()!.id);
    history.replaceState(null, '', `${root}d/${this.now()!.id}`);
  }

  async fresh(): Promise<void> {
    remember('');
    history.replaceState(null, '', root);
    this.pick.set(null);
    await this.open();
  }

  /** Edits go one after another: a quick second click waits, it is not lost. */
  change(change: Change): Promise<boolean> {
    return (this.last = this.last.then(() => this.send(change)));
  }
  private last: Promise<boolean> = Promise.resolve(true);

  private async send(change: Change): Promise<boolean> {
    const d = this.now();
    if (!d || this.viewer() || this.planning()) return false;
    this.problem.set('');
    try {
      this.now.set(await ask<Department>(`departments/${d.id}/edit`, { version: d.version, change }));
      return true;
    } catch (e) {
      this.problem.set((e as Error).message);
      if ((e as Refused).status === 409) this.now.set(await ask<Department>(`departments/${d.id}`).catch(() => d));
      return false;
    }
  }

  plan(mode: 'new' | 'repair'): void {
    const d = this.now();
    if (!d || this.planning()) return;
    this.problem.set('');
    this.points.set([]);
    this.columns.set(0);
    this.stage.set('waiting');
    const source = (this.source = new EventSource(`/api/departments/${d.id}/plan?mode=${mode}`));
    source.onmessage = (e) => this.hear(JSON.parse(e.data) as News);
    source.onerror = () => this.finish('Зв’язок перервався, розрахунок зупинено. Запустіть його ще раз.');
  }

  stop(): void { this.finish(''); }

  private hear(news: News): void {
    this.stage.set(news.stage);
    if (news.roster) this.draft.set(news.roster);
    if (news.columns) this.columns.set(news.columns);
    if (news.cost !== undefined) this.points.update((p) => [...p, { t: news.seconds!, cost: news.cost!, bound: news.bound! }]);
    if (news.stage === 'done') void this.finish('').then(() => {
      this.arrived.set(true);
      setTimeout(() => this.arrived.set(false), 1600);
    });
    if (news.stage === 'failed') void this.finish('Розрахунок не вдався. Спробуйте ще раз.');
    if (news.stage === 'conflict') void this.finish('Графік змінили в іншому вікні, поки тривав розрахунок. Показуємо новий.');
    if (news.stage === 'impossible') {
      const who = this.now()!.doc.people.find((p) => p.id === news.person)?.name;
      void this.finish(`Закріплені вручну зміни порушують правила: ${who}. Зніміть частину закріплень.`);
    }
  }

  private async finish(problem: string): Promise<void> {
    this.source?.close();
    const d = this.now()!;
    this.problem.set(problem);
    try {
      this.now.set(await ask<Department>(`departments/${d.id}`));
    } catch (e) {
      this.problem.set((e as Error).message);
    }
    this.draft.set(null);
    this.stage.set(null);
  }

  substitutes(group: string, day: number, shift: number): Promise<Substitute[]> {
    return ask(`${this.path()}/substitutes?group=${group}&day=${day}&shift=${shift}`);
  }

  swaps(person: string, day: number): Promise<Swap[]> {
    return ask(`${this.path()}/swaps?person=${person}&day=${day}`);
  }
}

const key = () => link('v');

function remember(id: string): void {
  try {
    localStorage.setItem('smena-department', id);
  } catch {
    // Storage is blocked: the address of the page still has the department.
  }
}
function recall(): string {
  try {
    return localStorage.getItem('smena-department') ?? '';
  } catch {
    return '';
  }
}
