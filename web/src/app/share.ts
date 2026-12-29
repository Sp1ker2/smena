import { ChangeDetectionStrategy, Component, ElementRef, inject, InjectionToken, signal, viewChild } from '@angular/core';
import { Desk } from './desk';

/** True in the version without a server: there a link works only where the roster was made. */
export const ONLY_HERE = new InjectionToken<boolean>('only here', { factory: () => false });

/** The link for the staff: they look, the head nurse changes. */
@Component({
  selector: 'app-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="plain" [disabled]="desk.planning()" (click)="show()">Показати працівникам</button>
    <dialog #box aria-labelledby="share" (click)="$event.target === box && box.close()">
      <div>
        <h2 id="share">Посилання для працівників</h2>
        <p>За ним видно останній опублікований графік, і кожен може забрати свої зміни в календар. Змінити нічого не можна, причин відсутності й чужих прохань там немає.</p>
        @if (here) { <p><b>Тут немає сервера, тому посилання відкриється лише в цьому браузері.</b> Щоб його могли відкрити колеги, потрібна повна версія.</p> }
        <input #field readonly aria-label="Посилання" [value]="link()" (focus)="field.select()">
        <div class="row">
          <button type="button" class="main" [disabled]="!link()" (click)="copy(field)">{{ copied() ? 'Скопійовано' : 'Скопіювати' }}</button>
          <button type="button" class="plain" (click)="box.close()">Закрити</button>
        </div>
        @if (problem()) { <p class="problem" role="alert">{{ problem() }}</p> }
        <p class="soft">Посилання потрапило не до тих? <button type="button" class="link" [disabled]="!link()" (click)="load(true)">Змінити його</button>@if (changed()) { <span role="status"> Готово, старе більше не відкривається.</span> }</p>
      </div>
    </dialog>`,
  styles: `
    :host { display: contents; }
    dialog { border: 0; border-radius: 16px; padding: 0; width: min(460px, calc(100vw - 24px)); background: var(--card); color: var(--ink); }
    dialog > div { display: grid; gap: 14px; padding: 22px; }
    dialog::backdrop { background: #0007; }
    dialog[open] { animation: rise .28s cubic-bezier(.2, .9, .3, 1); }
    @keyframes rise { from { transform: translateY(40px); opacity: 0; } }
    input { font: inherit; font-size: 16px; color: inherit; background: var(--empty); border: 1.5px solid var(--line); border-radius: 9px; padding: 10px 12px; width: 100%; min-width: 0; text-overflow: ellipsis; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; } .row .main { flex: 1; } .soft { font-size: 14px; }
    @media (pointer: coarse) { .link { min-height: 42px; } }
    @media (prefers-reduced-motion: reduce) { dialog[open] { animation: none; } }`,
})
export class Share {
  protected readonly desk = inject(Desk);
  protected readonly here = inject(ONLY_HERE);
  protected readonly link = signal('');
  protected readonly copied = signal(false);
  protected readonly changed = signal(false);
  protected readonly problem = signal('');
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');

  protected show(): void {
    this.changed.set(false);
    this.link.set('');
    this.box().nativeElement.showModal();
    void this.load(false);
  }

  protected async load(fresh: boolean): Promise<void> {
    this.problem.set('');
    this.copied.set(false);
    try {
      this.link.set(await this.desk.share(fresh));
      this.changed.set(fresh);
    } catch (e) {
      this.problem.set((e as Error).message);
    }
  }

  protected async copy(field: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
    } catch {
      field.focus(); // not allowed: the link is selected, the keys do the rest
      field.select();
    }
  }
}
