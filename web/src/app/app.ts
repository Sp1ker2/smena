import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Days } from './days';
import { Desk } from './desk';
import { Grid } from './grid';
import { Panel } from './panel';
import { Progress } from './progress';
import { Scene } from './scene';
import { Share } from './share';
import { SkySwitch } from './sky-switch';
import { alone, holes, monthName, plural } from './words';

@Component({
  selector: 'app-root',
  imports: [Days, Grid, Panel, Progress, Scene, Share, SkySwitch],
  host: { '(document:keydown.escape)': 'close()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (desk.now(); as d) {
      <app-scene><h1>{{ d.doc.name }}</h1><p>График дежурств, {{ month() }}. 24 человека, день и ночь, отпуска и просьбы: алгоритм находит, кто когда выходит, и никто не работает без отдыха.</p></app-scene>
      <header>
        <div class="tools">
          @if (desk.viewer()) { <app-sky-switch /> } @else {
          <button type="button" class="link" [disabled]="!d.undo || desk.planning()" (click)="desk.change({ kind: 'undo' })">Отменить</button>
          <button type="button" class="link" [disabled]="empty() || desk.planning()" (click)="desk.change({ kind: 'clear' })">Очистить</button>
          <app-sky-switch />
          @if (!empty()) { <button type="button" class="plain" [disabled]="desk.planning() || same()" (click)="desk.change({ kind: 'publish' })">{{ same() ? 'Опубликован' : 'Опубликовать' }}</button> }
          @if (same()) { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.change({ kind: 'next' })">Следующий месяц</button> }
          @else if (d.doc.published) { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('repair')">Закрыть дыры, меняя поменьше</button> }
          @else { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('new')">{{ empty() ? 'Составить график' : 'Составить заново' }}</button> }
          @if (d.doc.shown || d.doc.published) { <app-share /> }
          }
        </div>
      </header>

      @if (desk.problem(); as p) { <p class="problem toast" role="alert">{{ p }} <button type="button" class="link" (click)="desk.problem.set('')">Понятно</button></p> }
      @if (desk.planning()) { <app-progress /> } @else {
        <p class="state" role="status">
          @if (desk.viewer()) { Нажмите на своё имя: там ваши часы и смены для календаря телефона. }
          @else if (empty()) { График пуст. Нажмите «Составить график» или расставьте смены сами: щёлкните по клетке.@if (d.doc.before) { Бледным показан конец прошлого месяца: кто работал в последние дни, тот сначала отдохнёт.} }
          @else {
            <b [class.bad]="missing()">{{ missing() ? 'Не хватает людей: ' + missing() + ' ' + places() : 'Все смены закрыты' }}.</b>
            @if (leaderless(); as n) { <b class="bad">Смен без старшей: {{ n }}.</b> }
            <b [class.bad]="d.review.broken.length">{{ d.review.broken.length ? 'Нарушений правил: ' + d.review.broken.length : 'Правила отдыха соблюдены' }}.</b>
            @if (wishes(); as w) { Выполнено {{ w.done }} из {{ w.all }} просьб. }
          }
        </p>
        @if (d.doc.result; as r) {
          <details>
            <summary>Насколько хорош этот график? Неудобств на {{ round(r.cost) }} баллов, доказано, что меньше {{ round(r.bound) }} не бывает</summary>
            <p>Баллы складываются из всего, что неприятно людям: 100 за нехватку человека в смене, 60 за смену без старшей, 8 за невыполненную просьбу, 9 за каждую смену сверх нормы или меньше неё, 1,5 за лишнего человека, а ещё за неравные ночи и выходные и за одиночные рабочие дни@if (r.mode === 'repair') {, 12 за каждое изменение опубликованного графика}. Вторая цифра не оценка, а доказательство: алгоритм показал, что дешевле нельзя, если держать каждого не дальше двух смен от нормы и давать не больше 9 ночей и 5 рабочих выходных. Расчёт занял {{ round(r.seconds) }} с.</p>
          </details>
        }
      }

      <div class="work" [class.open]="panel()"><div class="views" role="group" aria-label="Вид"><button type="button" [attr.aria-pressed]="!table()" (click)="table.set(false)">По дням</button><button type="button" [attr.aria-pressed]="table()" (click)="table.set(true)">Весь месяц</button></div>
        <app-grid [class.unseen]="!table()" /><app-days [class.unseen]="table()" />@if (panel()) { <button type="button" class="backdrop" tabindex="-1" aria-label="Закрыть панель" (click)="close()"></button><app-panel /> }</div>

      @if (!empty()) { <p class="take"><button type="button" class="link" [disabled]="desk.planning()" (click)="print()">Распечатать</button><a [href]="'/api/' + desk.path() + '/table.csv'" download>Таблица для Excel</a></p> }

      <ul class="legend" aria-label="Обозначения">
        <li><i class="day">Д</i>день, 8–20</li><li><i class="night">Н</i>ночь, 20–8</li>@if (!desk.viewer()) { <li><i class="away"></i>отпуск</li><li class="private"><i class="ill"></i>болеет</li><li class="private"><i>♥</i>просьба выполнена</li><li class="private"><i>♡</i>не выполнена</li><li class="private"><i class="new"></i>изменено после публикации</li><li class="private"><i class="broken"></i>нарушено правило</li> }<li><i class="less">1</i>не хватает людей</li><li><i class="alone">2</i>нет старшей</li><li><i class="more">3</i>людей больше, чем нужно</li>@if (!desk.viewer()) { <li class="private"><i class="day pinned">Д</i>закреплено вручную</li> }
      </ul>
      <footer class="soft"><p>Люди и отделение придуманы. {{ desk.viewer() ? 'График меняет только старшая.' : 'Это ваша личная копия: можно менять всё.' }}</p>@if (!desk.viewer()) { <button type="button" class="link" [disabled]="desk.planning()" (click)="desk.fresh()">Начать с новой копии</button> } <a href="https://github.com/Sp1ker2/smena">Как это сделано</a></footer>
    } @else if (desk.problem()) {
      <p class="problem" role="alert">{{ desk.problem() }} <button type="button" class="link" (click)="desk.open()">Повторить</button> <button type="button" class="link" (click)="desk.fresh()">Открыть новое отделение</button></p>
    } @else { <p class="soft">Открываем отделение…</p> }`,
  styleUrl: './app.css',
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly table = signal(false); // only a phone has the choice
  protected readonly panel = computed(() => !!this.desk.pick() && !this.desk.planning());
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

  protected print(): void {
    this.desk.pick.set(null);
    setTimeout(() => print()); // when the panel has gone
  }

  protected close(): void {
    const pick = this.desk.pick();
    this.desk.pick.set(null);
    // The keyboard goes on from the same cell.
    if (pick?.kind === 'cell') document.querySelector<HTMLElement>(`[data-cell="${pick.person}:${pick.day}"]`)?.focus({ preventScroll: true });
  }
}
