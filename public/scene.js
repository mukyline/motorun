// The 3D parts: a globe with the Japan to UK route, the raised logo, and cards that tilt.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;

// The raised logo is the same picture stacked in depth, darker behind.
function stack(box, layers, gap) {
  for (let n = layers; n >= 0; n--) {
    const i = document.createElement('i');
    i.style.transform = `translateZ(${-n * gap}px)`;
    if (!n) i.className = 'face';
    box.append(i);
  }
}
for (const logo of document.querySelectorAll('.logo3d')) stack(logo, 7, 1.2);
for (const part of document.querySelectorAll('#welcome .part')) stack(part, 7, 2.2);

// Cards lean towards the mouse.
if (mouse && !still) {
  let last = null;
  const flat = (n) => { n.style.removeProperty('--tx'); n.style.removeProperty('--ty'); };
  addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.car,.tile');
    if (last && last !== card) flat(last);
    last = card;
    if (card) {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--ty', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
      card.style.setProperty('--tx', `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`);
    }
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    for (const form of document.querySelectorAll('.auth:not([hidden])')) {
      form.style.setProperty('--ty', `${x * 9}deg`); form.style.setProperty('--tx', `${-y * 7}deg`);
      const logo = form.querySelector('.logo3d');
      logo.style.setProperty('--ry', `${x * 26}deg`); logo.style.setProperty('--rx', `${-y * 18}deg`);
    }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { if (last) flat(last); last = null; });
}

// Land, one bit every 3 degrees: 120 across, 47 down, starting at 81 north.
const LAND = atob('AAAABf3//wAAAAAIAAAAAAABAO///ABgAAAAAAAAAAABm8B//AAAAYB/wD4AAAAXU/A/+AAAAh7//hwAA//5jJwf8AA/gF//////9////w8fAwB/P///////A////AYMAAHv////////A+f/+BgAAAPr//////8wAAD//h8AADFP/////+BgAAD//7+AAEH//////8DAAAA////AAB///////+AAAAAP//5gAB///////+AAAAAf//0AAA/8c////8AAAAAf//gAAH3cO////xAAAAAf/+AAAHAX+///8hAAAAAP/+AAAAcAf///+SAAAAAH/8AAAD8A////+AAAAAAB/gAAAH//////+AAAAAAC8EAAAP//+///+AAAAAAAcAAAAf//fx//8AAAAAAAcyAAAf//vwffAAAAAAAAPgIAAf//vgcPAAAAAAAAA4AAAf//2AYHgAAAAAAAAIgAAf//5AIFgAAAAAAAAD8AAP//+AMFAgAAAAAAAB+AAHv/+AACEAAAAAAAAB/wAAD/8AAGMAAAAAAAAD/wAAD/4AACeAAAAAAAAD/+AAD/wAADaTAAAAAAAH//gAB/gAAAAB4AAAAAAD//gAB/wAAAEhQAAAAAAB//AAB/wAAAAAAAAAAAAB//AAB/yAAAA8gAAAAAAAf+AAD/mAAAB/gAAAAAAAf+AAB/GAAAH/wQAAAAAAf4AAB/EAAAP/4AAAAAAAfwAAA+AAAAP/8AAAAAAAfwAAA+AAAAH/8AAAAAAAfgAAAcAAAAHH4AAAAAAA+AAAAAAAAAAB4CAAAAAA8AAAAAAAAAAAABAAAAAA4AAAAAAAAAAAQCAAAAAA4AAAAAAAAAAAAMAAAAAB4AAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
const RAD = Math.PI / 180, place = (lat, lon) => { const a = lat * RAD, o = lon * RAD; return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]; };
const land = [], lines = [];
for (let r = 0; r < 47; r++) {
  const lat = 81 - r * 3, skip = Math.max(1, Math.round(1 / Math.cos(lat * RAD)));
  for (let c = 0; c < 120; c += skip) if (LAND.charCodeAt(r * 15 + (c >> 3)) & (128 >> (c & 7))) land.push(place(lat, c * 3 - 180));
}
for (let lon = -180; lon < 180; lon += 30) lines.push(Array.from({ length: 37 }, (_, i) => place(i * 5 - 90, lon)));
for (const lat of [-60, -30, 0, 30, 60]) lines.push(Array.from({ length: 73 }, (_, i) => place(lat, i * 5 - 180)));

const JAPAN = place(35.4, 139.6), UK = place(52.6, -1.1);
const angle = Math.acos(JAPAN[0] * UK[0] + JAPAN[1] * UK[1] + JAPAN[2] * UK[2]);
const route = Array.from({ length: 61 }, (_, i) => {
  const t = i / 60, a = Math.sin((1 - t) * angle) / Math.sin(angle), b = Math.sin(t * angle) / Math.sin(angle), up = 1 + 0.2 * Math.sin(Math.PI * t);
  return JAPAN.map((v, k) => (v * a + UK[k] * b) * up);
});

const canvas = document.getElementById('globe'), g = canvas.getContext('2d');
let w = 0, h = 0;
function size() {
  const d = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight;
  canvas.width = w * d; canvas.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
}
function draw(time) {
  const inside = !document.getElementById('app').hidden, small = w < 720;
  const R = inside ? Math.min(w, h) * 0.62 : small ? w * 0.75 : Math.min(w * 0.4, h * 0.72);
  const cx = inside ? w * 0.86 : w / 2, cy = inside ? h * 0.8 : small ? h + R * 0.12 : h * 0.66;
  // It rocks between Japan and the UK, so the route is always in view.
  const turn = (65 + (still ? 0 : Math.sin(time / 9000) * 22)) * RAD, tilt = 24 * RAD;
  const ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(tilt), sl = Math.sin(tilt);
  const see = ([x, y, z]) => { const a = x * ct - z * st, b = x * st + z * ct; return [cx + a * R, cy - (y * cl - b * sl) * R, y * sl + b * cl]; };
  g.clearRect(0, 0, w, h); g.globalAlpha = inside ? 0.35 : 1;

  const ball = g.createRadialGradient(cx - R * 0.45, cy - R * 0.55, 0, cx, cy, R);
  ball.addColorStop(0, '#2a2c30'); ball.addColorStop(0.7, '#0d0e10'); ball.addColorStop(1, '#050506');
  g.fillStyle = ball; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();

  g.strokeStyle = 'rgba(200,204,210,.2)'; g.lineWidth = 1; g.beginPath();
  for (const line of lines) {
    let on = false;
    for (const p of line) { const [x, y, z] = see(p); if (z > 0) { on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; } else on = false; }
  }
  g.stroke();

  const dot = R / 150;
  for (const near of [0, 1, 2]) {
    g.fillStyle = ['rgba(201,204,209,.28)', 'rgba(201,204,209,.55)', 'rgba(243,244,245,.85)'][near];
    for (const p of land) { const [x, y, z] = see(p); if (z > 0.02 && Math.min(2, Math.floor(z * 3)) === near) { const s = dot * (0.6 + z); g.fillRect(x - s / 2, y - s / 2, s, s); } }
  }

  // Bright rim fading to the right, like the globe in the logo.
  const rim = g.createLinearGradient(cx - R, 0, cx + R, 0);
  rim.addColorStop(0, '#fff'); rim.addColorStop(0.45, '#8c9096'); rim.addColorStop(1, 'rgba(90,94,100,.25)');
  g.strokeStyle = rim; g.lineWidth = Math.max(2, R / 130); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();

  const path = route.map(see), seen = ([x, y, z]) => z > 0 || Math.hypot(x - cx, y - cy) > R;
  const trace = (from, to, color, width) => {
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); let on = false;
    for (let i = from; i <= to; i++) { if (path[i] && seen(path[i])) { on ? g.lineTo(path[i][0], path[i][1]) : g.moveTo(path[i][0], path[i][1]); on = true; } else on = false; }
    g.stroke();
  };
  trace(0, 60, 'rgba(200,16,26,.75)', Math.max(2, R / 170));
  if (!still) { const head = Math.floor((time / 55) % 90); trace(Math.max(0, head - 9), Math.min(60, head), '#ff6a6e', Math.max(3, R / 100)); }
  for (const p of [JAPAN, UK]) {
    const [x, y, z] = see(p); if (z < 0) continue;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, R / 55, 0, 7); g.fill();
    g.fillStyle = '#d5131d'; g.beginPath(); g.arc(x, y, R / 95, 0, 7); g.fill();
  }
}
size(); draw(0);
addEventListener('resize', () => { size(); draw(performance.now()); });
if (still) new MutationObserver(() => draw(0)).observe(document.getElementById('app'), { attributes: true });
else { let before = 0; const loop = (t) => { if (t - before > 30) { before = t; draw(t); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
