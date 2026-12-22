/* =========================================================
   Jarvis 2.0 · HUD look (v45): the futuristic "AI interface" layer. LOOK ONLY.
   - Dark theme: a live background (drifting particles linked by faint lines + a faint grid),
     the Home mic becomes a reactor core with rotating HUD rings, holographic app icons,
     and (v47) every inner page as a HUD: navy glass panels with cyan hairlines and corner brackets,
     glowing page titles and section labels, glowing buttons/tabs, and the floating mic as a small reactor.
   - Both themes: the app icons fly in one after another, an app opens with a circular reveal
     from the icon you tapped (plus a light ring flash), going back to Home zooms it back in,
     a small "online + clock" status line sits above the greeting, and a short startup sequence
     plays once per launch.
   - It never touches voice, mic, speech or conversation-mode code. It only READS the existing
     body.is-listening / body.is-speaking classes (CSS) to speed up and brighten the rings.
   - The startup overlay never takes taps (pointer-events:none) and is skipped when Jarvis is opened
     by a link with a #... part (Action Button / Shortcut sync), in automated tests, or with Reduce Motion.
   - Reduce Motion: no animations at all, a still background.
   index.html calls Jarvis.hud.onGo(name, dir, changed) at the end of the screen switch.
   Loads FIRST among the features so it still sees the #... part of the link (calendar/health remove it).
   ========================================================= */
(function(){
try {
const J = window.Jarvis; if (!J) return;
const launchHash = location.hash || '';
const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : {matches:false};
const still = ()=>RM.matches;
const dark = ()=>document.documentElement.dataset.theme !== 'light';
const HUD = '#5ee7ff';

J.css(`
/* ---------- background (dark only) ---------- */
#hudBg,#hudGrid{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:none}
html[data-theme="dark"]{background:radial-gradient(120% 70% at 50% -12%,rgba(38,92,170,.30),transparent 62%),radial-gradient(90% 55% at 50% 112%,rgba(16,120,170,.20),transparent 62%),#02050b}
html[data-theme="dark"] body{background:transparent}
html[data-theme="dark"] #hudBg,html[data-theme="dark"] #hudGrid{display:block}
#hudGrid{background-image:linear-gradient(rgba(94,231,255,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(94,231,255,.055) 1px,transparent 1px);background-size:34px 34px;
  -webkit-mask-image:radial-gradient(ellipse 80% 60% at 50% 28%,#000 10%,transparent 72%);mask-image:radial-gradient(ellipse 80% 60% at 50% 28%,#000 10%,transparent 72%)}

/* ---------- status line above the greeting ---------- */
.hud-status{display:flex;align-items:center;gap:7px;margin-bottom:5px;font-size:10.5px;font-weight:var(--fw-semi);letter-spacing:.18em;text-transform:uppercase;color:var(--accent-ink);font-variant-numeric:tabular-nums}
.hud-status i{width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 8px #34d399;animation:hudBlink 2.4s ease-in-out infinite}
.hud-status b{font-weight:var(--fw-semi);opacity:.55}
html[data-theme="dark"] .hud-status{color:#8beeff;text-shadow:0 0 10px rgba(94,231,255,.45)}
@keyframes hudBlink{0%,100%{opacity:1}50%{opacity:.25}}

/* ---------- reactor core (Home mic) ---------- */
.hud-rings{position:absolute;left:-28%;top:-28%;width:156%;height:156%;pointer-events:none;overflow:visible;z-index:0;--k:1;color:var(--accent)}
html[data-theme="dark"] .hud-rings{color:${HUD};filter:drop-shadow(0 0 4px rgba(94,231,255,.55))}
.hud-rings circle,.hud-rings path{fill:none;stroke:currentColor;transform-box:view-box;transform-origin:100px 100px}
.hud-rings .t{stroke-width:2.2;stroke-dasharray:1 5.2;opacity:.55;animation:hudSpin calc(60s*var(--k)) linear infinite}
.hud-rings .a{stroke-width:1.6;stroke-dasharray:46 12 6 12 18 12;opacity:.8;animation:hudSpin calc(26s*var(--k)) linear infinite reverse}
.hud-rings .b{stroke-width:.8;opacity:.35}
.hud-rings .c{stroke-width:3;stroke-dasharray:36 77;stroke-linecap:round;opacity:.9;animation:hudSpin calc(9s*var(--k)) linear infinite}
.hud-rings .d{stroke-width:1;stroke-dasharray:2 3;opacity:.4;animation:hudSpin calc(40s*var(--k)) linear infinite reverse}
.hud-rings .n{stroke-width:1.4;opacity:.9}
.hud-rings .n path{animation:hudSpin calc(14s*var(--k)) linear infinite}
body.is-listening .hud-rings{--k:.22}
body.is-listening .hud-rings .c,body.is-listening .hud-rings .a{opacity:1;stroke-width:2.4}
body.is-speaking .hud-rings{--k:.4;animation:hudBeat 1.1s ease-in-out infinite}
@keyframes hudSpin{to{transform:rotate(360deg)}}
@keyframes hudBeat{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
.hm-orb .hm-core,.hm-orb .hm-ic,.hm-orb .hm-wave{z-index:1}
html[data-theme="dark"] .hm-core{background:radial-gradient(circle at 50% 46%,#10253d 0%,#08162a 52%,#0a2c44 80%,#1b6f92 100%);
  box-shadow:0 0 0 1.5px rgba(94,231,255,.6),0 0 26px 2px rgba(94,231,255,.38),0 0 80px -8px color-mix(in srgb,var(--accent) 65%,transparent),inset 0 0 26px rgba(94,231,255,.38)}
html[data-theme="dark"] .hm-core::before{background:conic-gradient(from 0deg,transparent 0 72%,rgba(94,231,255,.05) 80%,rgba(94,231,255,.42) 100%);animation:hmSpin 3.6s linear infinite;inset:0;border-radius:50%}
html[data-theme="dark"] .hm-core::after{background:radial-gradient(closest-side,rgba(94,231,255,.20),transparent);left:30%;right:30%;top:30%;height:40%}
html[data-theme="dark"] .hm-ic{color:#c9f6ff;filter:drop-shadow(0 0 7px ${HUD})}
html[data-theme="dark"] .hm-wave i{background:${HUD};box-shadow:0 0 8px ${HUD}}
html[data-theme="dark"] .hm-glow{background:radial-gradient(closest-side,rgba(94,231,255,.30),color-mix(in srgb,var(--accent) 16%,transparent) 62%,transparent)}
html[data-theme="dark"] .hm-ring{border-color:rgba(94,231,255,.45)}
html[data-theme="dark"] .hm-hint{color:#a9dcea;letter-spacing:.02em}
#v-home .hm-stage{padding-top:calc(var(--sp-6) + 10px);padding-bottom:var(--sp-4)}
#v-home .hm-hint{margin-top:22px}
html[data-theme="dark"] .hm-brief{outline:1px solid rgba(94,231,255,.13);outline-offset:-1px;background:linear-gradient(180deg,rgba(14,30,50,.7),rgba(8,16,28,.6))}
html[data-theme="dark"] .orb.fab{box-shadow:0 0 0 1px rgba(94,231,255,.55),0 0 24px rgba(94,231,255,.35),0 10px 28px -8px rgba(0,0,0,.6)}

/* ---------- holographic app icons ---------- */
html[data-theme="dark"] .lx-grid{position:relative;overflow:hidden;background:linear-gradient(180deg,rgba(12,28,46,.62),rgba(5,13,24,.42));border:1px solid rgba(94,231,255,.18);box-shadow:inset 0 0 42px rgba(94,231,255,.05),0 20px 50px -30px rgba(94,231,255,.35)}
html[data-theme="dark"] .lx-grid::before{content:"";position:absolute;inset:7px;pointer-events:none;opacity:.8;background:
  linear-gradient(${HUD},${HUD}) left top/16px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) left top/1.5px 16px no-repeat,
  linear-gradient(${HUD},${HUD}) right top/16px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) right top/1.5px 16px no-repeat,
  linear-gradient(${HUD},${HUD}) left bottom/16px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) left bottom/1.5px 16px no-repeat,
  linear-gradient(${HUD},${HUD}) right bottom/16px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) right bottom/1.5px 16px no-repeat}
html[data-theme="dark"] .lx-grid::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:60%;pointer-events:none;background:linear-gradient(100deg,transparent,rgba(94,231,255,.10) 45%,rgba(255,255,255,.08) 50%,rgba(94,231,255,.10) 55%,transparent);animation:hudSweep 7s ease-in-out infinite}
@keyframes hudSweep{0%,62%{transform:translateX(0)}100%{transform:translateX(370%)}}
html[data-theme="dark"] .lx-ic{background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--c) 34%,#0b1828),#060d19 78%);color:color-mix(in srgb,var(--c) 50%,#fff);
  border:1px solid color-mix(in srgb,var(--c) 62%,transparent);box-shadow:0 0 20px -5px color-mix(in srgb,var(--c) 80%,transparent),inset 0 0 16px color-mix(in srgb,var(--c) 30%,transparent),inset 0 1px 0 rgba(255,255,255,.12)}
html[data-theme="dark"] .lx-ic svg{filter:drop-shadow(0 0 5px color-mix(in srgb,var(--c) 85%,transparent))}
html[data-theme="dark"] .lx-app:active .lx-ic{box-shadow:0 0 30px 0 color-mix(in srgb,var(--c) 90%,transparent),inset 0 0 22px color-mix(in srgb,var(--c) 50%,transparent)}
html[data-theme="dark"] .lx-t{text-transform:uppercase;letter-spacing:.09em;font-size:10px;color:#d4f3ff}
html[data-theme="dark"] .lx-s{color:rgba(120,230,255,.8);font-variant-numeric:tabular-nums}
.lx-grid.hx-in .lx-app{animation:lxIn .6s var(--ease) both;animation-delay:calc(var(--i,0)*42ms + 60ms)}
html[data-theme="dark"] .lx-grid.hx-in .lx-ic{animation:lxPower .9s ease-out both;animation-delay:calc(var(--i,0)*42ms + 160ms)}
@keyframes lxIn{0%{opacity:0;transform:translateY(16px) scale(.8);filter:blur(6px)}100%{opacity:1;transform:none;filter:none}}
@keyframes lxPower{0%{filter:brightness(.4)}30%{filter:brightness(2.2)}45%{filter:brightness(.8)}60%{filter:brightness(1.5)}100%{filter:none}}

/* ---------- screen transitions ---------- */
.view.active.hx-open{animation:hxOpen .62s cubic-bezier(.22,.9,.24,1) both!important}
@keyframes hxOpen{0%{clip-path:circle(0px at var(--ox,50%) var(--oy,30%))}100%{clip-path:circle(160vmax at var(--ox,50%) var(--oy,30%))}}
.view.active.hx-open>*{animation:hxRise .55s var(--ease) both}
.view.active.hx-open>:nth-child(1){animation-delay:.10s}.view.active.hx-open>:nth-child(2){animation-delay:.15s}
.view.active.hx-open>:nth-child(3){animation-delay:.20s}.view.active.hx-open>:nth-child(4){animation-delay:.25s}
.view.active.hx-open>:nth-child(5){animation-delay:.30s}.view.active.hx-open>:nth-child(6){animation-delay:.35s}
.view.active.hx-open>:nth-child(n+7){animation-delay:.40s}
@keyframes hxRise{0%{opacity:0;transform:translateY(18px)}100%{opacity:1;transform:none}}
#v-home.active.hx-home{animation:hxHome .5s var(--ease) both!important}
@keyframes hxHome{0%{opacity:0;transform:scale(1.07);filter:blur(6px)}100%{opacity:1;transform:none;filter:none}}
.hx-flash{position:fixed;z-index:70;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;pointer-events:none;
  border:2px solid var(--accent);box-shadow:0 0 18px var(--accent),inset 0 0 12px var(--accent);animation:hxFlash .65s ease-out forwards}
html[data-theme="dark"] .hx-flash{border-color:${HUD};box-shadow:0 0 22px ${HUD},inset 0 0 14px ${HUD}}
@keyframes hxFlash{0%{transform:translate(var(--x),var(--y)) scale(.3);opacity:1}100%{transform:translate(var(--x),var(--y)) scale(16);opacity:0}}
.hx-beam{position:fixed;z-index:70;left:0;right:0;top:0;height:2px;pointer-events:none;background:linear-gradient(90deg,transparent,${HUD} 30%,#fff 50%,${HUD} 70%,transparent);box-shadow:0 0 18px 2px ${HUD};animation:hxBeam .6s cubic-bezier(.4,0,.6,1) forwards}
@keyframes hxBeam{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(100vh);opacity:0}}

/* ---------- startup sequence ---------- */
#hudBoot{position:fixed;inset:0;z-index:200;pointer-events:none;display:grid;place-items:center;background:var(--bg);transition:opacity .45s ease,transform .6s var(--ease)}
html[data-theme="dark"] #hudBoot{background:radial-gradient(circle at 50% 45%,#071a2c,#02050b 70%)}
#hudBoot.out{opacity:0;transform:scale(1.08)}
#hudBoot .bt{display:grid;justify-items:center;gap:14px;color:var(--accent);text-align:center}
html[data-theme="dark"] #hudBoot .bt{color:${HUD}}
#hudBoot svg{width:150px;height:150px;overflow:visible;filter:drop-shadow(0 0 6px currentColor)}
#hudBoot svg circle{fill:none;stroke:currentColor;transform-box:view-box;transform-origin:100px 100px}
#hudBoot .g1{stroke-width:2;stroke-dasharray:565;stroke-dashoffset:565;animation:bootDraw .9s .05s var(--ease) forwards,hudSpin 6s linear infinite}
#hudBoot .g2{stroke-width:1.2;stroke-dasharray:4 6;opacity:0;animation:bootFade .4s .35s forwards,hudSpin 10s linear infinite reverse}
#hudBoot .g3{stroke-width:3;stroke-dasharray:60 65;stroke-linecap:round;opacity:0;animation:bootFade .3s .5s forwards,hudSpin 1.4s linear infinite}
#hudBoot .g4{fill:currentColor!important;stroke:none!important;opacity:0;animation:bootCore .5s .55s ease-out forwards}
#hudBoot .nm{font-size:22px;font-weight:var(--fw-bold);letter-spacing:.9em;margin-right:-.9em;opacity:0;animation:bootName .8s .3s var(--ease) forwards;color:var(--text)}
html[data-theme="dark"] #hudBoot .nm{color:#e9fbff;text-shadow:0 0 14px rgba(94,231,255,.7)}
#hudBoot .sub{font-size:10.5px;letter-spacing:.32em;margin-right:-.32em;text-transform:uppercase;opacity:0;animation:bootFade .4s .75s forwards}
@keyframes bootDraw{to{stroke-dashoffset:0}}
@keyframes bootFade{to{opacity:.85}}
@keyframes bootCore{0%{opacity:0;transform:scale(.2)}60%{opacity:1;transform:scale(1.25)}100%{opacity:.9;transform:scale(1)}}
@keyframes bootName{0%{opacity:0;letter-spacing:1.4em;filter:blur(6px)}100%{opacity:1;letter-spacing:.5em;filter:none}}

/* ---------- inner pages (dark): full HUD (v47) ----------
   Every screen uses the same theme colours (--card, --line...), so changing them here turns every
   panel, row, chip, field and sheet into navy glass with cyan hairlines at once. On top of that:
   corner brackets on the big panels, HUD-style section labels, a glowing line under each page title,
   glowing numbers and buttons, and the floating mic as a small reactor. Look only; the light theme is untouched. */
:root[data-theme="dark"]{--card:rgba(8,22,40,.6);--card-solid:#081524;--card-border:rgba(94,231,255,.17);--line:rgba(94,231,255,.13);--sep:rgba(94,231,255,.1);
  --fill:rgba(94,231,255,.07);--fill2:rgba(94,231,255,.12);--bg2:#040b16;--glass:rgba(3,10,20,.76);--press:rgba(94,231,255,.08);
  --card-shadow:inset 0 1px 0 rgba(170,245,255,.07),inset 0 0 26px rgba(94,231,255,.04),0 16px 36px -24px rgba(94,231,255,.5);
  --hud-br:linear-gradient(${HUD},${HUD}) left 8px top 8px/11px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) left 8px top 8px/1.5px 11px no-repeat,
    linear-gradient(${HUD},${HUD}) right 8px top 8px/11px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) right 8px top 8px/1.5px 11px no-repeat,
    linear-gradient(${HUD},${HUD}) left 8px bottom 8px/11px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) left 8px bottom 8px/1.5px 11px no-repeat,
    linear-gradient(${HUD},${HUD}) right 8px bottom 8px/11px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) right 8px bottom 8px/1.5px 11px no-repeat}
/* corner brackets on the big panels. :where() keeps this weak, so a feature's own coloured card keeps its colours */
:where(html[data-theme="dark"] .view) .card,:where(html[data-theme="dark"] .view) .set-group{background:var(--hud-br),linear-gradient(180deg,rgba(12,30,52,.66),rgba(5,14,28,.58))}
/* page titles: gradient text + a glowing line with a moving glint */
html[data-theme="dark"] .view>h2,html[data-theme="dark"] .fd-top h2,html[data-theme="dark"] .rcpt-head h2,html[data-theme="dark"] .fin-head h2{background:linear-gradient(92deg,#ffffff 10%,#b9f3ff 60%,${HUD});-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:0 0 26px rgba(94,231,255,.22)}
html[data-theme="dark"] .view>h2::after,html[data-theme="dark"] .fd-top h2::after,html[data-theme="dark"] .rcpt-head h2::after,html[data-theme="dark"] .fin-head h2::after{content:"";display:block;width:64px;height:2px;margin:9px 0 2px;border-radius:2px;
  background:linear-gradient(90deg,${HUD},rgba(94,231,255,.15) 70%,transparent),linear-gradient(90deg,transparent,#fff,transparent) -30px 0/30px 2px no-repeat;
  box-shadow:0 0 10px rgba(94,231,255,.7);animation:hudGlint 4.5s ease-in-out infinite}
@keyframes hudGlint{0%,55%{background-position:0 0,-30px 0}100%{background-position:0 0,94px 0}}
/* section headings become HUD labels */
html[data-theme="dark"] .view .section-h h3{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:var(--fw-bold);letter-spacing:.16em;text-transform:uppercase;color:#9befff;text-shadow:0 0 12px rgba(94,231,255,.45)}
html[data-theme="dark"] .view .section-h h3::before{content:"";flex:none;width:3px;height:13px;border-radius:2px;background:${HUD};box-shadow:0 0 8px ${HUD}}
/* glowing numbers */
html[data-theme="dark"] .view .stat .val,html[data-theme="dark"] .view .t-val{text-shadow:0 0 20px rgba(94,231,255,.32);font-variant-numeric:tabular-nums}
/* segmented controls: the chosen tab lights up */
:root[data-theme="dark"] .seg{background:rgba(94,231,255,.05);box-shadow:inset 0 0 0 1px rgba(94,231,255,.12)}
:root[data-theme="dark"] .seg button.active{background:linear-gradient(180deg,rgba(94,231,255,.24),rgba(94,231,255,.08));color:#e4fbff;text-shadow:0 0 10px rgba(94,231,255,.6);box-shadow:inset 0 0 0 1px rgba(94,231,255,.5),0 0 16px -3px rgba(94,231,255,.55)}
/* buttons, fields, empty states, chat bubbles, sheets */
html[data-theme="dark"] .btn:not(.ghost):not(.danger){box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 55%,${HUD}),0 8px 24px -8px color-mix(in srgb,var(--accent) 80%,transparent),inset 0 1px 0 rgba(255,255,255,.18)}
html[data-theme="dark"] .btn.ghost{box-shadow:inset 0 0 0 1px var(--line)}
html[data-theme="dark"] input:not([type=range]):not([type=checkbox]):not([type=radio]):focus,html[data-theme="dark"] textarea:focus,html[data-theme="dark"] select:focus{border-color:rgba(94,231,255,.6)!important;box-shadow:0 0 0 3px rgba(94,231,255,.14),0 0 18px -4px rgba(94,231,255,.5)!important}
html[data-theme="dark"] .empty{border-color:rgba(94,231,255,.2);background:rgba(94,231,255,.025)}
html[data-theme="dark"] .empty .e-ic{background:rgba(94,231,255,.1);color:#8beeff;box-shadow:0 0 18px -4px rgba(94,231,255,.6)}
/* ---------- Jarvis's answers as holograms (v48, dark only) ----------
   A see-through cyan panel with faint scan lines and corner brackets that "prints" in from top to
   bottom behind a bright scan line, with a short flicker. CSS only: the text is all there from the start. */
:root[data-theme="dark"] .msg.ai{position:relative;color:#e4faff;text-shadow:0 0 12px rgba(94,231,255,.22);border:1px solid rgba(94,231,255,.3);
  background:linear-gradient(${HUD},${HUD}) left 4px top 4px/8px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) left 4px top 4px/1.5px 8px no-repeat,
    linear-gradient(${HUD},${HUD}) right 4px bottom 4px/8px 1.5px no-repeat,linear-gradient(${HUD},${HUD}) right 4px bottom 4px/1.5px 8px no-repeat,
    repeating-linear-gradient(180deg,rgba(94,231,255,.05) 0 1px,transparent 1px 3px),linear-gradient(165deg,rgba(16,40,68,.92),rgba(6,17,32,.9));
  box-shadow:0 0 26px -8px rgba(94,231,255,.55),inset 0 0 24px rgba(94,231,255,.08);animation:holoIn .75s ease-out both}
:root[data-theme="dark"] .msg.ai::after{content:"";position:absolute;left:-1px;right:-1px;top:0;height:2px;pointer-events:none;opacity:0;
  background:linear-gradient(90deg,transparent,${HUD} 20%,#fff 50%,${HUD} 80%,transparent);box-shadow:0 0 12px 2px rgba(94,231,255,.8);animation:holoScan .75s ease-out}
:root[data-theme="dark"] .msg.ai .who{display:flex;align-items:center;gap:6px;margin:1px 0 5px;font-size:10px;font-weight:var(--fw-bold);letter-spacing:.22em;text-transform:uppercase;color:#7fe9ff;text-shadow:0 0 8px rgba(94,231,255,.6)}
:root[data-theme="dark"] .msg.ai .who::before{content:"";width:6px;height:6px;border-radius:50%;background:${HUD};box-shadow:0 0 8px ${HUD}}
:root[data-theme="dark"] .msg.ai:last-child .who::before{animation:hudBlink 1.6s ease-in-out infinite}
:root[data-theme="dark"] .msg.ai .say-btn{color:#9befff}
@keyframes holoIn{0%{opacity:.3;clip-path:inset(0 0 100% 0)}65%{opacity:.9;clip-path:inset(0 0 0 0)}72%{opacity:.55}80%{opacity:1}86%{opacity:.8}100%{opacity:1;clip-path:inset(0 0 0 0)}}
@keyframes holoScan{0%{top:0;opacity:1}65%{top:calc(100% - 2px);opacity:1}100%{top:calc(100% - 2px);opacity:0}}
html[data-theme="dark"] .msg.me{box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 60%,${HUD}),0 6px 20px -8px var(--accent)}
/* the chat sheet's title becomes a HUD header with a small core that pulses while Jarvis talks or listens */
html[data-theme="dark"] .sheet-head b{display:flex;align-items:center;gap:10px;font-size:14px;letter-spacing:.32em;text-transform:uppercase;color:#e4faff;text-shadow:0 0 12px rgba(94,231,255,.6)}
html[data-theme="dark"] .sheet-head b::before{content:"";flex:none;width:14px;height:14px;border-radius:50%;background:radial-gradient(circle,#e8fdff 0 22%,${HUD} 40%,rgba(94,231,255,.15) 72%);box-shadow:0 0 0 1.5px rgba(94,231,255,.5),0 0 12px ${HUD}}
html[data-theme="dark"] body.is-speaking .sheet-head b::before{animation:holoCore .5s ease-in-out infinite alternate}
html[data-theme="dark"] body.is-listening .sheet-head b::before{animation:holoCore 1s ease-in-out infinite alternate}
@keyframes holoCore{from{transform:scale(.85);box-shadow:0 0 0 1.5px rgba(94,231,255,.5),0 0 8px ${HUD}}to{transform:scale(1.25);box-shadow:0 0 0 2px rgba(94,231,255,.8),0 0 22px 4px ${HUD}}}
html[data-theme="dark"] .voice-stage .wave i{background:${HUD};box-shadow:0 0 8px ${HUD}}
html[data-theme="dark"] .voice-stage .live{color:#a9dcea}
html[data-theme="dark"] .sheet,html[data-theme="dark"] .modal .box{box-shadow:0 -1px 0 rgba(94,231,255,.45),0 -10px 40px -10px rgba(94,231,255,.25),0 -20px 60px rgba(0,0,0,.5)}
/* top bar: cyan back link, glowing hairline when scrolled */
html[data-theme="dark"] .jv-back{color:#8beeff;text-shadow:0 0 10px rgba(94,231,255,.45)}
html[data-theme="dark"] .jv-bar{border-bottom-color:rgba(94,231,255,.14)}
html[data-theme="dark"] body.scrolled .jv-bar{box-shadow:0 1px 0 rgba(94,231,255,.22),0 8px 24px -12px rgba(94,231,255,.3)}
/* floating mic on inner pages: a small reactor core (the listening / speaking effects stay as they are) */
html[data-theme="dark"] .orb.fab{color:#d2f8ff;background:radial-gradient(circle at 50% 46%,#10253d 0%,#08162a 55%,#0b2e47 82%,#1b6f92 100%);
  box-shadow:0 0 0 1.5px rgba(94,231,255,.65),0 0 22px rgba(94,231,255,.4),inset 0 0 18px rgba(94,231,255,.35),0 10px 28px -8px rgba(0,0,0,.7)}
html[data-theme="dark"] .orb.fab svg{filter:drop-shadow(0 0 6px ${HUD})}
html[data-theme="dark"] body:not(.is-listening) .orb.fab::before{border:1.5px dashed rgba(94,231,255,.5);animation:hudSpin 14s linear infinite}

/* ---------- live readouts around the Home core (v49) ----------
   Four small glowing read-outs in the corners around the mic: weather, money, next reminder, food.
   Each has a thin line pointing at the core and opens its app when tapped. */
#v-home .hm-stage{position:relative}
.hud-ro{position:absolute;z-index:2;width:clamp(84px,calc(50% - 82px),118px);display:flex;flex-direction:column;gap:2px;padding:4px 2px 6px;border:0;background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hud-ro.r{text-align:right;align-items:flex-end}
.hud-ro.tl{left:0;top:10px}.hud-ro.tr{right:0;top:10px}.hud-ro.bl{left:0;bottom:46px}.hud-ro.br{right:0;bottom:46px}
.hud-ro .k{font-size:9px;font-weight:var(--fw-bold);letter-spacing:.2em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.hud-ro .v{max-width:100%;font-size:15px;font-weight:var(--fw-bold);letter-spacing:-.01em;line-height:1.15;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hud-ro .s{max-width:100%;font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hud-ro .ln{position:relative;align-self:stretch;height:1px;margin:3px 0 1px;background:linear-gradient(90deg,var(--accent-ink),transparent);opacity:.7;transform-origin:left}
.hud-ro.r .ln{background:linear-gradient(270deg,var(--accent-ink),transparent);transform-origin:right}
.hud-ro .ln::after{content:"";position:absolute;top:-2px;right:-6px;width:5px;height:5px;border-radius:50%;background:var(--accent-ink)}
.hud-ro.r .ln::after{right:auto;left:-6px}
.hud-ro:active{opacity:.6}
html[data-theme="dark"] .hud-ro .k{color:#7fe9ff;text-shadow:0 0 8px rgba(94,231,255,.5)}
html[data-theme="dark"] .hud-ro .v{color:#effcff;text-shadow:0 0 14px rgba(94,231,255,.4)}
html[data-theme="dark"] .hud-ro .s{color:#9cc9d6}
html[data-theme="dark"] .hud-ro .ln{background:linear-gradient(90deg,${HUD},rgba(94,231,255,.05));box-shadow:0 0 6px rgba(94,231,255,.6)}
html[data-theme="dark"] .hud-ro.r .ln{background:linear-gradient(270deg,${HUD},rgba(94,231,255,.05))}
html[data-theme="dark"] .hud-ro .ln::after{background:${HUD};box-shadow:0 0 8px ${HUD}}
.hud-ro .v.warn{color:var(--bad-ink)!important}
.hud-ros.hx-in .hud-ro{animation:roIn .7s var(--ease) both;animation-delay:calc(var(--i)*90ms + 120ms)}
.hud-ros.hx-in .hud-ro .ln{animation:roLine .6s ease-out both;animation-delay:calc(var(--i)*90ms + 300ms)}
.hud-ro .v.pop{animation:roPop .5s ease-out}
@keyframes roIn{0%{opacity:0;transform:translateY(8px);filter:blur(5px)}100%{opacity:1;transform:none;filter:none}}
@keyframes roLine{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
@keyframes roPop{0%{opacity:.2;filter:brightness(2.5) blur(2px)}100%{opacity:1;filter:none}}
@media (max-width:349px){.hud-ros{display:none}}

@media (prefers-reduced-motion:reduce){
  .hud-ros.hx-in .hud-ro,.hud-ros.hx-in .hud-ro .ln,.hud-ro .v.pop{animation:none!important}
  .hud-rings *,.hud-rings,.lx-grid::after,.msg.ai,.msg.ai::after,.msg.ai .who::before,.sheet-head b::before,.view>h2::after,.fd-top h2::after,.rcpt-head h2::after,.fin-head h2::after,.orb.fab::before,.lx-grid.hx-in .lx-app,.lx-grid.hx-in .lx-ic,.view.active.hx-open,.view.active.hx-open>*,#v-home.active.hx-home,.hud-status i{animation:none!important}
  .hx-flash,.hx-beam,#hudBoot{display:none!important}
}
`);

/* ---------- live background ---------- */
const bg = document.createElement('canvas'); bg.id = 'hudBg'; bg.setAttribute('aria-hidden', 'true');
const grid = document.createElement('div'); grid.id = 'hudGrid'; grid.setAttribute('aria-hidden', 'true');
document.body.prepend(grid); document.body.prepend(bg);
const ctx = bg.getContext && bg.getContext('2d');
let W = 0, H = 0, dpr = 1, pts = [], raf = 0, lastT = 0;
function size(){
  dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  bg.width = Math.round(W*dpr); bg.height = Math.round(H*dpr);
  const n = Math.max(18, Math.min(46, Math.round(W*H/9000)));
  while (pts.length < n) pts.push({x:Math.random()*W, y:Math.random()*H, vx:(Math.random()-.5)*.22, vy:(Math.random()-.5)*.22, r:Math.random()*1.4+.5, p:Math.random()*6.28});
  pts.length = n;
}
function frame(t){
  raf = 0;
  if (!ctx || !dark() || document.hidden) return;
  if (t - lastT < 33){ raf = requestAnimationFrame(frame); return; }   // ~30 fps is plenty
  lastT = t;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const move = !still(), L = 118;
  for (const a of pts){
    if (move){ a.x += a.vx; a.y += a.vy; a.p += .03;
      if (a.x < -10) a.x = W+10; else if (a.x > W+10) a.x = -10;
      if (a.y < -10) a.y = H+10; else if (a.y > H+10) a.y = -10; }
  }
  ctx.lineWidth = .6;
  for (let i = 0; i < pts.length; i++){ const a = pts[i];
    for (let j = i+1; j < pts.length; j++){ const b = pts[j], dx = a.x-b.x, dy = a.y-b.y, d = dx*dx+dy*dy;
      if (d < L*L){ ctx.strokeStyle = `rgba(94,231,255,${(1 - Math.sqrt(d)/L)*.18})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } } }
  for (const a of pts){ const g = .45 + Math.sin(a.p)*.3;
    ctx.fillStyle = `rgba(140,240,255,${g})`; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.283); ctx.fill(); }
  if (move) raf = requestAnimationFrame(frame);
}
function kick(){ if (!raf && dark() && !document.hidden) raf = requestAnimationFrame(frame); }
size(); kick();
addEventListener('resize', ()=>{ size(); kick(); }, {passive:true});
document.addEventListener('visibilitychange', kick);
try { new MutationObserver(kick).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']}); } catch(e){}
try { RM.addEventListener('change', kick); } catch(e){}

/* ---------- reactor rings on the Home mic ---------- */
const mic = document.getElementById('heroMic');
if (mic && !mic.querySelector('.hud-rings')){
  const ticks = Array.from({length:12}, (_, i)=>{ const r = i*30*Math.PI/180, x1 = 100+Math.cos(r)*58, y1 = 100+Math.sin(r)*58, x2 = 100+Math.cos(r)*(i%3 ? 61 : 64), y2 = 100+Math.sin(r)*(i%3 ? 61 : 64); return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`; }).join('');
  mic.insertAdjacentHTML('afterbegin', `<svg class="hud-rings" viewBox="0 0 200 200" aria-hidden="true">
    <circle class="t" cx="100" cy="100" r="96"/><circle class="a" cx="100" cy="100" r="88"/><circle class="b" cx="100" cy="100" r="81"/>
    <circle class="c" cx="100" cy="100" r="75"/><circle class="d" cx="100" cy="100" r="68"/><g class="n"><path d="${ticks}"/></g></svg>`);
}

/* ---------- status line + clock ---------- */
const greet = document.getElementById('greet');
let clockEl = null;
if (greet && !document.querySelector('.hud-status')){
  greet.insertAdjacentHTML('beforebegin', '<div class="hud-status" aria-hidden="true"><i></i>Online<b>·</b><span class="hud-clock"></span></div>');
  clockEl = document.querySelector('.hud-clock');
}
function tick(){ if (clockEl) clockEl.textContent = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}); }
tick(); setInterval(tick, 15000);

/* ---------- live readouts around the Home core ---------- */
const stage = mic && mic.closest('.hm-stage');
let ros = null;
if (stage && !stage.querySelector('.hud-ros')){
  ros = document.createElement('div'); ros.className = 'hud-ros';
  ros.innerHTML = [['tl','today'],['tr','budget','r'],['bl','reminders'],['br','food','r']].map(([p, go, r], i)=>
    `<button type="button" class="hud-ro ${p} ${r||''}" data-ro-go="${go}" style="--i:${i}"><span class="k"></span><span class="v"></span><span class="ln"></span><span class="s"></span></button>`).join('');
  stage.appendChild(ros);
  ros.addEventListener('click', e=>{ const b = e.target.closest('[data-ro-go]'); if (b && J.go) J.go(b.dataset.roGo); });
}
const nf = n => Math.round(n).toLocaleString();
function readouts(){
  const out = [];
  // 1. weather
  try {
    const w = J.weather, v = w && w.now ? w.now() : null, F = ((J.db.brief||{}).unit === 'F');
    if (v){ const d = (w.describe && w.describe(v.code, v.day)) || ''; out.push(['Weather', Math.round(F ? v.t*9/5+32 : v.t)+'°'+(F?'F':'C'), d]); }
    else out.push(['Weather', '—', w && w.location ? 'Updating…' : 'Tap to set city']);
  } catch(e){ out.push(['Weather', '—', '']); }
  // 2. money this month
  try {
    const S = J.settings, spent = J.sum(J.inMonth(J.monthKey(Date.now())));
    if (S.budget > 0){ const left = S.budget - spent; out.push(['Budget', (left < 0 ? '−' : '')+J.fmt(Math.abs(Math.round(left))), left < 0 ? 'over this month' : 'left this month', left < 0]); }
    else out.push(['Spent', J.fmt(Math.round(spent)), 'this month']);
  } catch(e){ out.push(['Spent', '—', '']); }
  // 3. next reminder
  try {
    const r = J.db.reminders.filter(x=>!x.done && x.at >= Date.now()-6e4).sort((a,b)=>a.at-b.at)[0];
    if (r){ const d = new Date(r.at), today = d.toDateString() === new Date().toDateString();
      out.push(['Next', r.text, (today ? '' : d.toLocaleDateString([], {weekday:'short'})+' ')+d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})]); }
    else out.push(['Next', 'All clear', 'no reminders']);
  } catch(e){ out.push(['Next', '—', '']); }
  // 4. food
  try {
    const f = J.food && J.food.today ? J.food.today() : null;
    if (f && f.goal > 0){ const l = Math.round(f.goal - (f.kcal||0)); out.push(['Energy', nf(Math.abs(l)), l >= 0 ? 'kcal left today' : 'kcal over today', l < 0]); }
    else out.push(['Energy', nf((f && f.kcal) || 0), 'kcal today']);
  } catch(e){ out.push(['Energy', '—', '']); }
  return out;
}
function paintRo(){
  if (!ros) return;
  const data = readouts();
  ros.querySelectorAll('.hud-ro').forEach((b, i)=>{
    const [k, v, s, warn] = data[i] || ['', '', ''];
    const vEl = b.querySelector('.v'), changed = vEl.textContent && vEl.textContent !== v;
    b.querySelector('.k').textContent = k; vEl.textContent = v; b.querySelector('.s').textContent = s;
    vEl.classList.toggle('warn', !!warn);
    b.setAttribute('aria-label', `${k}: ${v}${s ? ', '+s : ''}. Opens ${({today:'Today', budget:'Money', reminders:'Reminders', food:'Food'})[b.dataset.roGo] || ''}`);
    if (changed && !still()){ vEl.classList.remove('pop'); void vEl.offsetWidth; vEl.classList.add('pop'); }
  });
}
let roT = 0;
const paintSoon = ()=>{ clearTimeout(roT); roT = setTimeout(paintRo, 60); };
setTimeout(paintRo, 0); addEventListener('load', paintSoon);
addEventListener('jarvis:brief-state', paintSoon);
document.addEventListener('visibilitychange', ()=>{ if (!document.hidden) paintSoon(); });
setInterval(()=>{ if (!document.hidden && document.body.classList.contains('at-home')) paintRo(); }, 30000);
setTimeout(()=>{ const g = document.getElementById('hmApps'); try { if (g) new MutationObserver(paintSoon).observe(g, {childList:true}); } catch(e){} }, 0);   // Home redraws its icons after every change

/* ---------- soft sci-fi interface sounds (v50) ----------
   Off unless the user turns them on (Settings → Look → Interface sounds, or "turn on interface sounds").
   Tiny synthesized chirps (Web Audio, no files): opening an app, going back to Home, moving between pages.
   Safety, so they can never get in the way of the mic or Jarvis's voice:
   - they only follow a real finger tap (voice-driven screen changes stay silent)
   - never while Jarvis listens or talks, while a meeting is being recorded, or when the app is hidden
   - v51: no sound engine of its own. It borrows the one calendar.js already runs for the in-app alarm,
     and only when that one is already running. It never wakes it and never puts it to sleep: on iPhone,
     suspending an AudioContext made the mic stop hearing (HANDOFF, v17 and v22 reports)
   - the audio session is never touched, so the iPhone's silent switch still mutes them
   - each sound writes "ui sound: <name>" in the Debug report */
const sfx = {count:0};
let lastTap = 0;
document.addEventListener('pointerdown', e=>{ if (!(e.target.closest && e.target.closest('#heroMic,#orb,#micBtn'))) lastTap = Date.now(); }, true);
const soundsOn = ()=>!!(J.settings && J.settings.sounds);
function quiet(){
  const b = document.body.classList;
  if (b.contains('is-listening') || b.contains('is-speaking') || b.contains('mt-recording') || document.hidden) return true;
  try { if (window.speechSynthesis && speechSynthesis.speaking) return true; } catch(e){}
  return false;
}
function engine(){
  const a = J.calendar && J.calendar.audio;
  return a && a.state === 'running' ? a : null;   // borrowed, never woken or paused here
}
// one tone: frequency glide f1 → f2, soft attack, quick fade
function tone(a, f1, f2, dur, type, vol, at){
  const t = a.currentTime + 0.01 + (at||0), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const SOUNDS = {
  open: a=>{ tone(a, 520, 1040, .15, 'sine', .05); tone(a, 1560, 2350, .09, 'triangle', .018, .05); },
  home: a=>{ tone(a, 990, 430, .17, 'sine', .045); tone(a, 1980, 1320, .07, 'triangle', .012, .02); },
  push: a=>{ tone(a, 1250, 1650, .06, 'triangle', .028); },
  back: a=>{ tone(a, 1500, 1050, .07, 'triangle', .026); },
  on:   a=>{ [660, 880, 1320].forEach((f, i)=>tone(a, f, f*1.01, .09, 'sine', .045, i*.075)); }
};
function play(name, force){
  const tapped = Date.now() - lastTap < 900; if (!force) lastTap = 0;   // each tap is good for one sound at most
  if (!soundsOn() || quiet()) return;
  if (!force && !tapped) return;
  const a = engine(); if (!a || !SOUNDS[name]) return;
  try { SOUNDS[name](a); sfx.count++; sfx.last = name; if (window.jvLog) jvLog('ui sound: '+name); } catch(e){}
}
const sw = document.getElementById('sSounds');
const syncSw = ()=>{ if (sw) sw.checked = soundsOn(); };
syncSw();
if (sw) sw.addEventListener('change', ()=>{ J.settings.sounds = sw.checked; J.save(); if (sw.checked) play('on', true); });
J.addIntent((said, t)=>{
  const s = String(t || said || '').toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:jarvis |hey jarvis |please )+/, '').replace(/ please$/, '');
  const m = s.match(/^(?:(turn|switch) (on|off) (?:the )?(?:interface|ui|app|sci-?fi|click) sounds?|(enable|disable|mute|unmute) (?:the )?(?:interface|ui|app|sci-?fi|click) sounds?|(?:turn|switch) (?:the )?(?:interface|ui|app|sci-?fi|click) sounds? (on|off))$/);
  if (!m) return null;
  const on = m[2] ? m[2] === 'on' : m[3] ? /^(enable|unmute)$/.test(m[3]) : m[4] === 'on';
  J.settings.sounds = on; J.save(); syncSw();
  return on ? 'Interface sounds on. You\'ll hear a soft sound when you open an app. Your iPhone\'s silent switch still mutes them.' : 'Interface sounds off.';
});

/* ---------- app icons fly in ---------- */
let inT = 0;
function playIcons(){
  const g = document.getElementById('hmApps'); if (!g || still()) return;
  g.classList.remove('hx-in'); void g.offsetWidth; g.classList.add('hx-in');
  if (ros){ ros.classList.remove('hx-in'); void ros.offsetWidth; ros.classList.add('hx-in'); }
  clearTimeout(inT); inT = setTimeout(()=>{ g.classList.remove('hx-in'); if (ros) ros.classList.remove('hx-in'); }, 1400);   // so later number updates don't replay it
}

/* ---------- screen transitions ---------- */
let tap = null, last = 'home';
document.addEventListener('click', e=>{
  const a = e.target.closest && e.target.closest('.lx-app'); if (!a) return;
  const r = a.querySelector('.lx-ic').getBoundingClientRect();
  tap = {x: r.left + r.width/2, y: r.top + r.height/2, t: Date.now()};
}, true);
function fx(cls, x, y, ms){
  const d = document.createElement('div'); d.className = cls;
  if (x != null){ d.style.setProperty('--x', x+'px'); d.style.setProperty('--y', y+'px'); }
  document.body.appendChild(d); setTimeout(()=>d.remove(), ms);
}
function replay(el, cls, ms){ el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(()=>el.classList.remove(cls), ms); }
function onGo(name, dir, changed){
  const from = last; last = name;
  if (name === 'settings') syncSw();
  if (changed) play(name === 'home' ? 'home' : from === 'home' ? 'open' : dir === 'back' ? 'back' : 'push');
  if (!changed || still()) return;
  const view = document.getElementById('v-'+name); if (!view) return;
  if (name === 'home'){ replay(view, 'hx-home', 600); playIcons(); return; }
  if (from === 'home' && tap && Date.now() - tap.t < 900){
    const r = view.getBoundingClientRect();
    view.style.setProperty('--ox', Math.round(tap.x - r.left)+'px'); view.style.setProperty('--oy', Math.round(tap.y - r.top)+'px');
    replay(view, 'hx-open', 760);
    fx('hx-flash', tap.x, tap.y, 700);
    tap = null; return;
  }
  tap = null;
  if (dir === 'push' && dark()) fx('hx-beam', null, null, 650);
}

/* ---------- startup sequence: once per launch ---------- */
function boot(){
  let seen = false; try { seen = sessionStorage.getItem('jv-booted') === '1'; sessionStorage.setItem('jv-booted', '1'); } catch(e){}
  if (seen || launchHash || navigator.webdriver || still()){ playIcons(); return; }
  const o = document.createElement('div'); o.id = 'hudBoot'; o.setAttribute('aria-hidden', 'true');
  o.innerHTML = `<div class="bt"><svg viewBox="0 0 200 200"><circle class="g1" cx="100" cy="100" r="90"/><circle class="g2" cx="100" cy="100" r="74"/><circle class="g3" cx="100" cy="100" r="58"/><circle class="g4" cx="100" cy="100" r="16"/></svg>
    <div class="nm">JARVIS</div><div class="sub">Systems online</div></div>`;
  document.body.appendChild(o);
  let done = false;
  const end = ()=>{ if (done) return; done = true; o.classList.add('out'); playIcons(); setTimeout(()=>o.remove(), 650); };
  setTimeout(end, 1350);
  document.addEventListener('pointerdown', end, {once:true, capture:true});   // any tap: get out of the way at once
}
boot();

J.hud = { onGo, playIcons, sfx };
} catch(e){ console.error('hud', e); }
})();
