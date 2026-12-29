import { computed, signal } from '@angular/core';
import { keep, kept } from './kept';
import type { Answer, ToPage, ToWorker } from './messages';

const plain = window.fetch.bind(window);

/** The connection between the page and the planner in the worker. */
class Inside {
  private readonly worker = new Worker(new URL('./worker', import.meta.url), { type: 'module' });
  private readonly loaded = signal({ python: 0, calculation: 0 });
  private readonly ready = signal({ python: false, calculation: false });
  private readonly asked = signal(0); // questions without an answer
  private readonly planning = signal(0); // the number of the calculation
  readonly broken = signal(false);
  /** What a person waits for now, and how much of it has come, in percent. */
  readonly waiting = computed(() => {
    const what = this.asked() && !this.ready().python ? 'python' : this.planning() && !this.ready().calculation ? 'calculation' : null;
    if (!what) return null;
    const { python, calculation } = this.loaded();
    return { what, percent: Math.floor((what === 'python' ? python : (python + calculation) / 2) * 100) };
  });

  private last = 0;
  private readonly answers = new Map<number, (a: Answer) => void>();
  private hear: (text: string) => void = () => {};

  constructor() {
    this.worker.onmessage = (e: MessageEvent<ToPage>) => this.receive(e.data);
    this.worker.onerror = () => this.stop();
  }
  begin = (calculation: boolean) => this.tell({ t: 'begin', calculation });

  private receive(m: ToPage) {
    if (m.t === 'loaded') this.loaded.set(m);
    else if (m.t === 'ready') this.ready.update((r) => ({ ...r, [m.what]: true }));
    else if (m.t === 'answer') {
      this.answers.get(m.id)?.(m.answer);
      this.answers.delete(m.id);
    } else if (m.t === 'news') {
      if (m.id === this.planning()) this.hear(m.text);
    } else this.stop();
  }

  private stop() {
    this.broken.set(true);
    const sorry = JSON.stringify({ error: 'Не вдалося завантажити Python. Перевірте зв’язок і оновіть сторінку.' });
    this.answers.forEach((answer) => answer({ status: 503, text: sorry, name: '' }));
    this.answers.clear();
    if (this.planning()) this.hear('{"stage":"failed"}');
  }

  private tell(m: ToWorker) {
    this.worker.postMessage(m);
  }

  async ask(path: string, body?: string): Promise<Answer> {
    const early = body === undefined ? await this.seen(path) : path === 'departments' ? await this.first() : null;
    if (early) return { status: 200, text: early, name: '' };
    if (this.broken()) return { status: 503, text: '{}', name: '' };
    this.asked.update((n) => n + 1);
    const answer = await new Promise<Answer>((done) => {
      const id = ++this.last;
      this.answers.set(id, done);
      this.tell({ t: 'ask', id, path, body });
    });
    this.asked.update((n) => n - 1);
    return answer;
  }

  /** While Python is loading or calculating, the department is shown as it was seen last. */
  private async seen(path: string): Promise<string | null> {
    if (this.ready().python && !this.planning()) return null;
    const view = await kept('view');
    return view && path === `departments/${JSON.parse(view).id}` ? view : null;
  }

  /** A new department is prepared for every month, so the first screen does not wait for Python. */
  private async first(): Promise<string | null> {
    if (this.ready().python) return null;
    const now = new Date();
    const month = new Date(now.getFullYear(), now.getMonth() + 1, 1, 12).toISOString().slice(0, 7);
    const response = await plain(new URL(`start/${month}.json`, document.baseURI)).catch(() => null);
    if (!response?.ok) return null;
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replace(/\+/g, '-').replace(/\//g, '_');
    const view = JSON.stringify({ ...(await response.json()), id });
    await keep({ view });
    this.tell({ t: 'adopt', view });
    return view;
  }

  plan(department: string, mode: string, hear: (text: string) => void): () => void {
    const id = ++this.last;
    this.hear = hear;
    this.planning.set(id);
    if (this.broken()) setTimeout(() => hear('{"stage":"failed"}'));
    else this.tell({ t: 'plan', id, department, mode });
    return () => {
      if (this.planning() !== id) return;
      this.tell({ t: 'stop' });
      setTimeout(() => this.planning() === id && this.planning.set(0)); // the question right after it is still answered at once
    };
  }
}
export const inside = new Inside();

/** Everything the pages ask of /api goes to the worker. */
export function takeRequests(to: Inside) {
  const root = new URL('.', document.baseURI).pathname;
  to.begin(!location.pathname.startsWith(`${root}v/`));

  window.fetch = async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith('/api/')) return plain(input, init);
    const { status, text } = await to.ask(input.slice(5), init?.body as string | undefined);
    return new Response(text, { status, headers: { 'Content-Type': 'application/json' } });
  };

  window.EventSource = class {
    onmessage: ((e: { data: string }) => void) | null = null;
    readonly close: () => void;
    constructor(url: string) {
      const { pathname, searchParams } = new URL(url, location.href);
      this.close = to.plan(pathname.split('/')[3]!, searchParams.get('mode')!, (data) => this.onmessage?.({ data }));
    }
  } as unknown as typeof EventSource;

  // Files: a link to the server becomes a file made here.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[download]');
    if (!a?.pathname.startsWith('/api/')) return;
    e.preventDefault();
    void to.ask(a.pathname.slice(5)).then(({ status, text, name }) => {
      if (status !== 200) return;
      const file = document.createElement('a');
      file.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.ics') ? 'text/calendar' : 'text/csv' }));
      file.download = name;
      file.click();
      setTimeout(() => URL.revokeObjectURL(file.href), 10_000);
    });
  }, true);
}
