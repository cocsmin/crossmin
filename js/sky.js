// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// The night sky behind Crossmin: twinkling stars, a rare shooting star,
// and a small constellation for every puzzle you've solved.
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// Small deterministic RNG so a puzzle's constellation always looks the same.
export function rng(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

// Minimum spanning tree over points: reads as a constellation instead of a grid.
export function constellation(points) {
  const edges = [], inTree = [0];
  while (inTree.length < points.length) {
    let best = null;
    for (const a of inTree) points.forEach((p, b) => {
      if (inTree.includes(b)) return;
      const d = Math.hypot(p.x - points[a].x, p.y - points[a].y);
      if (!best || d < best.d) best = { a, b, d };
    });
    edges.push([best.a, best.b]);
    inTree.push(best.b);
  }
  return edges;
}

// Pick the star cells for a puzzle: the featured answer's squares plus a few strays, jittered.
export function starPoints(puzzle, seed = puzzle.id) {
  const r = rng(seed);
  const featured = puzzle.slots.find((s) => s.answer === puzzle.featured) ?? [...puzzle.slots].sort((a, b) => (b.about ? 1 : 0) - (a.about ? 1 : 0) || b.cells.length - a.cells.length)[0];
  const cells = new Set(featured.cells);
  const open = puzzle.sol.map((s, i) => (s ? i : -1)).filter((i) => i >= 0 && !cells.has(i));
  while (cells.size < Math.min(featured.cells.length + 3, 9) && open.length) cells.add(open.splice(Math.floor(r() * open.length), 1)[0]);
  const pts = [...cells].map((i) => ({
    i, x: (i % puzzle.w) + 0.5 + (r() - 0.5) * 0.5, y: Math.floor(i / puzzle.w) + 0.5 + (r() - 0.5) * 0.5, m: 0.6 + r() * 0.8,
  }));
  return { featured, pts, edges: constellation(pts) };
}

// Paper mode prints the same constellation as an almanac star chart: ink on newsprint.
export function starChart(puzzle) {
  const r = rng(`${puzzle.id}:chart`);
  const { pts, edges } = starPoints(puzzle);
  const f = (n) => n.toFixed(1);
  const P = pts.map((p) => ({ x: 50 + (p.x / puzzle.w - 0.5) * 62, y: 50 + (p.y / puzzle.h - 0.5) * 62, m: p.m }));
  const field = Array.from({ length: 36 }, () => {
    const a = r() * 6.283, d = Math.sqrt(r()) * 43;
    return `<circle cx="${f(50 + Math.cos(a) * d)}" cy="${f(50 + Math.sin(a) * d)}" r="${(0.25 + r() * 0.45).toFixed(2)}"/>`;
  }).join('');
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i / 36) * 6.283, c = Math.cos(a), s = Math.sin(a), l = i % 3 ? 44.6 : 43.2;
    return `M${f(50 + c * 46)} ${f(50 + s * 46)}L${f(50 + c * l)} ${f(50 + s * l)}`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 100 100" aria-hidden="true">
    <circle class="rim" cx="50" cy="50" r="46"/>
    <g class="mesh"><ellipse cx="50" cy="50" rx="23" ry="46"/><ellipse cx="50" cy="50" rx="46" ry="23"/><path d="M50 4v92M4 50h92"/></g>
    <path class="ticks" d="${ticks}"/>
    <g class="field">${field}</g>
    <g class="lines">${edges.map(([a, b]) => `<line x1="${f(P[a].x)}" y1="${f(P[a].y)}" x2="${f(P[b].x)}" y2="${f(P[b].y)}"/>`).join('')}</g>
    <g class="stars">${P.map((p) => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${(1.4 + p.m * 1.3).toFixed(2)}"/>`).join('')}</g>
  </svg>`;
}

// Ragged top and bottom edges for a newspaper clipping, the same for a puzzle every time.
export function tornEdge(seed) {
  const r = rng(`${seed}:torn`), top = [], bottom = [];
  for (let i = 0; i <= 25; i++) {
    top.push(`${i * 4}% ${(r() * 1.8).toFixed(2)}%`);
    bottom.push(`${100 - i * 4}% ${(100 - r() * 1.8).toFixed(2)}%`);
  }
  return `polygon(${[...top, ...bottom].join(',')})`;
}

export function constellationName(answer, hinted) {
  const name = answer[0] + answer.slice(1).toLowerCase();
  return `${name} ${hinted ? 'Minor' : 'Major'}`;
}

export function createSky(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, dpr = 1, stars = [], shooting = null, nextShoot = 0, raf = 0, running = false;
  let scroll = 0, saved = [], solvedList = []; // saved: [{pts, edges, x, y, s}] constellations drawn into the sky

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const r = rng('crossmin-sky');
    const count = Math.min(380, Math.round((w * h) / 2600));
    stars = Array.from({ length: count }, () => ({
      x: r() * w, y: r() * h * 1.6, rad: r() ** 3 * 1.4 + 0.25, a: 0.25 + r() * 0.75,
      tw: 0.4 + r() * 1.6, ph: r() * 6.28, depth: 0.05 + r() * 0.25,
      hue: r() < 0.12 ? '255,214,170' : r() < 0.2 ? '190,210,255' : '245,240,228',
    }));
    place();
    draw(performance.now());
  }

  // Patches of sky for constellations, one each so they never overlap, kept clear of the text where there's room.
  function skySlots() {
    const cell = 150, out = [];
    const fill = (x0, x1, y0, y1) => {
      const cols = Math.floor((x1 - x0) / cell), rows = Math.floor((y1 - y0) / cell);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: x0 + ((c + 0.5) * (x1 - x0)) / cols, y: y0 + (r + 0.5) * cell });
    };
    const side = (w - 720) / 2; // room beside the 680px front page
    // Only in the margins beside the page. On phones there are none, and a constellation behind the text reads as
    // a glitch, so the sky stays plain stars there; the almanac on the front page shows every constellation anyway.
    if (side - 8 < cell) return [];
    fill(8, side, 110, h - 20); fill(w - side, w - 8, 110, h - 20);
    out.sort((a, b) => a.y - b.y || a.x - b.x);
    return out.slice(0, 12);
  }

  // Your most recently solved constellations hang in the sky; the almanac keeps every one.
  function place() {
    const slots = skySlots();
    saved = solvedList.slice(0, slots.length).map(({ id, pts, edges, name, n }, i) => {
      const r = rng(id), { x, y } = slots[i];
      const s = 70 + r() * 40; // up to 110px, leaving room for the name underneath
      return { pts, edges, name, n, s, x: x + (r() - 0.5) * 16, y: y - 10 + (r() - 0.5) * 12 };
    });
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const glow = 0.75 + scroll * 0.25;
    for (const s of stars) {
      const y = ((s.y - scroll * h * s.depth * 2) % (h * 1.6) + h * 1.6) % (h * 1.6);
      if (y > h + 4) continue;
      const tw = reduce.matches ? 1 : 0.72 + 0.28 * Math.sin(t / 1000 * s.tw + s.ph);
      ctx.fillStyle = `rgba(${s.hue},${s.a * tw * glow})`;
      ctx.beginPath(); ctx.arc(s.x, y, s.rad, 0, 6.283); ctx.fill();
    }
    for (const c of saved) drawConst(c, t);
    if (shooting) {
      const p = (t - shooting.t0) / shooting.dur;
      if (p >= 1) shooting = null;
      else {
        const x = shooting.x + shooting.dx * p, y = shooting.y + shooting.dy * p;
        const g = ctx.createLinearGradient(x, y, x - shooting.dx * 0.18, y - shooting.dy * 0.18);
        g.addColorStop(0, `rgba(255,244,220,${0.9 * Math.sin(p * Math.PI)})`); g.addColorStop(1, 'rgba(255,244,220,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - shooting.dx * 0.18, y - shooting.dy * 0.18); ctx.stroke();
      }
    } else if (t > nextShoot && !reduce.matches) {
      if (nextShoot) shooting = { t0: t, dur: 900, x: Math.random() * w * 0.8 + w * 0.1, y: Math.random() * h * 0.35, dx: (Math.random() < 0.5 ? -1 : 1) * w * 0.35, dy: h * 0.22 };
      nextShoot = t + 9000 + Math.random() * 16000;
    }
  }

  function drawConst(c, t) {
    const y0 = c.y - scroll * h * 0.12;
    if (y0 < -c.s || y0 > h + c.s) return;
    const P = c.pts.map((p) => ({ x: c.x + (p.x / c.n - 0.5) * c.s, y: y0 + (p.y / c.n - 0.5) * c.s, m: p.m }));
    ctx.strokeStyle = 'rgba(242,196,109,0.18)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (const [a, b] of c.edges) { ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[b].x, P[b].y); }
    ctx.stroke();
    for (const p of P) {
      const tw = reduce.matches ? 1 : 0.8 + 0.2 * Math.sin(t / 700 + p.x);
      ctx.fillStyle = `rgba(255,236,196,${0.7 * tw})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 1 + p.m, 0, 6.283); ctx.fill();
    }
    ctx.font = 'italic 500 11px "Libre Franklin", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(242,196,109,0.32)';
    ctx.fillText(c.name, c.x - c.s / 2, y0 + c.s / 2 + 14);
  }

  function loop(t) {
    draw(t);
    raf = running ? requestAnimationFrame(loop) : 0;
  }

  const api = {
    start() { if (!running && !document.hidden) { running = !reduce.matches; raf = requestAnimationFrame(loop); } },
    stop() { running = false; cancelAnimationFrame(raf); },
    setScroll(v) { scroll = v; if (!running) draw(performance.now()); },
    // list: solved constellations, most recent first.
    setSaved(list) {
      solvedList = list;
      place();
      if (!running) draw(performance.now());
    },
  };
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => (document.hidden ? api.stop() : api.start()));
  resize();
  return api;
}

// The solve moment at night: stars rise over the grid and the constellation draws itself.
export function celebrate(gridEl, puzzle, name) {
  if (reduce.matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'const-canvas';
  gridEl.append(canvas);
  const box = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = box.width * dpr; canvas.height = box.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const { pts, edges } = starPoints(puzzle);
  // The canvas overhangs the grid by 12% on each side; criss-cross grids can be wider than tall.
  const padX = box.width * (0.12 / 1.24), padY = box.height * (0.12 / 1.24);
  const cellW = (box.width - 2 * padX) / puzzle.w, cellH = (box.height - 2 * padY) / puzzle.h;
  const P = pts.map((p) => ({ x: padX + p.x * cellW, y: padY + p.y * cellH, m: p.m }));
  const t0 = performance.now();
  const frame = (t) => {
    const k = (t - t0) / 1000;
    ctx.clearRect(0, 0, box.width, box.height);
    // 1) stars flare in, 2) lines draw edge by edge, 3) everything settles and fades.
    const fade = k > 3.2 ? Math.max(0, 1 - (k - 3.2) / 1.2) : 1;
    edges.forEach(([a, b], e) => {
      const p = Math.min(1, Math.max(0, (k - 0.5 - e * 0.18) / 0.35));
      if (!p) return;
      ctx.strokeStyle = `rgba(242,196,109,${0.85 * fade})`; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(242,196,109,0.8)'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[a].x + (P[b].x - P[a].x) * p, P[a].y + (P[b].y - P[a].y) * p); ctx.stroke();
    });
    P.forEach((p, i) => {
      const s = Math.min(1, Math.max(0, (k - i * 0.06) / 0.4));
      const flare = 1 + 2.5 * Math.max(0, 1 - Math.abs(k - 0.35 - i * 0.06) * 4);
      ctx.shadowBlur = 14 * fade; ctx.shadowColor = 'rgba(255,236,196,0.95)';
      ctx.fillStyle = `rgba(255,244,220,${s * fade})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, (2 + p.m * 1.6) * flare * s, 0, 6.283); ctx.fill();
    });
    if (fade > 0) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
  canvas.setAttribute('aria-label', `New constellation: ${name}`);
}
