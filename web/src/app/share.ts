import { ChangeDetectionStrategy, Component, ElementRef, inject, InjectionToken, signal, viewChild } from '@angular/core';
import { Desk } from './desk';

/** True in the version without a server: there a link works only where the roster was made. */
export const ONLY_HERE = new InjectionToken<boolean>('only here', { factory: () => false });

/** The link for the staff: they look, the head nurse changes. */
@Component({
  selector: 'app-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="plain" [disabled]="desk.planning()" (click)="show()">Показать сотрудникам</button>
    <dialog #box aria-labelledby="share" (click)="$event.target === box && box.close()">
      <div>
        <h2 id="share">Ссылка для сотрудников</h2>
        <p>По ней виден последний опубликованный график, и каждый может забрать свои смены в календарь. Изменить ничего нельзя, причин отсутствия и чужих просьб там нет.</p>
        @if (here) { <p><b>Здесь нет сервера, поэтому ссылка откроется только в этом браузере.</b> Чтобы её могли открыть коллеги, нужна полная версия.</p> }
        <input #field readonly aria-label="Ссылка" [value]="link()" (focus)="field.select()">
        <div class="row">
          <button type="button" class="main" [disabled]="!link()" (click)="copy(field)">{{ copied() ? 'Скопировано' : 'Скопировать' }}</button>
          <button type="button" class="plain" (click)="box.close()">Закрыть</button>
        </div>
        @if (problem()) { <p class="problem" role="alert">{{ problem() }}</p> }
        <p class="soft">Ссылка попала не к тем? <button type="button" class="link" [disabled]="!link()" (click)="load(true)">Сменить её</button>@if (changed()) { <span role="status"> Готово, старая больше не открывается.</span> }</p>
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
