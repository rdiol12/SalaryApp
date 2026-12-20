// Draws the בית (Bayit) app icon, the Android adaptive icon foreground and the
// splash mark from scripts/icon/mark.js. Needs Playwright (not a dependency):
//   cd assets && node ../scripts/icon/render.js
// It also writes preview.png (delete it after looking).
const { chromium } = require('playwright');
const mark = require('./mark.js');
const W = '#ffffff', tiles = ['#ffffff', '#FFC857', '#ffffff', '#ffffff'];
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#4FA3E3"/><stop offset="1" stop-color="#1F5F9E"/></linearGradient></defs>
  <rect width="1024" height="1024" fill="url(#g)"/>`;
const svg = (inner, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${inner}</svg>`;
const scaled = (s, inner) => `<g transform="translate(512 512) scale(${s}) translate(-512 -512)">${inner}</g>`;
const files = {
  'icon.png': [svg(bg + scaled(1, mark(W, tiles))), false],
  'adaptive-icon.png': [svg(scaled(0.62, mark(W, tiles))), true],
  'splash.png': [svg(mark(W, tiles)), true],
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  for (const [name, [s, transparent]] of Object.entries(files)) {
    await p.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
    await p.screenshot({ path: name, omitBackground: transparent, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
  }
  // preview: icon in a rounded mask at home-screen size + splash on its bg
  await p.setContent(`<html><body style="margin:0;background:#222;display:flex;gap:40px;padding:40px;align-items:center">
    <img src="data:image/svg+xml;base64,${Buffer.from(files['icon.png'][0]).toString('base64')}" style="width:300px;border-radius:68px">
    <img src="data:image/svg+xml;base64,${Buffer.from(files['icon.png'][0]).toString('base64')}" style="width:60px;border-radius:14px">
    <div style="width:300px;height:300px;background:#3E8ED0;display:flex;align-items:center;justify-content:center;border-radius:20px">
    <img src="data:image/svg+xml;base64,${Buffer.from(files['splash.png'][0]).toString('base64')}" style="width:120px"></div>
    <div style="width:300px;height:300px;border-radius:150px;background:#3E8ED0;overflow:hidden">
    <img src="data:image/svg+xml;base64,${Buffer.from(files['adaptive-icon.png'][0]).toString('base64')}" style="width:300px"></div>
  </body></html>`);
  await p.setViewportSize({ width: 1100, height: 380 });
  await p.screenshot({ path: 'preview.png' });
  await b.close();
})();
