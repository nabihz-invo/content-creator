/* AGP videos: Aiphin colour palette only (no logo, no mascot, no name, no CTA), English, 1080x1920.
   Load after sm-core / sm-components. Headlines Fraunces, text Inter (same type as the AGP statics). */
(function () {
  const css = document.createElement('style');
  const F = '/agency-partner/assets/fonts/';
  css.textContent = `
@font-face{font-family:'Fraunces';font-weight:600;src:url(${F}fraunces-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:'Fraunces';font-weight:400;font-style:italic;src:url(${F}fraunces-latin-400-italic.woff2) format('woff2')}
@font-face{font-family:'Inter';font-weight:400;src:url(${F}inter-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:'Inter';font-weight:600;src:url(${F}inter-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:'Inter';font-weight:700;src:url(${F}inter-latin-700-normal.woff2) format('woff2')}
.agp-h em,.agp-h .sm-hl{font-family:'Fraunces',serif!important;font-style:italic!important;font-weight:400!important}`;
  document.head.appendChild(css);

  const A = (window.AGP = {});
  // Aiphin palette
  A.C = { abyss: '#0E2440', signal: '#0895A6', glow: '#2EF2EE', ocean: '#2F86B8', dolphin: '#79C0DE', deep: '#2C5974', visor: '#C9D8E4', foam: '#EEF6F9' };
  A.NIGHT = 'radial-gradient(120% 90% at 70% 0%, #1B416B 0%, #0E2440 60%)';
  A.OCEAN = 'radial-gradient(120% 90% at 50% 0%, #4AA3D3 0%, #2F86B8 55%, #2A79A8 100%)';
  A.LABEL = 'Content production for agencies';

  /** Headline in Fraunces; *words* highlighted in glow cyan, italic. */
  const fmt = str => str.replace(/\*([^*]+)\*/g, `<em style="font-style:italic;font-weight:400;color:${A.C.glow}">$1</em>`).replace(/\n/g, '<br>');
  A.head = (s, str, o = {}) => s.html(`<div style="width:${o.w || 920}px;text-align:center;font:600 ${o.size || 92}px/${o.lh || 1.06} Fraunces,serif;letter-spacing:-0.02em;color:#fff">${fmt(str)}</div>`,
    { x: o.x ?? 540, y: o.y ?? 900, in: o.in || 'rise', at: o.at ?? .1, out: o.out, outAt: o.outAt });
  /** Body line in Inter. */
  A.line = (s, str, o = {}) => s.html(`<div style="width:${o.w || 900}px;text-align:center;font:400 ${o.size || 42}px/1.45 Inter,sans-serif;color:${o.color || A.C.visor}">${fmt(str)}</div>`,
    { x: o.x ?? 540, y: o.y ?? 1200, in: o.in || 'fade', at: o.at ?? .5, out: o.out, outAt: o.outAt });
  /** Small uppercase kicker (e.g. "What we got"). */
  A.kicker = (s, str, o = {}) => s.html(`<div style="font:600 28px/1 Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:${o.color || A.C.glow};white-space:nowrap">${str}</div>`,
    { x: o.x ?? 540, y: o.y ?? 300, in: o.in || 'fade', at: o.at ?? .1, out: o.out, outAt: o.outAt });
  /** The series label at the top of every scene. */
  A.top = (s, o = {}) => s.html(`<div style="display:flex;align-items:center;gap:16px;font:600 24px/1 Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:${A.C.dolphin};white-space:nowrap"><span style="width:12px;height:12px;border-radius:50%;background:${A.C.glow}"></span>${A.LABEL}</div>`,
    { x: 540, y: o.y ?? 170, in: 'none', at: 0 });
  /** A rounded chip. */
  A.chip = (s, str, o = {}) => s.html(`<div style="padding:20px 34px;border-radius:999px;background:rgba(46,242,238,.10);border:2px solid rgba(46,242,238,.55);font:600 32px/1 Inter,sans-serif;color:#fff;white-space:nowrap">${str}</div>`,
    { x: o.x ?? 540, y: o.y ?? 1600, in: o.in || 'pop', at: o.at ?? .5 });
  /** Standard scene: night background, label on top. */
  A.scene = (R, d, o = {}) => { const s = R.scene(d, Object.assign({ bg: A.NIGHT }, o)); A.top(s); return s; };
  /** Shared finish: grain, music, safe guides. */
  A.finish = (R, cover = 1.5) => {
    R.grain(.03).vignette(.35).safe();
    R.audio({ music: '/assets/audio/music/Second_Cup_of_Coffee.mp3', musicVolume: .4, lufs: -14, sfxVolume: .4 });
    R.cover(cover);
  };
})();
