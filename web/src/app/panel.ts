import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Desk } from './desk';
import { Face } from './face';
import type { Shift, Substitute, Swap } from './types';
import { dayName, shiftName } from './words';

@Component({
  selector: 'app-panel',
  imports: [Face],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="close" aria-label="Закрити" (click)="desk.pick.set(null)">×</button>
    @if (person(); as p) {
      <div class="head"><app-face [id]="p.id" [name]="p.name" [doctor]="p.group === 'doctors'" /><h2>{{ p.name }}</h2></div>
    }
    @if (cell(); as c) {
      <p>{{ c.date }}: <b>{{ c.away ? (c.away.kind === 'ill' ? 'хворіє' : 'у відпустці') : name[c.shift] }}</b></p>
      @for (e of c.errors; track e) { <p class="error">{{ e }}</p> }
      @if (c.away) {
        <button type="button" class="wide" (click)="desk.change({ kind: 'return', person: c.person, day: c.day })">{{ c.away.kind === 'ill' ? 'Уже одужав' : 'Скасувати відпустку' }}</button>
      } @else {
        <div class="seg" role="group" aria-label="Зміна">
          @for (s of shifts; track s) { <button type="button" [attr.aria-pressed]="c.shift === s" (click)="desk.change({ kind: 'shift', person: c.person, day: c.day, shift: s })">{{ name[s] }}</button> }
        </div>
        @if (c.pinned) { <p>Закріплено: розрахунок не зачепить цей день. <button type="button" class="link" (click)="desk.change({ kind: 'unpin', person: c.person, day: c.day })">Відкріпити</button></p> }
        <h3>Прохання працівника</h3>
        <div class="seg" role="group" aria-label="Прохання">
          @for (s of shifts; track s) { <button type="button" [attr.aria-pressed]="c.wish === s" (click)="desk.change({ kind: 'wish', person: c.person, day: c.day, want: c.wish === s ? null : s })">{{ name[s] }}</button> }
        </div>
        <h3>Не вийде на роботу</h3>
        <label>по яке число <select #to>@for (d of c.rest; track d) { <option [value]="d" [selected]="d === c.day + 4">{{ d + 1 }}</option> }</select></label>
        <div class="row">
          <button type="button" class="plain" (click)="away(c.person, c.day, to.value, 'ill')">Захворів</button>
          <button type="button" class="plain" (click)="away(c.person, c.day, to.value, 'vacation')">Відпустка</button>
        </div>
        @if (c.shift) {
          <h3>З ким помінятися зміною</h3>
          @if (trades(); as l) {
            <ul>
              @for (s of l; track s.person + s.day) {
                <li>
                  <span><b>{{ who(s.person) }}</b><small>натомість {{ date(s.day) }}, {{ name[s.shift] }}{{ s.notes.length ? '; ' + s.notes.join(', ') : '' }}</small></span>
                  <button type="button" class="plain" [attr.aria-label]="'Поміняти: ' + who(s.person) + ', ' + date(s.day)" (click)="desk.change({ kind: 'swap', person: c.person, day: c.day, other: s.person, to: s.day })">Поміняти</button>
                </li>
              } @empty { <li>Без порушення правил немає з ким</li> }
            </ul>
          } @else { <p>Перевіряємо правила…</p> }
        }
      }
    } @else if (about(); as a) {
      <dl>
        <dt>Години</dt><dd>{{ a.hours }} за норми {{ a.norm }}</dd>
        <dt>Нічні зміни</dt><dd>{{ a.nights }}, порівну було б {{ comma(a.fair_nights) }}</dd>
        <dt>Робочі вихідні</dt><dd>{{ a.weekends }}, порівну {{ comma(a.fair_weekends) }}</dd>
        @if (!desk.viewer()) { <dt>Прохання</dt><dd>{{ a.wishes ? 'виконано ' + a.granted + ' із ' + a.wishes : 'немає' }}</dd> }
        @if (a.changed.length) { <dt>Змінено після публікації</dt><dd>{{ days(a.changed) }}</dd> }
      </dl>
      <a class="wide" [href]="'/api/' + desk.path() + '/people/' + a.id + '.ics'" download>Зміни в календар телефона</a>
    } @else if (cover(); as c) {
      <h2>{{ c.date }}, {{ name[c.shift] }}</h2>
      <p>{{ c.group === 'doctors' ? 'Лікарів' : 'Медсестер' }} {{ c.have }}, потрібно {{ c.need }}.
        @if (!desk.viewer()) { <span class="need"><button type="button" class="plain" aria-label="Потрібно менше" [disabled]="!c.need" (click)="desk.change({ kind: 'need', group: c.group, day: c.day, shift: c.shift, count: c.need - 1 })">−</button><button type="button" class="plain" aria-label="Потрібно більше" [disabled]="c.need > 8" (click)="desk.change({ kind: 'need', group: c.group, day: c.day, shift: c.shift, count: c.need + 1 })">+</button></span> }</p>
      @if (!c.senior) { <p class="error">У зміні немає старшої</p> }
      @if (desk.viewer()) {
        <h3>Хто працює</h3>
        <ul>@for (p of c.there; track p.id) { <li><b>{{ p.name }}</b></li> } @empty { <li>Нікого</li> }</ul>
      } @else {
      <h3>Хто може вийти</h3>
      @if (list(); as l) {
        <ul>
          @for (s of l; track s.person) {
            <li [class.no]="!s.ok">
              <span><b>{{ who(s.person) }}</b><small>{{ s.ok ? s.notes.join(', ') : s.why }}</small></span>
              @if (s.ok) { <button type="button" class="plain" (click)="desk.change({ kind: 'shift', person: s.person, day: c.day, shift: c.shift })">Поставити</button> }
            </li>
          }
        </ul>
      } @else { <p>Перевіряємо правила…</p> }
      }
    }`,
  styles: `
    :host { position: relative; animation: slide .28s cubic-bezier(.2, .9, .3, 1); display: grid; gap: 10px; align-content: start; background: var(--card); border-radius: 14px; padding: 18px 20px 22px; max-height: calc(100dvh - 40px); overflow: auto; }
    .close { position: sticky; top: -8px; justify-self: end; margin: -8px -10px -46px 0; z-index: 1; width: 44px; height: 44px; border-radius: 50%; background: var(--card); font-size: 26px; line-height: 1; color: var(--soft); }
    .head { display: flex; gap: 12px; align-items: center; padding-right: 30px; } .head app-face { width: 46px; height: 46px; }
    h2 { padding-right: 26px; } h3 { font-size: 15px; font-weight: 600; margin-top: 8px; }
    @keyframes slide { from { transform: translate(var(--from, 40px 0)); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { :host { animation: none; } }
    @media (pointer: coarse) { .seg button, .row button, select, .link { min-height: 42px; } }
    .error { color: var(--bad-text); font-weight: 600; }
    .row { display: flex; gap: 8px; }
    .need { display: inline-flex; gap: 4px; margin-left: 6px; } .need button { width: 40px; height: 40px; padding: 0; }
    select { padding: 5px 8px; border: 1.5px solid var(--line); border-radius: 7px; background: var(--card); }
    dl { display: grid; gap: 2px; } dt { font-size: 13px; color: var(--soft); } dd { margin: 0 0 8px; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 0; border-top: 1px solid var(--line); line-height: 1.25; }
    li small { display: block; color: var(--soft); font-size: 13px; } .no b { font-weight: 400; }`,
})
export class Panel {
  protected readonly desk = inject(Desk);
  protected readonly name = shiftName;
  protected readonly shifts: Shift[] = [1, 2, 0];
  protected readonly list = signal<Substitute[] | null>(null);
  protected readonly trades = signal<Swap[] | null>(null);
  private readonly doc = computed(() => this.desk.now()!.doc);

  protected readonly person = computed(() => {
    const p = this.desk.pick();
    return p && p.kind !== 'cover' ? this.doc().people.find((x) => x.id === p.person) : undefined;
  });
  protected readonly about = computed(() => {
    const p = this.desk.pick();
    return p?.kind === 'person' || (p?.kind === 'cell' && this.desk.viewer()) ? this.desk.now()!.review.people.find((x) => x.id === p.person) : undefined;
  });
  protected readonly cell = computed(() => {
    const p = this.desk.pick();
    if (p?.kind !== 'cell' || this.desk.viewer()) return null;
    const doc = this.doc();
    const row = doc.roster[p.person]!;
    return {
      ...p, date: dayName(doc.first, p.day), shift: row[p.day]!,
      away: doc.absences.find((a) => a.person === p.person && a.from <= p.day && p.day <= a.to),
      wish: doc.wishes.find((w) => w.person === p.person && w.day === p.day)?.want,
      pinned: doc.pins.some(([who, d]) => who === p.person && d === p.day),
      errors: this.desk.now()!.review.broken.filter((b) => b.person === p.person && b.day === p.day).map((b) => b.text),
      rest: row.map((_, i) => i).slice(p.day),
    };
  });
  protected readonly cover = computed(() => {
    const p = this.desk.pick();
    if (p?.kind !== 'cover') return null;
    return { ...p, ...this.desk.now()!.review.cover[p.group]![p.day]![p.shift - 1]!, date: dayName(this.doc().first, p.day), there: this.doc().people.filter((x) => x.group === p.group && this.doc().roster[x.id]![p.day] === p.shift) };
  });

  constructor() {
    effect(() => {
      const p = this.desk.pick();
      const now = this.desk.now(); // after every edit the advice is new
      if (this.desk.viewer()) return;
      if (p?.kind === 'cell') untracked(() => {
        this.trades.set(null);
        if (!this.cell()?.shift) return;
        this.desk.swaps(p.person, p.day).then(
          (l) => this.desk.pick() === p && this.desk.now() === now && this.trades.set(l),
          (e: Error) => this.desk.problem.set(e.message),
        );
      });
      if (p?.kind !== 'cover') return;
      untracked(() => {
        this.desk.substitutes(p.group, p.day, p.shift).then(
          (l) => this.desk.pick() === p && this.list.set(l),
          (e: Error) => this.desk.problem.set(e.message),
        );
      });
    });
  }

  protected away(person: string, day: number, to: string, why: 'ill' | 'vacation'): void {
    void this.desk.change({ kind: 'absence', person, day, to: Number(to), why });
  }
  protected who = (id: string) => this.doc().people.find((p) => p.id === id)?.name;
  protected date = (day: number) => dayName(this.doc().first, day);
  protected comma = (n: number) => String(n).replace('.', ',');
  protected days = (list: number[]) => list.map((d) => d + 1).join(', ');
}
