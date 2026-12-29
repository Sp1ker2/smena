import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A small drawn face, always the same for the same person. */
@Component({
  selector: 'app-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" [attr.fill]="look().wall" />
      <path d="M6 40q2-12 14-12t14 12z" [attr.fill]="doctor() ? '#ffffff' : '#7fd0d8'" />
      @if (look().long) { <path d="M9 33V17a11 11 0 0 1 22 0v16z" [attr.fill]="look().hair" /> }
      <circle cx="20" cy="19" r="9" [attr.fill]="look().skin" />
      <path d="M11 18a9 9.5 0 0 1 18 0q-5-1-8-5-4 5-10 5z" [attr.fill]="look().hair" />
      <circle cx="17" cy="20" r="1.2" fill="#241c3a" /><circle cx="23" cy="20" r="1.2" fill="#241c3a" />
      <path [attr.d]="look().smile" stroke="#241c3a" stroke-width="1.2" fill="none" stroke-linecap="round" />
      @if (look().glasses) { <path d="M14 20a3 3 0 1 0 6 0 3 3 0 1 0-6 0m6 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0" stroke="#241c3a" fill="none" /> }
      @if (!doctor()) { <path d="M12 12q8-7 16 0l-1 4q-7-4-14 0z" fill="#fff" /><path d="M20 9.5v4m-2-2h4" stroke="#e8455a" stroke-width="1.5" /> }
    </svg>`,
  styles: `:host { display: block; width: 30px; height: 30px; flex: none; } svg { display: block; }`,
})
export class Face {
  readonly id = input.required<string>();
  readonly name = input.required<string>();
  readonly doctor = input(false);
  protected readonly look = computed(() => {
    let h = 7;
    for (const c of this.name()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const take = <T>(list: T[], shift: number) => list[(h >>> shift) % list.length]!;
    return {
      wall: take(['#ffd9a8', '#cfe3ff', '#ffd0d6', '#d9f0c8', '#e4d6ff'], 1),
      skin: take(['#ffd9bd', '#f2bd94', '#c98a5e', '#ffe3cf'], 4),
      hair: take(['#3a2a24', '#8a4b22', '#d99a3d', '#1d1b26', '#a8a3ad', '#b5432b'], 7),
      // Departments saved before still have Russian names.
      long: !/^(Тарас|Ігор|Павло|Роман|Максим|Артем|Тимур|Игорь|Павел|Артём)/.test(this.name()),
      glasses: h % 4 === 0,
      smile: take(['M16.5 23.5q3.5 3 7 0', 'M17 24q3 1.5 6 0', 'M17 24h6'], 10),
    };
  });
}
