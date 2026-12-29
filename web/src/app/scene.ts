import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The street of the hospital: a day shift by day, a night shift in the dark theme. */
@Component({
  selector: 'app-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 1200 220" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <g class="stars">@for (s of stars; track $index) { <circle [attr.cx]="s[0]" [attr.cy]="s[1]" [attr.r]="s[2]" [style.animation-delay.s]="s[0] % 7" /> }</g>
      <g class="sun"><circle cx="700" cy="58" r="26" /><g class="rays">@for (a of rays; track a) { <path d="M700 18v-12" [attr.transform]="'rotate(' + a + ' 700 58)'" /> }</g></g>
      <path class="moon" d="M712 34a27 27 0 1 0 14 42 22 22 0 0 1-14-42z" />
      <g class="cloud one"><path d="M560 60h70a16 16 0 0 0 0-32 26 26 0 0 0-49-6 20 20 0 0 0-21 38z" /></g>
      <g class="cloud two"><path d="M860 46h52a12 12 0 0 0 0-24 20 20 0 0 0-37-4 15 15 0 0 0-15 28z" /></g>
      <path class="far" d="M500 190v-50h50v-26h44v40h36v-58h52v44h40v-30h46v50h30v-70h54v60h60v-34h40v40h60v-52h48v36h80v50z" />
      <g class="trees"><g class="tree"><path d="M745 190v-26" /><circle cx="745" cy="150" r="20" /></g><g class="tree late"><path d="M1120 190v-26" /><circle cx="1120" cy="148" r="23" /></g></g>
      <g class="hospital">
        <path class="wing" d="M800 190v-72h280v72z" /><path class="wall" d="M880 190v-118h120v118z" /><path class="roof" d="M872 72h136v-9h-136z" />
        <g class="sign"><rect x="924" y="22" width="32" height="32" rx="7" /><path d="M940 29v18m-9-9h18" /></g><path class="pole" d="M940 54v9" />
        @for (w of windows; track $index) { <rect class="window" [attr.x]="w[0]" [attr.y]="w[1]" width="17" height="17" rx="2" [style.animation-delay.s]="-(($index * 37) % 23)" /> }
        <path class="door" d="M922 190v-32h36v32z" /><path class="split" d="M940 190v-32" />
      </g>
      <path class="ground" d="M-3000 190h4300v40h-4300z" /><path class="line" d="M-3000 206h4300" />
      <g class="car"><path class="body" d="M0 200v-26q0-6 6-6h38v32zm44 0v-24h10q5 0 8 5l5 8q2 2 2 5v6z" /><path class="glass" d="M48 179h6l6 9h-12z" /><path class="stripe" d="M0 190h69" /><path class="cross" d="M22 172v12m-6-6h12" /><rect class="lamp" x="30" y="163" width="10" height="5" rx="2" /><g class="wheel"><circle cx="15" cy="201" r="7" /><path d="M15 195v12m-6-6h12" /></g><g class="wheel second"><circle cx="54" cy="201" r="7" /><path d="M54 195v12m-6-6h12" /></g></g>
    </svg>
    <div><ng-content /></div>`,
  styles: `
    :host { display: block; position: relative; overflow: hidden; border-radius: 20px; min-height: 240px; color: var(--ink); background: linear-gradient(light-dark(#a9d8fb, #171243), light-dark(#fdf1d5, #453a8c)); }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    div { position: relative; padding: clamp(18px, 2.4vw, 30px) clamp(18px, 3vw, 34px) 62px; max-width: min(540px, 52%); text-wrap: pretty; }
    :host ::ng-deep h1 { margin-bottom: 8px; }
    .sun { fill: #ffc21a; } .rays { stroke: #ffc21a; stroke-width: 5; stroke-linecap: round; transform-origin: 700px 58px; animation: spin 40s linear infinite; }
    .cloud { fill: light-dark(#fff, #352d78); } .one { animation: drift 38s ease-in-out infinite alternate; } .two { animation: drift 52s ease-in-out infinite alternate-reverse; }
    .far { fill: light-dark(#c4dcec, #2c2569); }
    .wing { fill: light-dark(#eef3fb, #4d449b); } .wall { fill: light-dark(#fff, #5a50ac); } .roof { fill: light-dark(#3f3a9e, #857cf0); }
    .sign rect { fill: #e8455a; } .sign path { stroke: #fff; stroke-width: 5; stroke-linecap: round; } .sign { transform-origin: 940px 38px; animation: beat 1.6s ease-in-out infinite; } .pole { stroke: light-dark(#3f3a9e, #857cf0); stroke-width: 4; }
    .window { fill: light-dark(#9fd0f2, #ffd766); animation: blink 23s steps(1) infinite; } .door { fill: light-dark(#7ab8e6, #ffe9ac); } .split { stroke: light-dark(#fff, #5a50ac); stroke-width: 2; }
    .tree path { stroke: light-dark(#8a5b3c, #241c4d); stroke-width: 6; } .tree circle { fill: light-dark(#7cc07a, #2f6b5c); } .tree { transform-origin: 50% 190px; animation: sway 5s ease-in-out infinite alternate; } .late { animation-delay: -2s; }
    .ground { fill: light-dark(#5e6b8c, #120e33); } .line { stroke: light-dark(#fff, #ffd766); stroke-width: 2; stroke-dasharray: 22 18; opacity: .6; }
    .car { animation: drive 26s linear infinite; } .body { fill: #fff; } .glass { fill: #7ab8e6; } .stripe, .cross { stroke: #e8455a; stroke-width: 4; } .cross { stroke-width: 3.5; }
    .lamp { fill: #2f7bff; animation: siren .5s steps(1) infinite; } .wheel { stroke: #cfd3e6; stroke-width: 2; fill: #241c3a; transform-origin: 15px 201px; animation: spin 1s linear infinite; } .second { transform-origin: 54px 201px; }
    .stars { fill: #fff; } .stars circle { animation: twinkle 3.5s ease-in-out infinite; }
    .sun, .moon, .stars { transition: opacity .6s, transform .9s cubic-bezier(.4, 1.3, .5, 1); } .moon { fill: #f1edff; }
    :host-context([data-theme='light']) .moon, :host-context([data-theme='light']) .stars { opacity: 0; transform: translateY(90px); }
    :host-context([data-theme='dark']) .sun { opacity: 0; transform: translateY(90px); }
    @media (prefers-color-scheme: light) { :host-context(:root:not([data-theme])) :is(.moon, .stars) { opacity: 0; } }
    @media (prefers-color-scheme: dark) { :host-context(:root:not([data-theme])) .sun { opacity: 0; } }
    @keyframes spin { to { rotate: 360deg; } }
    @keyframes drift { to { transform: translateX(110px); } }
    @keyframes beat { 0%, 50%, 100% { scale: 1; } 12% { scale: 1.140; } 25% { scale: 1; } 36% { scale: 1.080; } }
    @keyframes sway { from { rotate: -1.5deg; } to { rotate: 2deg; } }
    @keyframes blink { 0% { opacity: 1; } 82% { opacity: .35; } }
    @keyframes drive { 0% { transform: translateX(-1100px); } 80%, 100% { transform: translateX(1290px); } }
    @keyframes siren { 50% { fill: #e8455a; } }
    @keyframes twinkle { 50% { opacity: .25; } }
    @media (max-width: 43.74em) { div { max-width: none; padding-bottom: 168px; } svg { width: 873px; height: 160px; top: auto; left: auto; } }
    @media print { :host { min-height: 0; background: none; border-radius: 0; } svg { display: none; } div { max-width: none; padding: 0 0 3mm; font-size: 9pt; } :host ::ng-deep h1 { font-size: 15pt; margin-bottom: 1mm; } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } .car { transform: translateX(640px); } }`,
})
export class Scene {
  protected readonly rays = Array.from({ length: 10 }, (_, i) => i * 36);
  protected readonly stars = Array.from({ length: 56 }, (_, i) => [((i * 353) % 2100) - 900, (i * 97) % 120, 1 + (i % 3) * 0.5] as const);
  protected readonly windows = [
    ...[812, 838, 1014, 1040].flatMap((x) => [128, 156].map((y) => [x, y] as const)),
    ...[892, 919, 946, 971].flatMap((x) => [84, 112].map((y) => [x, y] as const)),
  ];
}
