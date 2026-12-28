import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Desk } from './desk';
import { Grid } from './grid';
import { Panel } from './panel';
import { Progress } from './progress';
import { dark, toggleTheme } from './theme';
import { alone, holes, monthName, plural } from './words';

@Component({
  selector: 'app-root',
  imports: [Grid, Panel, Progress],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (desk.now(); as d) {
      <header>
        <div><h1>{{ d.doc.name }}</h1><p class="soft">График дежурств, {{ month() }}</p></div>
        <div class="tools">
          <button type="button" class="link" [disabled]="!d.undo || desk.planning()" (click)="desk.change({ kind: 'undo' })">Отменить</button>
          <button type="button" class="link" [disabled]="empty() || desk.planning()" (click)="desk.change({ kind: 'clear' })">Очистить</button>
          <button type="button" class="link" (click)="toggle()">{{ dark() ? 'Светлая тема' : 'Тёмная тема' }}</button>
          @if (!empty()) { <button type="button" class="plain" [disabled]="desk.planning() || same()" (click)="desk.change({ kind: 'publish' })">{{ same() ? 'Опубликован' : 'Опубликовать' }}</button> }
          @if (d.doc.published) { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('repair')">Закрыть дыры, меняя поменьше</button> }
          @else { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('new')">{{ empty() ? 'Составить график' : 'Составить заново' }}</button> }
        </div>
      </header>

      @if (desk.problem(); as p) { <p class="problem" role="alert">{{ p }}</p> }
      @if (desk.planning()) { <app-progress /> } @else {
        <p class="state" role="status">
          @if (empty()) { График пуст. Нажмите «Составить график» или расставьте смены сами: щёлкните по клетке. }
          @else {
            <b [class.bad]="missing()">{{ missing() ? 'Не хватает людей: ' + missing() + ' ' + places() : 'Все смены закрыты' }}.</b>
            @if (leaderless(); as n) { <b class="bad">Смен без старшей: {{ n }}.</b> }
            <b [class.bad]="d.review.broken.length">{{ d.review.broken.length ? 'Нарушений правил: ' + d.review.broken.length : 'Правила отдыха соблюдены' }}.</b>
            @if (wishes(); as w) { Выполнено {{ w.done }} из {{ w.all }} просьб. }
          }
        </p>
        @if (d.doc.result; as r) {
          <details>
            <summary>Насколько хорош этот график: штраф {{ round(r.cost) }}, меньше {{ round(r.bound) }} не бывает</summary>
            <p>Штраф складывается из всего, что неприятно людям: 100 за нехватку человека в смене, 60 за смену без старшей, 8 за невыполненную просьбу, 9 за каждую смену сверх нормы или меньше неё, 1,5 за лишнего человека, а ещё за неравные ночи и выходные и за одиночные рабочие дни@if (r.mode === 'repair') {, 12 за каждое изменение опубликованного графика}. Вторая цифра не оценка, а доказательство: алгоритм показал, что дешевле нельзя, если держать каждого не дальше двух смен от нормы и давать не больше 9 ночей и 5 рабочих выходных. Расчёт занял {{ round(r.seconds) }} с.</p>
          </details>
        }
      }

      <div class="work" [class.open]="desk.pick()"><app-grid />@if (desk.pick() && !desk.planning()) { <app-panel /> }</div>

      <ul class="legend" aria-label="Обозначения">
        <li><i class="day">Д</i>день, 8–20</li><li><i class="night">Н</i>ночь, 20–8</li><li><i class="away"></i>отпуск</li><li><i class="ill"></i>болеет</li><li><i>♥</i>просьба выполнена</li><li><i>♡</i>не выполнена</li><li><i class="new"></i>изменено после публикации</li>
      </ul>
      <footer class="soft"><p>Люди и отделение придуманы. Это ваша личная копия: можно менять всё.</p><button type="button" class="link" [disabled]="desk.planning()" (click)="desk.fresh()">Начать с новой копии</button> <a href="https://github.com/Sp1ker2/smena">Как это сделано</a></footer>
    } @else if (desk.problem()) {
      <p class="problem" role="alert">{{ desk.problem() }} <button type="button" class="link" (click)="desk.open()">Повторить</button> <button type="button" class="link" (click)="desk.fresh()">Открыть новое отделение</button></p>
    } @else { <p class="soft">Открываем отделение…</p> }`,
  styleUrl: './app.css',
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly dark = dark;
  protected readonly toggle = toggleTheme;
  protected readonly round = Math.round;
  protected readonly month = computed(() => monthName(this.desk.now()!.doc.first));
  protected readonly empty = computed(() => Object.values(this.desk.roster()).every((r) => r.every((s) => !s)));
  protected readonly missing = computed(() => holes(this.desk.now()!.review.cover));
  protected readonly leaderless = computed(() => alone(this.desk.now()!.review.cover));
  protected readonly places = computed(() => plural(this.missing(), 'место', 'места', 'мест'));
  protected readonly same = computed(() => {
    const { published, roster } = this.desk.now()!.doc;
    return !!published && JSON.stringify(published) === JSON.stringify(roster);
  });
  protected readonly wishes = computed(() => {
    const people = this.desk.now()!.review.people;
    const all = people.reduce((n, p) => n + p.wishes, 0);
    return all ? { all, done: people.reduce((n, p) => n + p.granted, 0) } : null;
  });

  constructor() { void this.desk.open(); }
}
