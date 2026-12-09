/* FORM / TONE — an original, decorative contour field.
   The terrain is a graphic interpretation, not measured geography or sound data.
   Canvas 2D, no dependencies, no scroll interception, no perpetual render loop. */

const CONTOUR_ORIGIN = -0.48;
const CONTOUR_STEP = 0.032;
const CONTOUR_COUNT = 72;
const EDGE_PAIRS = [
  [], [3, 0], [0, 1], [3, 1], [1, 2], [], [0, 2], [3, 2],
  [2, 3], [0, 2], [], [1, 2], [1, 3], [0, 1], [3, 0], []
];
const SADDLE_A = [3, 0, 1, 2];
const SADDLE_B = [0, 1, 2, 3];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function elevation(nx, ny, variation) {
  const phase = variation * 0.48;
  const x = nx + 0.026 * Math.sin(ny * 7.3 + phase);
  const y = ny + 0.024 * Math.sin(nx * 5.6 - phase * 0.4);
  const hill = (cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
  return 0.91 * hill(0.77 + variation * 0.012, 0.29, 0.28, 0.32)
    + 0.39 * hill(1.04, 0.06 + variation * 0.014, 0.37, 0.30)
    + 0.27 * hill(0.43, 0.035, 0.18, 0.23)
    - 0.37 * hill(0.54, 0.48 - variation * 0.009, 0.16, 0.20)
    + 0.065 * Math.sin(x * 8.1 + y * 4.6 + phase * 0.13)
    + 0.039 * Math.cos(y * 13.4 - x * 5.3)
    + 0.024 * Math.sin(x * 17.7 + y * 8.9);
}

function makeGrid(width, height) {
  const cell = Math.max(9, Math.sqrt(width * height / 6700));
  const columns = Math.max(12, Math.ceil(width / cell));
  const rows = Math.max(12, Math.ceil(height / cell));
  const count = (columns + 1) * (rows + 1);
  const x = Float32Array.from({length: columns + 1}, (_, i) => width * i / columns);
  const y = Float32Array.from({length: rows + 1}, (_, i) => height * i / rows);
  const presets = [0, 1, 2].map(variation => {
    const values = new Float32Array(count);
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        values[row * (columns + 1) + column] = elevation(column / columns, row / rows, variation);
      }
    }
    return values;
  });
  return {width, height, columns, rows, x, y, presets, values: new Float32Array(count), paths: Array.from({length: CONTOUR_COUNT}, () => [])};
}

function updateField(grid, variation, pointer) {
  const lower = Math.min(1, Math.floor(variation));
  const fraction = clamp(variation - lower, 0, 1);
  const first = grid.presets[lower];
  const second = grid.presets[lower + 1];
  const radius = Math.min(grid.width, grid.height) * 0.235;
  const radiusSquared = radius * radius;
  const influence = pointer?.pull || 0;
  let index = 0;
  for (let row = 0; row <= grid.rows; row++) {
    const dy = influence ? grid.y[row] - pointer.y : 0;
    for (let column = 0; column <= grid.columns; column++, index++) {
      let height = first[index] + (second[index] - first[index]) * fraction;
      if (influence > 0.0005) {
        const dx = grid.x[column] - pointer.x;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < radiusSquared * 7) {
          height += 0.145 * influence * Math.exp(-distanceSquared / radiusSquared);
        }
      }
      grid.values[index] = height;
    }
  }
}

function traceContours(grid) {
  for (const path of grid.paths) path.length = 0;
  const stride = grid.columns + 1;
  const edgeX = new Float64Array(4);
  const edgeY = new Float64Array(4);
  for (let row = 0; row < grid.rows; row++) {
    const y0 = grid.y[row], y1 = grid.y[row + 1];
    for (let column = 0; column < grid.columns; column++) {
      const index = row * stride + column;
      const a = grid.values[index], b = grid.values[index + 1];
      const d = grid.values[index + stride], c = grid.values[index + stride + 1];
      const minimum = Math.min(a, b, c, d), maximum = Math.max(a, b, c, d);
      const start = Math.max(0, Math.ceil((minimum - CONTOUR_ORIGIN) / CONTOUR_STEP));
      const end = Math.min(CONTOUR_COUNT - 1, Math.floor((maximum - CONTOUR_ORIGIN) / CONTOUR_STEP));
      if (start > end) continue;
      const x0 = grid.x[column], x1 = grid.x[column + 1];
      for (let levelIndex = start; levelIndex <= end; levelIndex++) {
        const level = CONTOUR_ORIGIN + levelIndex * CONTOUR_STEP;
        const code = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
        if (!code || code === 15) continue;
        let pairs = EDGE_PAIRS[code];
        if (code === 5) pairs = (a + b + c + d) / 4 >= level ? SADDLE_B : SADDLE_A;
        if (code === 10) pairs = (a + b + c + d) / 4 >= level ? SADDLE_A : SADDLE_B;
        edgeX[0] = x0 + (x1 - x0) * (b === a ? 0.5 : (level - a) / (b - a));
        edgeY[0] = y0;
        edgeX[1] = x1;
        edgeY[1] = y0 + (y1 - y0) * (c === b ? 0.5 : (level - b) / (c - b));
        edgeX[2] = x0 + (x1 - x0) * (c === d ? 0.5 : (level - d) / (c - d));
        edgeY[2] = y1;
        edgeX[3] = x0;
        edgeY[3] = y0 + (y1 - y0) * (d === a ? 0.5 : (level - a) / (d - a));
        const path = grid.paths[levelIndex];
        for (let pair = 0; pair < pairs.length; pair += 2) {
          const from = pairs[pair], to = pairs[pair + 1];
          path.push(edgeX[from], edgeY[from], edgeX[to], edgeY[to]);
        }
      }
    }
  }
  return grid.paths;
}

/** Pure SVG fallback generation. Also usable without a DOM during packaging. */
export function createTerrainFallback(width = 1440, height = 900) {
  const grid = makeGrid(width, height);
  updateField(grid, 0, null);
  const paths = traceContours(grid).map((points, index) => {
    if (!points.length) return '';
    let d = '';
    for (let i = 0; i < points.length; i += 4) d += `M${points[i].toFixed(2)} ${points[i + 1].toFixed(2)}L${points[i + 2].toFixed(2)} ${points[i + 3].toFixed(2)}`;
    return `<path d="${d}" stroke-width="${index % 5 ? 0.68 : 1.04}" opacity="${index % 5 ? 0.39 : 0.63}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="none"><defs><linearGradient id="terrain-x"><stop stop-color="white" stop-opacity=".035"/><stop offset=".28" stop-color="white" stop-opacity=".08"/><stop offset=".53" stop-color="white" stop-opacity=".6"/><stop offset=".8" stop-color="white" stop-opacity="1"/></linearGradient><linearGradient id="terrain-y" x2="0" y2="1"><stop stop-color="white" stop-opacity=".75"/><stop offset=".18" stop-color="white"/><stop offset=".34" stop-color="white" stop-opacity=".9"/><stop offset=".5" stop-color="white" stop-opacity=".25"/><stop offset=".65" stop-color="white" stop-opacity=".03"/><stop offset=".8" stop-color="white" stop-opacity="0"/></linearGradient><mask id="terrain-mask-x"><rect width="${width}" height="${height}" fill="url(#terrain-x)"/></mask><mask id="terrain-mask-y"><rect width="${width}" height="${height}" fill="url(#terrain-y)"/></mask></defs><g mask="url(#terrain-mask-x)"><g mask="url(#terrain-mask-y)" stroke="#1d1e20">${paths}</g></g></svg>`;
}

function startTerrain(canvas, hero, media) {
  let context;
  try { context = canvas.getContext('2d', {alpha: true, desynchronized: true}); } catch (_) { /* Use the static vector fallback. */ }
  canvas.style.pointerEvents = 'none';
  canvas.setAttribute('aria-hidden', 'true');
  function showFallback() {
    canvas.style.backgroundImage = `url("${new URL('./terrain-fallback.svg', import.meta.url).href}")`;
    canvas.style.backgroundSize = '100% 100%';
    canvas.style.backgroundRepeat = 'no-repeat';
    canvas.dataset.terrainRenderer = 'svg';
    canvas.classList.add('is-ready');
    hero.classList.add('has-terrain');
  }
  if (!context) { showFallback(); return; }

  let width = 0, height = 0, scale = 1, grid;
  let horizontalMask, verticalMask;
  let frame = 0, resizeFrame = 0, lastDraw = 0;
  let visible = true;
  let renderingFailed = false;
  let geometryDirty = true;
  let variation = 0, targetVariation = 0;
  let pointerHasEntered = false;
  let lastWidth = 0, lastHeight = 0;
  const pointer = {x: 0, y: 0, targetX: 0, targetY: 0, pull: 0, targetPull: 0};
  const interactive = () => !media.reduced.matches && media.fine.matches && window.innerWidth >= 820;

  function cancelFrame() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastDraw = 0;
  }
  function createMasks() {
    horizontalMask = context.createLinearGradient(0, 0, width, 0);
    if (width < 700) {
      horizontalMask.addColorStop(0, 'rgba(255,255,255,.22)');
      horizontalMask.addColorStop(0.35, 'rgba(255,255,255,.6)');
      horizontalMask.addColorStop(1, 'white');
    } else {
      horizontalMask.addColorStop(0, 'rgba(255,255,255,.035)');
      horizontalMask.addColorStop(0.28, 'rgba(255,255,255,.08)');
      horizontalMask.addColorStop(0.53, 'rgba(255,255,255,.6)');
      horizontalMask.addColorStop(0.8, 'white');
    }
    const canvasBounds = canvas.getBoundingClientRect();
    const instrumentBounds = hero.querySelector('.hero-art')?.getBoundingClientRect();
    const instrumentTop = instrumentBounds ? (instrumentBounds.top - canvasBounds.top) / height : 0.55;
    const quietStart = clamp(instrumentTop - 0.06, 0.35, 0.62);
    const quietEnd = clamp(instrumentTop + 0.08, quietStart + 0.12, 0.84);
    verticalMask = context.createLinearGradient(0, 0, 0, height);
    verticalMask.addColorStop(0, 'rgba(255,255,255,.75)');
    verticalMask.addColorStop(0.18, 'white');
    verticalMask.addColorStop(quietStart - 0.07, 'rgba(255,255,255,.9)');
    verticalMask.addColorStop(quietStart, 'rgba(255,255,255,.34)');
    verticalMask.addColorStop(quietEnd, 'rgba(255,255,255,.04)');
    verticalMask.addColorStop(Math.min(quietEnd + 0.12, 0.98), 'rgba(255,255,255,0)');
    verticalMask.addColorStop(1, 'rgba(255,255,255,0)');
  }
  function resize() {
    resizeFrame = 0;
    const bounds = canvas.getBoundingClientRect();
    const nextWidth = Math.round(bounds.width || hero.clientWidth);
    const nextHeight = Math.round(bounds.height || hero.clientHeight);
    if (nextWidth < 1 || nextHeight < 1) return;
    if (Math.abs(nextWidth - lastWidth) < 2 && Math.abs(nextHeight - lastHeight) < 2 && grid) return;
    lastWidth = width = nextWidth;
    lastHeight = height = nextHeight;
    scale = Math.min(window.devicePixelRatio || 1, interactive() ? 1.35 : 1, Math.sqrt(2200000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.setTransform(scale, 0, 0, scale, 0, 0);
    createMasks();
    grid = makeGrid(width, height);
    pointer.x = pointer.targetX = width * 0.73;
    pointer.y = pointer.targetY = height * 0.30;
    pointer.pull = pointer.targetPull = 0;
    pointerHasEntered = false;
    geometryDirty = true;
    if (!interactive()) variation = targetVariation;
    wake();
  }
  function queueResize() {
    if (!resizeFrame) resizeFrame = requestAnimationFrame(resize);
  }
  function linePaint(major) {
    const alpha = major ? 0.63 : 0.39;
    const normal = `rgba(29,30,32,${alpha})`;
    if (pointer.pull < 0.006) return normal;
    const reach = Math.min(width, height) * 0.33;
    const paint = context.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, reach);
    const amount = clamp(pointer.pull * 0.88, 0, 1);
    const r = Math.round(29 + (47 - 29) * amount);
    const g = Math.round(30 + (91 - 30) * amount);
    const b = Math.round(32 + (255 - 32) * amount);
    paint.addColorStop(0, `rgba(${r},${g},${b},${Math.min(0.8, alpha + 0.13 * amount)})`);
    paint.addColorStop(0.3, `rgba(${r},${g},${b},${alpha})`);
    paint.addColorStop(1, normal);
    return paint;
  }
  function draw() {
    if (!grid) return;
    updateField(grid, variation, pointer);
    const paths = traceContours(grid);
    context.clearRect(0, 0, width, height);
    context.save();
    context.globalCompositeOperation = 'source-over';
    context.lineCap = 'butt';
    context.lineJoin = 'round';
    const minor = linePaint(false), major = linePaint(true);
    for (let level = 0; level < paths.length; level++) {
      const points = paths[level];
      if (!points.length) continue;
      context.strokeStyle = level % 5 ? minor : major;
      context.lineWidth = level % 5 ? 0.68 : 1.04;
      context.beginPath();
      for (let i = 0; i < points.length; i += 4) {
        context.moveTo(points[i], points[i + 1]);
        context.lineTo(points[i + 2], points[i + 3]);
      }
      context.stroke();
    }
    context.globalCompositeOperation = 'destination-in';
    context.fillStyle = horizontalMask;
    context.fillRect(0, 0, width, height);
    context.fillStyle = verticalMask;
    context.fillRect(0, 0, width, height);
    context.restore();
    geometryDirty = false;
    canvas.dataset.terrainRenderer = 'canvas';
    canvas.classList.add('is-ready');
    hero.classList.add('has-terrain');
  }
  function tick(now) {
    frame = 0;
    if (!visible || document.hidden || !grid) return;
    if (lastDraw && now - lastDraw < 30) { frame = requestAnimationFrame(tick); return; }
    const delta = lastDraw ? Math.min(70, now - lastDraw) : 34;
    lastDraw = now;
    if (interactive()) {
      const travel = 1 - Math.exp(-delta / 115);
      const ease = 1 - Math.exp(-delta / 230);
      pointer.x += (pointer.targetX - pointer.x) * travel;
      pointer.y += (pointer.targetY - pointer.y) * travel;
      pointer.pull += (pointer.targetPull - pointer.pull) * ease;
      variation += (targetVariation - variation) * (1 - Math.exp(-delta / 300));
    } else {
      pointer.pull = pointer.targetPull = 0;
      variation = targetVariation;
    }
    const moving = interactive() && (
      Math.abs(pointer.targetX - pointer.x) > 0.18 ||
      Math.abs(pointer.targetY - pointer.y) > 0.18 ||
      Math.abs(pointer.targetPull - pointer.pull) > 0.0015 ||
      Math.abs(targetVariation - variation) > 0.001
    );
    if (!moving) {
      pointer.x = pointer.targetX;
      pointer.y = pointer.targetY;
      pointer.pull = pointer.targetPull;
      variation = targetVariation;
    }
    try { draw(); } catch (_) {
      renderingFailed = true;
      cancelFrame();
      canvas.width = canvas.height = 1;
      showFallback();
      return;
    }
    if (moving) frame = requestAnimationFrame(tick);
    else lastDraw = 0;
  }
  function wake() {
    if (frame || !visible || document.hidden || renderingFailed) return;
    frame = requestAnimationFrame(tick);
  }
  function movePointer(event) {
    if (!interactive() || event.pointerType === 'touch') return;
    const bounds = canvas.getBoundingClientRect();
    pointer.targetX = clamp(event.clientX - bounds.left, 0, width);
    pointer.targetY = clamp(event.clientY - bounds.top, 0, height);
    if (!pointerHasEntered) {
      pointer.x = pointer.targetX;
      pointer.y = pointer.targetY;
      pointerHasEntered = true;
    }
    pointer.targetPull = 1;
    wake();
  }
  function releasePointer() {
    if (!pointer.targetPull && !pointer.pull) return;
    pointer.targetPull = 0;
    wake();
  }
  hero.addEventListener('pointermove', movePointer, {passive: true});
  hero.addEventListener('pointerleave', releasePointer, {passive: true});
  hero.addEventListener('focusout', () => {
    if (!hero.matches(':hover')) releasePointer();
  });
  window.addEventListener('blur', releasePointer);
  hero.addEventListener('click', event => {
    const shape = event.target.closest?.('[data-hero-frequency]');
    if (!shape) return;
    const frequency = Number(shape.dataset.heroFrequency);
    if (![180, 360, 540].includes(frequency)) return;
    targetVariation = frequency / 180 - 1;
    geometryDirty = true;
    wake();
  });
  const onPreference = () => {
    pointer.pull = pointer.targetPull = 0;
    pointerHasEntered = false;
    lastWidth = 0;
    queueResize();
  };
  media.reduced.addEventListener?.('change', onPreference);
  media.fine.addEventListener?.('change', onPreference);
  if ('ResizeObserver' in window) new ResizeObserver(queueResize).observe(hero);
  else window.addEventListener('resize', queueResize, {passive: true});
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) cancelFrame();
      else if (geometryDirty || pointer.pull || Math.abs(targetVariation - variation) > 0.001) wake();
    }, {threshold: 0});
    observer.observe(hero);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pointer.targetPull = 0;
      cancelFrame();
    } else wake();
  });
  window.addEventListener('pagehide', cancelFrame);
  window.addEventListener('pageshow', () => { queueResize(); wake(); });
  try { resize(); } catch (_) { cancelFrame(); showFallback(); }
}

function startScrollDetails(media) {
  const revealCandidates = [...document.querySelectorAll('[data-reveal],.section-heading,.section-copy > h2,.source-film')];
  const candidateSet = new Set(revealCandidates);
  const reveals = revealCandidates.filter(element => {
    if (element.matches('.hero-shape,.shape-canvas,[data-hero-frequency],[data-fill-lines]')) return false;
    let parent = element.parentElement;
    while (parent) { if (candidateSet.has(parent)) return false; parent = parent.parentElement; }
    return true;
  });
  const fills = [...document.querySelectorAll('[data-fill-lines]')];
  const fillLines = new Map(fills.map(element => {
    const lines = [...element.children].filter(child => child.tagName === 'SPAN');
    return [element, lines.length ? lines : [element]];
  }));
  const supportsTextFill = typeof CSS !== 'undefined' && (
    CSS.supports('background-clip', 'text') || CSS.supports('-webkit-background-clip', 'text')
  ) && CSS.supports('-webkit-text-stroke', '1px black');
  const liveFills = new Set();
  const revealAnimations = new Set();
  let fillFrame = 0;

  function setFill(element, progress) {
    element.style.setProperty('--fill', progress.toFixed(4));
    element.style.setProperty('--fill-progress', `${(progress * 100).toFixed(2)}%`);
  }
  function configureFill() {
    for (const element of fills) {
      const enabled = supportsTextFill && !media.reduced.matches && 'IntersectionObserver' in window;
      element.classList.toggle('fill-active', enabled);
      setFill(element, 1);
      for (const line of fillLines.get(element)) setFill(line, 1);
    }
  }

  function reveal(element) {
    element.dataset.revealed = 'true';
    if (media.reduced.matches || typeof element.animate !== 'function') return;
    const lines = element.dataset.reveal === 'lines' ? [...element.querySelectorAll(':scope > [data-line]')] : [];
    (lines.length ? lines : [element]).forEach((line, index) => {
      const animation = line.animate([
        {opacity: 0.38, transform: 'translate3d(0,14px,0)'},
        {opacity: 1, transform: 'translate3d(0,0,0)'}
      ], {duration: 760, delay: Math.min(index * 70, 280), easing: 'cubic-bezier(.2,.7,.2,1)'});
      revealAnimations.add(animation);
      animation.finished.then(() => revealAnimations.delete(animation), () => revealAnimations.delete(animation));
    });
  }
  function updateFills() {
    fillFrame = 0;
    if (document.hidden) return;
    const viewHeight = window.innerHeight;
    for (const element of liveFills) {
      const lines = fillLines.get(element);
      let total = 0;
      for (const line of lines) {
        const bounds = line.getBoundingClientRect();
        const progress = media.reduced.matches || !supportsTextFill ? 1 : clamp((viewHeight * 0.86 - bounds.top) / Math.max(100, viewHeight * 0.43), 0, 1);
        // Existing spans remain accessible text; their outlines remain visible.
        setFill(line, progress);
        total += progress;
      }
      setFill(element, total / lines.length);
    }
  }
  function queueFill() { if (!fillFrame && liveFills.size && !document.hidden) fillFrame = requestAnimationFrame(updateFills); }

  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        reveal(entry.target);
        revealObserver.unobserve(entry.target);
      }
    }, {rootMargin: '0px 0px -8% 0px', threshold: 0.04});
    reveals.forEach(element => revealObserver.observe(element));
    const fillObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) liveFills.add(entry.target);
        else liveFills.delete(entry.target);
      }
      queueFill();
    }, {rootMargin: '8% 0px 8% 0px'});
    fills.forEach(element => fillObserver.observe(element));
  } else {
    reveals.forEach(element => { element.dataset.revealed = 'true'; });
  }
  configureFill();
  if (fills.length) {
    window.addEventListener('scroll', queueFill, {passive: true});
    window.addEventListener('resize', queueFill, {passive: true});
  }
  document.addEventListener('visibilitychange', () => {
    for (const animation of revealAnimations) {
      if (document.hidden) animation.pause();
      else animation.play();
    }
    if (document.hidden && fillFrame) { cancelAnimationFrame(fillFrame); fillFrame = 0; }
    else queueFill();
  });
  media.reduced.addEventListener?.('change', () => {
    if (media.reduced.matches) {
      for (const animation of revealAnimations) animation.finish();
    }
    configureFill();
    queueFill();
  });
}

function init() {
  const media = {reduced: matchMedia('(prefers-reduced-motion: reduce)'), fine: matchMedia('(pointer: fine)')};
  const canvas = document.getElementById('terrain-canvas');
  const hero = canvas?.closest('#top');
  if (canvas && hero) startTerrain(canvas, hero, media);
  startScrollDetails(media);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
  else init();
}
