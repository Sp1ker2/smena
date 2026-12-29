import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Desk } from './desk';
import { ONLY_HERE } from './share';
import { lines } from './words';

@Component({
  selector: 'app-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sky" aria-hidden="true"><svg viewBox="-50 -50 100 100"><circle r="46" class="disc" /><g class="turn"><circle cy="-27" r="12" fill="#ffc83d" /><path d="M5 17a11 11 0 1 0 5 16 9 9 0 0 1-5-16z" fill="#dcdcff" /></g><path d="M-46 8a46 46 0 0 0 92 0z" class="ground" /><path d="M-18 8v-22h36V8z" class="house" /><path d="M-3-9h6m-3-3v6" stroke="#e8455a" stroke-width="3" /><path d="M-13-1h6v5h-6zm20 0h6v5H7z" class="window" /></svg></div>
    <div class="text" role="status">
      <h2>{{ title() }}</h2>
      @if (last(); as p) { <p>{{ desk.stage() === 'search' ? 'Чернетка, де варіанти ще змішані' : 'Справжній графік' }}: незручностей на {{ round(p.cost) }} балів. Доведено, що менше {{ round(p.bound) }} не вийде. Перевірено {{ desk.columns() }} варіантів місяця.</p> } @else { <p>Спершу будуємо чернетку.</p> }
      <button type="button" class="link" (click)="desk.stop()">Зупинити</button>
    </div>
      <svg class="chart" viewBox="0 0 300 80" role="img" aria-label="Незручності падають, доведений мінімум зростає">
        <path [attr.d]="chart().bound" class="bound" /><path [attr.d]="chart().cost" class="cost" />
        <circle cx="300" [attr.cy]="chart().costY" r="4" class="dot" />
      </svg>
      <ul class="legend"><li><i class="a"></i>незручності</li><li><i class="b"></i>доведений мінімум</li></ul>
    `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 26px; background: var(--card); border-radius: 14px; padding: 16px 22px; }
    .sky svg { width: 92px; height: 92px; display: block; }
    .disc { fill: light-dark(#cfe0ff, #2a2660); } .ground { fill: light-dark(#8fbf8a, #3d6b52); } .house { fill: #fff; } .window { fill: #ffc83d; }
    .turn { animation: turn 5s linear infinite; }
    @keyframes turn { to { rotate: 360deg; } }
    .text { flex: 1 1 300px; min-height: 84px; }
    p { margin: 4px 0; font-variant-numeric: tabular-nums; }
    .chart { width: 300px; max-width: 100%; height: 80px; overflow: visible; }
    path { vector-effect: non-scaling-stroke; }
    .cost, .bound { fill: none; stroke-width: 2.5; stroke-linejoin: round; stroke: var(--accent); }
    .bound { stroke: var(--soft); stroke-dasharray: 5 4; }
    .dot { fill: var(--accent); }
    .legend { font-size: 13px; color: var(--soft); }
    i { display: inline-block; width: 18px; border-top: 3px solid var(--accent); margin-right: 7px; vertical-align: 4px; }
    .b { border-top-style: dashed; border-color: var(--soft); }
    @media (prefers-reduced-motion: reduce) { .turn { animation: none; } }`,
})
export class Progress {
  protected readonly desk = inject(Desk);
  private readonly here = inject(ONLY_HERE); // no server, so no queue
  protected readonly last = computed(() => this.desk.points().at(-1));
  protected readonly chart = computed(() => lines(this.desk.points(), 300, 80));
  protected readonly title = computed(() => ({ waiting: this.here ? 'Готуємося до розрахунку' : 'Чекаємо на вільний процесор', search: 'Шукаємо вдалі місяці для кожного', choose: 'Збираємо з них спільний графік' } as Record<string, string>)[this.desk.stage() ?? ''] ?? 'Готово');
  protected readonly round = Math.round;
}
