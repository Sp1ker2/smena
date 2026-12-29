import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, linkedSignal } from '@angular/core';
import { Desk } from './desk';
import { Face } from './face';
import type { Shift } from './types';
import { dayName, dayOf, groupName, isWeekend, shiftName, weekday } from './words';

interface Cell { shift: Shift; class: string; title: string }

@Component({
  selector: 'app-grid',
  imports: [Face],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scroll">
      <table [class.arrive]="desk.arrived()" [class.drawing]="desk.planning()" (keydown)="keys($event)">
        <thead>
          <tr>
            <th scope="col" class="who">Працівник</th>
            @for (d of past(); track $index) { <th scope="col" class="past"><b>{{ d.number }}</b>{{ d.week }}</th> }
            @for (d of days(); track $index) { <th scope="col" [class.weekend]="d.weekend"><b>{{ d.number }}</b>{{ d.week }}</th> }
            <th scope="col" class="sum">Години</th><th scope="col" class="sum rest">Ночі</th><th scope="col" class="sum rest">Вихідні</th>@if (!desk.viewer()) { <th scope="col" class="sum rest private">Прохання</th> }
          </tr>
        </thead>
        @for (g of groups(); track g.id) {
          <tbody>
            <tr class="group"><th scope="rowgroup" class="who">{{ g.name }}</th></tr>
            @for (p of g.people; track p.person.id) {
              <tr [class.chosen]="chosen() === p.person.id" [style.--p]="$index">
                <th scope="row" class="who">
                  <button type="button" (click)="desk.pick.set({ kind: 'person', person: p.person.id })">
                    <app-face [id]="p.person.id" [name]="p.person.name" [doctor]="g.id === 'doctors'" />
                    <span>{{ p.person.name }}@if (p.person.senior) { <small>старша зміни</small> } @else if (p.person.share < 1) { <small>пів ставки</small> }</span>
                  </button>
                </th>
                @for (c of p.before; track $index) { <td class="past"><i [class]="'s' + c.shift" role="img" [attr.aria-label]="c.title" [title]="c.title">{{ c.shift === 1 ? 'Д' : c.shift === 2 ? 'Н' : '' }}</i></td> }
                @for (c of p.cells; track $index) {
                  <td>
                    <button type="button" [class]="c.class" [style.--d]="$index" [attr.aria-label]="c.title" [title]="c.title" [attr.data-cell]="p.person.id + ':' + $index" [tabIndex]="stop() === p.person.id + ':' + $index ? 0 : -1" (focus)="stop.set(p.person.id + ':' + $index)" (click)="desk.pick.set({ kind: 'cell', person: p.person.id, day: $index })">{{ c.shift === 1 ? 'Д' : c.shift === 2 ? 'Н' : '' }}</button>
                  </td>
                }
                @if (!desk.planning()) {
                  <td class="sum" [class.off]="p.hoursOff">{{ p.about.hours }}<small> із {{ p.about.norm }}</small></td>
                  <td class="sum rest">{{ p.about.nights }}</td><td class="sum rest">{{ p.about.weekends }}</td>
                  @if (!desk.viewer()) { <td class="sum rest private">@if (p.about.wishes) { {{ p.about.granted }}<small> із {{ p.about.wishes }}</small> }</td> }
                }
              </tr>
            }
            @for (s of g.cover; track s.name) {
              <tr class="cover">
                <th scope="row" class="who">{{ s.name }}</th>
                @for (d of past(); track $index) { <td class="past"></td> }
                @for (c of s.cells; track $index) {
                  <td><button type="button" [class]="c.class" [attr.aria-label]="c.title" [title]="c.title" (click)="desk.pick.set({ kind: 'cover', group: g.id, day: $index, shift: s.shift })">{{ c.have }}</button></td>
                }
              </tr>
            }
          </tbody>
        }
      </table>
    </div>`,
  styleUrl: './grid.css',
})
export class Grid {
  protected readonly desk = inject(Desk);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly days = computed(() => {
    const doc = this.desk.now()!.doc;
    return Object.values(doc.roster)[0]!.map((_, i) => {
      const d = dayOf(doc.first, i);
      return { number: i + 1, week: weekday(d), weekend: isWeekend(d) };
    });
  });
  /** The last days of the previous month: rest after them is counted too. */
  protected readonly past = computed(() => {
    const doc = this.desk.now()!.doc;
    return doc.before ? [-3, -2, -1].map((day) => ({ day, number: dayOf(doc.first, day).getDate(), week: weekday(dayOf(doc.first, day)) })) : [];
  });
  /** Tab stops at one cell only, arrows go over the others. */
  protected readonly stop = linkedSignal({ source: () => this.desk.now()!.id, computation: () => this.desk.now()!.doc.people[0]!.id + ':0' });
  protected readonly chosen = computed(() => {
    const p = this.desk.pick();
    return p && p.kind !== 'cover' ? p.person : '';
  });

  protected readonly groups = computed(() => {
    const { doc, review } = this.desk.now()!;
    const roster = this.desk.roster();
    const planning = this.desk.planning();
    const pick = this.desk.pick();
    const about = new Map(review.people.map((p) => [p.id, p]));
    const broken = new Map(review.broken.map((b) => [`${b.person}:${b.day}`, b.text]));
    const pins = new Set(doc.pins.map(([p, d]) => `${p}:${d}`));
    const wishes = new Map(doc.wishes.map((w) => [`${w.person}:${w.day}`, w.want]));
    return Object.keys(doc.need).map((id) => {
      const people = doc.people.filter((p) => p.group === id).map((person) => {
        const me = about.get(person.id)!;
        const cells = roster[person.id]!.map((shift, d): Cell => {
          const key = `${person.id}:${d}`;
          const away = doc.absences.find((a) => a.person === person.id && a.from <= d && d <= a.to);
          const error = planning ? undefined : broken.get(key);
          const wish = wishes.get(key);
          const changed = !planning && me.changed.includes(d);
          const names = ['cell', `s${shift}`];
          if (this.days()[d]!.weekend) names.push('weekend');
          if (away) names.push(away.kind);
          if (error) names.push('broken');
          if (pins.has(key)) names.push('pin');
          if (changed) names.push('changed');
          if (wish !== undefined) names.push(wish === shift ? 'granted' : 'wish');
          if (pick?.kind === 'cell' && pick.person === person.id && pick.day === d) names.push('picked');
          const title = [
            `${person.name}, ${dayName(doc.first, d)}: ${away ? (away.kind === 'ill' ? 'хворіє' : 'відпустка') : shiftName[shift]}`,
            wish !== undefined && `прохання: ${shiftName[wish]}`, pins.has(key) && 'закріплено', changed && 'змінено після публікації', error,
          ].filter(Boolean).join('; ');
          return { shift, class: names.join(' '), title };
        });
        const before = this.past().map(({ day }) => {
          const shift = doc.before![person.id]?.at(day) ?? 0;
          return { shift, title: `${person.name}, ${dayName(doc.first, day)}: ${shiftName[shift]}` };
        });
        return { person, about: me, before, cells, hoursOff: Math.abs(me.hours - me.norm) > 12 };
      });
      const cover = ([1, 2] as const).map((shift) => ({
        shift,
        name: shift === 1 ? 'Удень' : 'Уночі',
        cells: doc.need[id]!.map((need, d) => {
          const there = people.filter((p) => p.cells[d]!.shift === shift);
          const have = there.length;
          const senior = there.filter((p) => p.person.senior).length >= (doc.seniors[id] ?? 0);
          const state = have < need[shift - 1]! ? 'less' : !senior ? 'alone' : have > need[shift - 1]! ? 'more' : 'enough';
          const picked = pick?.kind === 'cover' && pick.group === id && pick.day === d && pick.shift === shift;
          return { have, class: `count ${state}${picked ? ' picked' : ''}`, title: `${dayName(doc.first, d)}, ${shiftName[shift]}: ${have} із ${need[shift - 1]}${senior ? '' : ', немає старшої'}` };
        }),
      }));
      return { id, name: groupName[id] ?? id, people, cover };
    });
  });

  constructor() {
    // The panel covers a part of the table on small screens: keep the chosen cell in sight.
    effect(() => {
      const pick = this.desk.pick();
      if (pick?.kind !== 'cell') return;
      setTimeout(() => this.host.nativeElement.querySelector(`[data-cell="${pick.person}:${pick.day}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }), 50);
    });
  }

  /** Arrows go over the cells, letters set shifts. */
  protected keys(e: KeyboardEvent): void {
    const cell = (e.target as HTMLElement).dataset['cell'];
    if (!cell || e.ctrlKey || e.metaKey || e.altKey) return;
    const [person, d] = cell.split(':') as [string, string];
    const day = Number(d);
    const people = this.groups().flatMap((g) => g.people.map((p) => p.person.id));
    const row = people.indexOf(person);
    const steps: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const step = steps[e.key];
    // By the place on the keyboard: works with the Russian and the English letters.
    const shift = ({ KeyL: 1, KeyD: 1, KeyY: 2, KeyN: 2, Delete: 0, Backspace: 0 } as Record<string, Shift>)[e.code];
    if (step) {
      const next = `${people[row + step[0]]}:${day + step[1]}`;
      this.host.nativeElement.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
    } else if (shift !== undefined) void this.desk.change({ kind: 'shift', person, day, shift });
    else return;
    e.preventDefault();
  }
}
