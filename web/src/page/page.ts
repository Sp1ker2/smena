import { ChangeDetectionStrategy, Component } from '@angular/core';
import { App } from '../app/app';
import { inside } from './inside';

/** The frame of the version without a server: a line about where it works, and the loading of Python. */
@Component({
  selector: 'app-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [App],
  template: `
    <p class="where soft"><span>Працює у вашому браузері, без сервера</span> <a href="https://sp1ker2.github.io/" target="_top">Усі проєкти</a></p>
    <app-root />
    @if (inside.broken()) {
      <p class="wait" role="alert">Не вдалося завантажити Python. Перевірте зв’язок. Потрібен браузер, не старший за 2023 рік. <button type="button" class="link" (click)="again()">Спробувати ще раз</button></p>
    } @else if (inside.waiting(); as w) {
      <div class="wait" role="status">
        <p>{{ w.what === 'python' ? 'Завантажуємо Python у ваш браузер' : 'Завантажуємо розрахунок' }}: {{ w.percent }} %</p>
        <progress max="100" [value]="w.percent"></progress>
        <small>Це потрібно один раз. Ваша дія виконається одразу після цього.</small>
      </div>
    }`,
  styles: `
    .where { display: flex; flex-wrap: wrap; gap: 0 14px; justify-content: space-between; max-width: 1900px; margin: 0 auto; padding: 8px clamp(10px, 2vw, 28px) 0; font-size: 13px; }
    .wait { position: fixed; z-index: 10; bottom: 16px; left: 50%; translate: -50% 0; display: grid; gap: 6px; width: min(400px, calc(100vw - 24px)); padding: 14px 18px; border-radius: 12px; background: var(--ink); color: var(--back); box-shadow: 0 8px 30px #0005; font-variant-numeric: tabular-nums; animation: come .3s .4s backwards; }
    @keyframes come { from { opacity: 0; transform: translateY(40px); } }
    small { font-size: 13px; opacity: .8; }
    progress { width: 100%; height: 5px; border: 0; border-radius: 3px; overflow: hidden; appearance: none; background: color-mix(in srgb, var(--back) 25%, transparent); }
    progress::-webkit-progress-bar { background: color-mix(in srgb, var(--back) 25%, transparent); }
    progress::-webkit-progress-value { background: var(--day); }
    progress::-moz-progress-bar { background: var(--day); }
    @media (max-width: 400px) { small { display: none; } }
    @media (prefers-reduced-motion: reduce) { .wait { animation: none; } }
    @media print { .where, .wait { display: none; } }`,
})
export class Page {
  protected readonly inside = inside;
  protected again = () => location.reload();
}
