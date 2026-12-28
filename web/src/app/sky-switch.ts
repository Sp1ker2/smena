import { ChangeDetectionStrategy, Component } from '@angular/core';
import { dark, toggleTheme } from './theme';

/** Day turns into night: the sun rolls away and becomes the moon. */
@Component({
  selector: 'app-sky-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" role="switch" aria-label="Тёмная тема" title="Тёмная тема" [attr.aria-checked]="dark()" (click)="toggle()">
    <svg viewBox="0 0 64 32" aria-hidden="true">
      <g class="stars"><circle cx="12" cy="9" r="1.3" /><circle cx="22" cy="19" r="1" /><circle cx="30" cy="8" r="1.5" /><circle cx="13" cy="23" r="1" /></g>
      <path class="cloud" d="M38 25h16a5 5 0 0 0 0-10 7 7 0 0 0-13-1 5.5 5.5 0 0 0-3 11z" />
      <g class="ball"><circle cx="16" cy="16" r="11" /><circle class="hole" cx="12" cy="12" r="2.5" /><circle class="hole" cx="20" cy="18" r="3" /><circle class="hole" cx="13" cy="21" r="1.5" /></g>
    </svg></button>`,
  styles: `
    button { display: block; border-radius: 99px; padding: 6px 0; }
    svg { display: block; width: 64px; height: 32px; border-radius: 99px; background: #7cc0f5; overflow: hidden; transition: background-color .5s; }
    .ball { fill: #ffd23f; transition: transform .6s cubic-bezier(.5, 1.6, .4, 1), fill .5s; }
    .hole { opacity: 0; fill: #b9bdd8; transition: opacity .4s; }
    .stars { fill: #fff; opacity: 0; transform: translateY(-14px); transition: .5s; }
    .cloud { fill: #fff; transition: transform .5s; }
    [aria-checked='true'] svg { background: #2b2763; }
    [aria-checked='true'] .ball { transform: translateX(32px); fill: #e6e8f7; }
    [aria-checked='true'] .hole { opacity: 1; }
    [aria-checked='true'] .stars { opacity: 1; transform: none; }
    [aria-checked='true'] .cloud { transform: translateY(26px); }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`,
})
export class SkySwitch {
  protected readonly dark = dark;
  protected readonly toggle = toggleTheme;
}
