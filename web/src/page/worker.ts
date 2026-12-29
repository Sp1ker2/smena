import about from './built/about.json';
import { keep, kept } from './kept';
import type { Answer, ToPage, ToWorker } from './messages';

const SECONDS = 25; // for one calculation, as on the server

interface Proxy { destroy(): void; toJs(options?: object): unknown }
interface Plan extends Proxy { step(): string; finish(): boolean }
interface Office {
  ask(path: string, body?: string): Proxy;
  plan(id: string, mode: string, seconds: number): Plan;
  adopt(id: string, version: number, doc: string): void;
  save(): Proxy;
  load(data: unknown): void;
}
interface Pyodide {
  FS: { mkdirTree(path: string): void; writeFile(path: string, text: string): void };
  loadPackage(name: string, options: object): Promise<unknown>;
  runPython(code: string): unknown;
  toPy(value: unknown): unknown;
}

const post = (m: ToPage) => postMessage(m);
const folder = new URL(`${about.folder}/`, location.href).href;
const quiet = { messageCallback: () => {} };

// --- loading

const sizes: Record<string, number> = about.sizes;
const heavy = (name: string) => name.startsWith('scipy');
const sum = (list: string[]) => list.reduce((n, name) => n + sizes[name]!, 0);
const total = { python: sum(Object.keys(sizes).filter((n) => !heavy(n))), calculation: sum(Object.keys(sizes).filter(heavy)) };
const got = { python: 0, calculation: 0 };

/** Counts what has come. The biggest file is packed by us, so that it is small on any hosting. */
const plain = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const name = (input instanceof Request ? input.url : String(input)).split('/').pop()!;
  const packed = `${name}.bin` in sizes;
  const file = packed ? `${name}.bin` : name;
  if (!(file in sizes)) return plain(input, init);
  const response = await plain(folder + file, init);
  if (!response.ok || !response.body) return response;
  const part = heavy(name) ? 'calculation' : 'python';
  let body: ReadableStream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, to) {
      got[part] += chunk.length;
      post({ t: 'loaded', python: got.python / total.python, calculation: got.calculation / total.calculation });
      to.enqueue(chunk);
    },
  }));
  if (packed) body = body.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream);
  return new Response(body, { headers: { 'Content-Type': packed ? 'application/wasm' : 'application/octet-stream' } });
};

let py: Pyodide;
let office: Office;

async function python() {
  const { loadPyodide } = await import(/* @vite-ignore */ `${folder}pyodide.mjs`);
  py = await loadPyodide({ indexURL: folder, packages: ['numpy'], ...quiet });
  py.FS.mkdirTree('/app/planner');
  for (const [name, text] of Object.entries(about.sources)) py.FS.writeFile(`/app/planner/${name}`, text);
  office = py.runPython('import sys\nsys.path.insert(0, "/app")\nfrom planner.page import Page\nPage()') as Office;
  await alone(async () => {
    await refresh();
    const view = await kept('view');
    if (view && adopt(view)) await save(view); // the page was closed before Python was ready
  });
  post({ t: 'ready', what: 'python' });
}

async function calculation() {
  await ready;
  await py.loadPackage('scipy', quiet);
  py.runPython('import planner.solve');
  post({ t: 'ready', what: 'calculation' });
}

let begun!: (calculation: boolean) => void;
const start = new Promise<boolean>((go) => (begun = go));
const ready = start.then(python);
const full = start.then((wanted) => (wanted ? calculation() : undefined));
Promise.all([ready, full]).catch((e) => {
  console.error(e);
  post({ t: 'broken' });
});

// --- the database is one for all tabs: each looks if its copy is still fresh

let stamp = '';

const alone = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks ? (navigator.locks.request('smena', work) as Promise<T>) : work();

async function refresh() {
  const now = await kept('stamp');
  if (!now || now === stamp) return;
  const base = await kept('base');
  if (base) office.load(py.toPy(base));
  stamp = now;
}

async function save(view?: string) {
  const bytes = office.save();
  stamp = crypto.randomUUID();
  await keep({ base: bytes.toJs() as Uint8Array<ArrayBuffer>, stamp, ...(view && { view }) });
  bytes.destroy();
}

function adopt(view: string): boolean {
  const { id, version, doc } = JSON.parse(view);
  if (ask(`departments/${id}`).status === 200) return false;
  office.adopt(id, version, JSON.stringify(doc));
  return true;
}

function ask(path: string, body?: string): Answer {
  const answer = office.ask(path, body);
  const plain = answer.toJs({ dict_converter: Object.fromEntries }) as Answer;
  answer.destroy();
  return plain;
}

/** Undefined when the answer is not a whole department. */
const whole = (path: string, a: Answer) => (/^departments(\/[\w-]+(\/edit)?)?$/.test(path) ? a.text : undefined);

// --- calculations

let running = 0;

async function plan(id: number, department: string, mode: string) {
  running = id;
  const tell = (text: string) => running === id && post({ t: 'news', id, text });
  tell('{"stage":"waiting"}');
  let steps: Plan | undefined;
  try {
    await full;
    steps = await alone(async () => (await refresh(), office.plan(department, mode, SECONDS)));
    for (;;) {
      await new Promise((go) => setTimeout(go)); // to hear if the page wants to stop
      if (running !== id) return;
      const text = steps.step();
      const { stage } = JSON.parse(text);
      if (stage !== 'done') {
        tell(text);
        if (stage === 'impossible') return;
        continue;
      }
      const saved = await alone(async () => {
        await refresh();
        const path = `departments/${department}`;
        return steps!.finish() && (await save(ask(path).text), true);
      });
      return tell(saved ? text : '{"stage":"conflict"}');
    }
  } catch (e) {
    console.error(e);
    tell('{"stage":"failed"}');
  } finally {
    steps?.destroy();
    if (running === id) running = 0;
  }
}

onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
  if (m.t === 'begin') return begun(m.calculation);
  if (m.t === 'stop') return (running = 0);
  await ready;
  if (m.t === 'adopt') return alone(async () => { if (adopt(m.view)) await save(m.view); });
  if (m.t === 'plan') return plan(m.id, m.department, m.mode);
  const answer = await alone(async () => {
    await refresh();
    const a = ask(m.path, m.body);
    if (m.body !== undefined && a.status === 200) await save(whole(m.path, a));
    return a;
  });
  post({ t: 'answer', id: m.id, answer });
};
