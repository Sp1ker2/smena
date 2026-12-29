import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { Desk } from './desk';
import { Face } from './face';
import { dayName, dayOf, groupName, isWeekend, weekday } from './words';

/** The roster for a phone: a day and the people who work on it. */
@Component({
  selector: 'app-days',
  imports: [Face],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="strip" role="group" aria-label="День">
      @for (d of days(); track d.day) {
        <button type="button" [class.weekend]="d.weekend" [class.hole]="d.hole" [attr.aria-pressed]="d.day === day()" [attr.aria-label]="d.name + (d.hole ? ', бракує людей' : '')" (click)="day.set(d.day)"><small>{{ d.week }}</small>{{ ' ' + (d.day + 1) }}</button>
      }
    </div>
    <h2>{{ name() }}</h2>
    @for (s of shifts(); track s.shift) {
      <section [class.night]="s.shift === 2">
        <h3>{{ s.shift === 1 ? 'День, 8–20' : 'Ніч, 20–8' }}</h3>
        @for (g of s.groups; track g.id) {
          <button type="button" class="count" [class.less]="g.cover.have < g.cover.need || !g.cover.senior" (click)="desk.pick.set({ kind: 'cover', group: g.id, day: day(), shift: s.shift })">{{ g.name }}: {{ g.cover.have }} із {{ g.cover.need }}@if (!g.cover.senior) {, немає старшої}</button>
          <ul>
            @for (p of g.people; track p.id) {
              <li><button type="button" (click)="desk.pick.set({ kind: 'cell', person: p.id, day: day() })"><app-face [id]="p.id" [name]="p.name" [doctor]="g.id === 'doctors'" /><span>{{ p.name }}@if (p.senior) { <small>старша зміни</small> }</span></button></li>
            }
          </ul>
        }
      </section>
    }`,
  styles: `
    :host { gap: 12px; }
    .strip { display: flex; gap: 4px; overflow-x: auto; padding: 4px 2px 8px; scrollbar-width: none; scroll-snap-type: x proximity; }
    .strip button { flex: none; width: 46px; height: 58px; border-radius: 12px; background: var(--card); font-weight: 600; font-size: 17px; line-height: 1.2; scroll-snap-align: center; position: relative; }
    .strip small { display: block; font-size: 12px; font-weight: 400; }
    .strip .weekend { color: var(--rest); }
    .strip [aria-pressed='true'] { background: var(--ink); color: var(--back); }
    .strip .hole::after { content: ''; position: absolute; right: 5px; top: 5px; width: 8px; height: 8px; border-radius: 50%; background: var(--bad); }
    section { background: var(--day); color: var(--on-day); border-radius: 16px; padding: 14px 16px; display: grid; gap: 8px; }
    .night { background: var(--night); color: var(--on-night); }
    h3 { font-size: 18px; }
    .count { text-align: left; min-height: 40px; text-decoration: underline; text-underline-offset: 3px; }
    .less { font-weight: 700; } .less::before { content: '⚠ '; }
    ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; }
    li button { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 48px; text-align: left; line-height: 1.15; }
    li small { display: block; font-size: 12px; }`,
})
export class Days {
  protected readonly desk = inject(Desk);
  private readonly doc = computed(() => this.desk.now()!.doc);
  /** Starts with the first day that has a hole. */
  protected readonly day = linkedSignal<string, number>({ source: () => this.doc().first, computation: () => Math.max(0, this.days().findIndex((d) => d.hole)) });
  protected readonly name = computed(() => dayName(this.doc().first, this.day()));
  protected readonly days = computed(() => {
    const { doc, review } = this.desk.now()!;
    const empty = Object.values(doc.roster).every((r) => r.every((s) => !s));
    return Object.values(doc.roster)[0]!.map((_, day) => {
      const d = dayOf(doc.first, day);
      const hole = !empty && Object.values(review.cover).some((g) => g[day]!.some((c) => c.have < c.need || !c.senior));
      return { day, week: weekday(d), weekend: isWeekend(d), name: dayName(doc.first, day), hole };
    });
  });
  protected readonly shifts = computed(() => {
    const roster = this.desk.roster();
    const day = this.day();
    return ([1, 2] as const).map((shift) => ({
      shift,
      groups: Object.keys(this.doc().need).map((id) => {
        const people = this.doc().people.filter((p) => p.group === id && roster[p.id]![day] === shift);
        const senior = people.filter((p) => p.senior).length >= (this.doc().seniors[id] ?? 0);
        return { id, name: groupName[id] ?? id, people, cover: { have: people.length, need: this.doc().need[id]![day]![shift - 1]!, senior } };
      }),
    }));
  });
}
