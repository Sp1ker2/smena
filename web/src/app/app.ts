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
      <app-scene><h1>{{ d.doc.name }}</h1><p>Графік чергувань, {{ month() }}. 24 людини, день і ніч, відпустки й прохання: алгоритм знаходить, хто коли виходить, і ніхто не працює без відпочинку.</p></app-scene>
      <header>
        <div class="tools">
          @if (desk.viewer()) { <app-sky-switch /> } @else {
          <button type="button" class="link" [disabled]="!d.undo || desk.planning()" (click)="desk.change({ kind: 'undo' })">Скасувати</button>
          <button type="button" class="link" [disabled]="empty() || desk.planning()" (click)="desk.change({ kind: 'clear' })">Очистити</button>
          <app-sky-switch />
          @if (!empty()) { <button type="button" class="plain" [disabled]="desk.planning() || same()" (click)="desk.change({ kind: 'publish' })">{{ same() ? 'Опубліковано' : 'Опублікувати' }}</button> }
          @if (same()) { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.change({ kind: 'next' })">Наступний місяць</button> }
          @else if (d.doc.published) { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('repair')">Закрити діри, змінюючи якнайменше</button> }
          @else { <button type="button" class="main" [disabled]="desk.planning()" (click)="desk.plan('new')">{{ empty() ? 'Скласти графік' : 'Скласти заново' }}</button> }
          @if (d.doc.shown || d.doc.published) { <app-share /> }
          }
        </div>
      </header>

      @if (desk.problem(); as p) { <p class="problem toast" role="alert">{{ p }} <button type="button" class="link" (click)="desk.problem.set('')">Зрозуміло</button></p> }
      @if (desk.planning()) { <app-progress /> } @else {
        <p class="state" role="status">
          @if (desk.viewer()) { Натисніть своє ім’я: там ваші години та зміни для календаря телефона. }
          @else if (empty()) { Графік порожній. Натисніть «Скласти графік» або розставте зміни самі: клацніть клітинку.@if (d.doc.before) { Блідим показано кінець минулого місяця: хто працював в останні дні, спершу відпочине.} }
          @else {
            <b [class.bad]="missing()">{{ missing() ? 'Бракує людей: ' + missing() + ' ' + places() : 'Усі зміни закриті' }}.</b>
            @if (leaderless(); as n) { <b class="bad">Змін без старшої: {{ n }}.</b> }
            <b [class.bad]="d.review.broken.length">{{ d.review.broken.length ? 'Порушень правил: ' + d.review.broken.length : 'Правила відпочинку дотримано' }}.</b>
            @if (wishes(); as w) { Виконано {{ w.done }} із {{ w.all }} прохань. }
          }
        </p>
        @if (d.doc.result; as r) {
          <details>
            <summary>Наскільки добрий цей графік? Незручностей на {{ round(r.cost) }} балів, доведено, що менше {{ round(r.bound) }} не буває</summary>
            <p>Бали складаються з усього, що неприємно людям: 100 за брак людини у зміні, 60 за зміну без старшої, 8 за невиконане прохання, 9 за кожну зміну понад норму або менше за неї, 1,5 за зайву людину, а ще за нерівні ночі й вихідні та за поодинокі робочі дні@if (r.mode === 'repair') {, 12 за кожну правку опублікованого графіка}. Друге число не оцінка, а доказ: алгоритм показав, що дешевше не можна, якщо тримати кожного не далі ніж за дві зміни від норми й давати не більше 9 ночей і 5 робочих вихідних. Розрахунок тривав {{ round(r.seconds) }} с.</p>
          </details>
        }
      }

      <div class="work" [class.open]="panel()"><div class="views" role="group" aria-label="Вигляд"><button type="button" [attr.aria-pressed]="!table()" (click)="table.set(false)">По днях</button><button type="button" [attr.aria-pressed]="table()" (click)="table.set(true)">Увесь місяць</button></div>
        <app-grid [class.unseen]="!table()" /><app-days [class.unseen]="table()" />@if (panel()) { <button type="button" class="backdrop" tabindex="-1" aria-label="Закрити панель" (click)="close()"></button><app-panel /> }</div>

      @if (!empty()) { <p class="take"><button type="button" class="link" [disabled]="desk.planning()" (click)="print()">Роздрукувати</button><a [href]="'/api/' + desk.path() + '/table.csv'" download>Таблиця для Excel</a></p> }

      <ul class="legend" aria-label="Позначення">
        <li><i class="day">Д</i>день, 8–20</li><li><i class="night">Н</i>ніч, 20–8</li>@if (!desk.viewer()) { <li><i class="away"></i>відпустка</li><li class="private"><i class="ill"></i>хворіє</li><li class="private"><i>♥</i>прохання виконано</li><li class="private"><i>♡</i>не виконано</li><li class="private"><i class="new"></i>змінено після публікації</li><li class="private"><i class="broken"></i>порушено правило</li> }<li><i class="less">1</i>бракує людей</li><li><i class="alone">2</i>немає старшої</li><li><i class="more">3</i>людей більше, ніж потрібно</li>@if (!desk.viewer()) { <li class="private"><i class="day pinned">Д</i>закріплено вручну</li> }
      </ul>
      <footer class="soft"><p>Люди й відділення вигадані. {{ desk.viewer() ? 'Графік змінює лише старша.' : 'Це ваша особиста копія: можна змінювати все.' }}</p>@if (!desk.viewer()) { <button type="button" class="link" [disabled]="desk.planning()" (click)="desk.fresh()">Почати з нової копії</button> } <a href="https://github.com/Sp1ker2/smena">Як це зроблено</a> <a href="docs/">API</a></footer>
    } @else if (desk.problem()) {
      <p class="problem" role="alert">{{ desk.problem() }} <button type="button" class="link" (click)="desk.open()">Повторити</button> <button type="button" class="link" (click)="desk.fresh()">Відкрити нове відділення</button></p>
    } @else { <p class="soft">Відкриваємо відділення…</p> }`,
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
  protected readonly places = computed(() => plural(this.missing(), 'місце', 'місця', 'місць'));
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
