/**
 * 1789 — Generative Design Studio
 * Grid-based visual identity generator
 * Inspired by Martin Lorenz flexible visual systems & Processing
 */

// ─── STATE ────────────────────────────────────────────

const state = {
  canvasW: 1080,
  canvasH: 1080,
  cols: 4,
  rows: 4,
  gap: 0,
  padding: 0,
  seed: 1789,
  seedLocked: false,
  showGrid: false,
  bgColor: '#F2F2F2',

  // shapes
  enabledShapes: ['circle', 'halfCircle', 'quarterCircle', 'rectangle', 'triangle', 'diagonal', 'arc', 'empty'],
  emptyWeight: 25,
  shapeScale: 100,

  // colors
  palette: [
    '#F44D0B',  // terra
    '#1A1714',  // ink
    '#0D0B0A',  // black
    '#F2F2F2',  // bg light
    '#B8CC8A',  // sage
    '#50E3A4',  // mint accent
  ],

  // images
  images: [],
  imageProb: 30,
  grayscale: true,
  imageOverlap: false,

  // composition
  allowSpan: false,
  mirrorX: false,
  mirrorY: false,

  // internal
  grid: [],
  pg: null,  // offscreen graphics for export
};

const palettes = {
  brand: ['#F44D0B', '#1A1714', '#0D0B0A', '#F2F2F2', '#B8CC8A', '#FFFFFF'],
  mono: ['#0D0B0A', '#1A1714', '#6B6560', '#A39E99', '#D6CFC6', '#F2F2F2', '#FFFFFF'],
  warm: ['#F44D0B', '#C13A06', '#D4522A', '#1A1714', '#F2F2F2', '#E3DDD5'],
  cool: ['#50E3A4', '#3BA87A', '#B8CC8A', '#1A1714', '#F2F2F2', '#FFFFFF'],
  mint: ['#50E3A4', '#3BA87A', '#1A1714', '#0D0B0A', '#F2F2F2', '#FFFFFF'],
};

let p5Instance;

// ─── SEEDED RANDOM ────────────────────────────────────

class SeededRandom {
  constructor(seed) {
    this.seed = seed;
  }
  next() {
    this.seed = (this.seed * 16807 + 0) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }
  int(min, max) {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
  pick(arr) {
    return arr[this.int(0, arr.length - 1)];
  }
  chance(pct) {
    return this.next() * 100 < pct;
  }
}

// ─── SHAPE DRAWING ────────────────────────────────────

function drawShape(pg, type, x, y, w, h, color, rng, scale) {
  const s = scale / 100;
  const sw = w * s;
  const sh = h * s;
  const ox = x + (w - sw) / 2;
  const oy = y + (h - sh) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rot = rng.int(0, 3) * (Math.PI / 2);

  pg.push();
  pg.translate(cx, cy);
  pg.rotate(rot);
  pg.translate(-cx, -cy);

  pg.fill(color);
  pg.noStroke();

  switch (type) {
    case 'circle':
      pg.ellipse(cx, cy, sw, sh);
      break;

    case 'halfCircle':
      pg.arc(cx, cy, sw, sh, 0, Math.PI, pg.CHORD);
      break;

    case 'quarterCircle':
      pg.arc(ox, oy, sw * 2, sh * 2, 0, Math.PI / 2, pg.PIE);
      break;

    case 'rectangle':
      pg.rect(ox, oy, sw, sh);
      break;

    case 'triangle':
      pg.triangle(
        ox, oy + sh,
        ox + sw / 2, oy,
        ox + sw, oy + sh
      );
      break;

    case 'diagonal':
      pg.triangle(ox, oy, ox + sw, oy, ox + sw, oy + sh);
      break;

    case 'arc': {
      const weight = Math.max(2, Math.min(sw, sh) * 0.2);
      pg.noFill();
      pg.stroke(color);
      pg.strokeWeight(weight);
      pg.strokeCap(pg.SQUARE);
      pg.arc(cx, cy, sw * 0.8, sh * 0.8, 0, Math.PI);
      pg.noStroke();
      break;
    }

    case 'cross': {
      const cw = sw * 0.25;
      pg.rect(cx - cw / 2, oy, cw, sh);
      pg.rect(ox, cy - cw / 2, sw, cw);
      break;
    }

    case 'diamond':
      pg.quad(
        cx, oy,
        ox + sw, cy,
        cx, oy + sh,
        ox, cy
      );
      break;

    default:
      break;
  }

  pg.pop();
}

// ─── GRID GENERATION ──────────────────────────────────

function generateGrid(rng) {
  const grid = [];
  const { cols, rows, enabledShapes, emptyWeight, palette, images, imageProb } = state;

  // Build weighted shape list
  const shapes = enabledShapes.filter(s => s !== 'empty');
  if (shapes.length === 0) shapes.push('rectangle');

  // Determine which cells to use for mirroring
  const effectiveCols = state.mirrorX ? Math.ceil(cols / 2) : cols;
  const effectiveRows = state.mirrorY ? Math.ceil(rows / 2) : rows;

  const baseGrid = [];

  for (let r = 0; r < effectiveRows; r++) {
    for (let c = 0; c < effectiveCols; c++) {
      const cell = { col: c, row: r, spanW: 1, spanH: 1 };

      // Decide: empty, image, or shape
      if (rng.chance(emptyWeight)) {
        cell.type = 'empty';
      } else if (images.length > 0 && rng.chance(imageProb)) {
        cell.type = 'image';
        cell.imageIndex = rng.int(0, images.length - 1);
        cell.hasOverlay = state.imageOverlap && rng.chance(40);
        if (cell.hasOverlay) {
          cell.overlayShape = rng.pick(shapes);
          cell.overlayColor = rng.pick(palette);
        }
      } else {
        cell.type = 'shape';
        cell.shape = rng.pick(shapes);
        cell.color = rng.pick(palette);
      }

      // Multi-cell span
      if (state.allowSpan && cell.type !== 'empty' && rng.chance(15)) {
        cell.spanW = rng.chance(50) ? 2 : 1;
        cell.spanH = rng.chance(50) ? 2 : 1;
        if (cell.spanW + c > effectiveCols) cell.spanW = 1;
        if (cell.spanH + r > effectiveRows) cell.spanH = 1;
      }

      baseGrid.push(cell);
    }
  }

  // Apply mirroring
  for (const cell of baseGrid) {
    grid.push({ ...cell });

    if (state.mirrorX && cell.col < cols - 1 - cell.col) {
      grid.push({
        ...cell,
        col: cols - 1 - cell.col,
      });
    }

    if (state.mirrorY && cell.row < rows - 1 - cell.row) {
      grid.push({
        ...cell,
        row: rows - 1 - cell.row,
      });
    }

    if (state.mirrorX && state.mirrorY &&
        cell.col < cols - 1 - cell.col &&
        cell.row < rows - 1 - cell.row) {
      grid.push({
        ...cell,
        col: cols - 1 - cell.col,
        row: rows - 1 - cell.row,
      });
    }
  }

  return grid;
}

// ─── RENDER ───────────────────────────────────────────

function renderToGraphics(pg, scaleFactor = 1) {
  const { cols, rows, gap, padding, grid, bgColor, showGrid, shapeScale, grayscale } = state;
  const rng = new SeededRandom(state.seed + 999); // separate RNG for render variations

  const w = pg.width;
  const h = pg.height;
  const pad = padding * scaleFactor;
  const g = gap * scaleFactor;

  const totalGapX = g * (cols - 1);
  const totalGapY = g * (rows - 1);
  const cellW = (w - 2 * pad - totalGapX) / cols;
  const cellH = (h - 2 * pad - totalGapY) / rows;

  pg.background(bgColor);

  // Draw cells
  for (const cell of grid) {
    const cx = pad + cell.col * (cellW + g);
    const cy = pad + cell.row * (cellH + g);
    const cw = cellW * cell.spanW + g * (cell.spanW - 1);
    const ch = cellH * cell.spanH + g * (cell.spanH - 1);

    if (cell.type === 'image' && state.images[cell.imageIndex]) {
      const img = state.images[cell.imageIndex];
      // Draw image to fill cell
      pg.push();
      pg.imageMode(pg.CORNER);

      if (grayscale) {
        pg.filter(pg.GRAY);
      }

      // Calculate cover fit
      const imgRatio = img.width / img.height;
      const cellRatio = cw / ch;
      let sx, sy, sw, sh;
      if (imgRatio > cellRatio) {
        sh = img.height;
        sw = img.height * cellRatio;
        sx = (img.width - sw) / 2;
        sy = 0;
      } else {
        sw = img.width;
        sh = img.width / cellRatio;
        sx = 0;
        sy = (img.height - sh) / 2;
      }

      // Use clip for clean edges
      pg.drawingContext.save();
      pg.drawingContext.beginPath();
      pg.drawingContext.rect(cx, cy, cw, ch);
      pg.drawingContext.clip();

      pg.image(img, cx, cy, cw, ch, sx, sy, sw, sh);

      if (grayscale) {
        // Apply grayscale via canvas filter
        const ctx = pg.drawingContext;
        const imageData = ctx.getImageData(cx, cy, cw, ch);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const gray = data[i] * 0.299 + data[i+1] * 0.587 + data[i+2] * 0.114;
          data[i] = gray;
          data[i+1] = gray;
          data[i+2] = gray;
        }
        ctx.putImageData(imageData, cx, cy);
      }

      pg.drawingContext.restore();

      // Overlay shape on image
      if (cell.hasOverlay) {
        drawShape(pg, cell.overlayShape, cx, cy, cw, ch, cell.overlayColor, rng, shapeScale);
      }

      pg.pop();
    } else if (cell.type === 'shape') {
      drawShape(pg, cell.shape, cx, cy, cw, ch, cell.color, rng, shapeScale);
    }
    // empty cells: nothing drawn
  }

  // Grid overlay
  if (showGrid) {
    pg.stroke(200, 100);
    pg.strokeWeight(1 * scaleFactor);
    pg.noFill();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gx = pad + c * (cellW + g);
        const gy = pad + r * (cellH + g);
        pg.rect(gx, gy, cellW, cellH);
      }
    }
  }
}

// ─── P5 SKETCH ────────────────────────────────────────

const sketch = (p) => {
  p5Instance = p;

  p.setup = () => {
    const canvas = p.createCanvas(state.canvasW, state.canvasH);
    canvas.parent('canvas-container');
    p.pixelDensity(1);
    p.noLoop();
    generate();
  };

  p.draw = () => {
    renderToGraphics(p);
    updateInfo();
  };
};

function generate() {
  const rng = new SeededRandom(state.seed);
  state.grid = generateGrid(rng);
  if (p5Instance) {
    p5Instance.resizeCanvas(state.canvasW, state.canvasH);
    p5Instance.redraw();
  }
}

function updateInfo() {
  const info = document.getElementById('canvas-info');
  info.textContent = `${state.canvasW}×${state.canvasH}px · ${state.cols}×${state.rows} grid · Seed: ${state.seed}`;
}

// ─── EXPORT ───────────────────────────────────────────

function exportPNG(multiplier = 1) {
  const w = state.canvasW * multiplier;
  const h = state.canvasH * multiplier;
  const pg = p5Instance.createGraphics(w, h);
  pg.pixelDensity(1);

  renderToGraphics(pg, multiplier);

  // Save
  const timestamp = new Date().toISOString().slice(0, 16).replace(/[:-]/g, '');
  pg.save(`1789_${state.canvasW}x${state.canvasH}_${multiplier}x_${state.seed}_${timestamp}.png`);
  pg.remove();
}

function exportSVG() {
  // Generate SVG manually from grid data
  const { cols, rows, gap, padding, grid, bgColor, canvasW, canvasH, shapeScale } = state;
  const rng = new SeededRandom(state.seed + 999);

  const pad = padding;
  const g = gap;
  const totalGapX = g * (cols - 1);
  const totalGapY = g * (rows - 1);
  const cellW = (canvasW - 2 * pad - totalGapX) / cols;
  const cellH = (canvasH - 2 * pad - totalGapY) / rows;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">`;
  svg += `<rect width="${canvasW}" height="${canvasH}" fill="${bgColor}"/>`;

  for (const cell of grid) {
    if (cell.type === 'empty' || cell.type === 'image') continue;

    const cx = pad + cell.col * (cellW + g);
    const cy = pad + cell.row * (cellH + g);
    const cw = cellW * cell.spanW + g * (cell.spanW - 1);
    const ch = cellH * cell.spanH + g * (cell.spanH - 1);
    const s = shapeScale / 100;
    const sw = cw * s;
    const sh = ch * s;
    const ox = cx + (cw - sw) / 2;
    const oy = cy + (ch - sh) / 2;
    const midX = cx + cw / 2;
    const midY = cy + ch / 2;
    const rot = rng.int(0, 3) * 90;
    const transform = rot ? ` transform="rotate(${rot} ${midX} ${midY})"` : '';

    switch (cell.shape) {
      case 'circle':
        svg += `<ellipse cx="${midX}" cy="${midY}" rx="${sw/2}" ry="${sh/2}" fill="${cell.color}"${transform}/>`;
        break;
      case 'rectangle':
        svg += `<rect x="${ox}" y="${oy}" width="${sw}" height="${sh}" fill="${cell.color}"${transform}/>`;
        break;
      case 'triangle':
        svg += `<polygon points="${ox},${oy+sh} ${ox+sw/2},${oy} ${ox+sw},${oy+sh}" fill="${cell.color}"${transform}/>`;
        break;
      case 'diagonal':
        svg += `<polygon points="${ox},${oy} ${ox+sw},${oy} ${ox+sw},${oy+sh}" fill="${cell.color}"${transform}/>`;
        break;
      case 'diamond':
        svg += `<polygon points="${midX},${oy} ${ox+sw},${midY} ${midX},${oy+sh} ${ox},${midY}" fill="${cell.color}"${transform}/>`;
        break;
      case 'cross': {
        const cWidth = sw * 0.25;
        svg += `<g${transform}><rect x="${midX-cWidth/2}" y="${oy}" width="${cWidth}" height="${sh}" fill="${cell.color}"/>`;
        svg += `<rect x="${ox}" y="${midY-cWidth/2}" width="${sw}" height="${cWidth}" fill="${cell.color}"/></g>`;
        break;
      }
      case 'halfCircle': {
        const r = sw / 2;
        svg += `<path d="M ${midX-r} ${midY} A ${r} ${sh/2} 0 0 1 ${midX+r} ${midY} Z" fill="${cell.color}"${transform}/>`;
        break;
      }
      case 'quarterCircle': {
        svg += `<path d="M ${ox} ${oy} L ${ox+sw*2} ${oy} A ${sw*2} ${sh*2} 0 0 1 ${ox} ${oy+sh*2} Z" fill="${cell.color}"${transform}/>`;
        break;
      }
      default:
        break;
    }
  }

  svg += '</svg>';

  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `1789_${canvasW}x${canvasH}_${state.seed}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── UI BINDINGS ──────────────────────────────────────

function initUI() {
  // Presets
  document.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.canvasW = parseInt(btn.dataset.w);
      state.canvasH = parseInt(btn.dataset.h);
      document.getElementById('canvasW').value = state.canvasW;
      document.getElementById('canvasH').value = state.canvasH;
      generate();
    });
  });

  // Canvas size inputs
  document.getElementById('canvasW').addEventListener('change', (e) => {
    state.canvasW = parseInt(e.target.value) || 1080;
    document.querySelectorAll('.preset').forEach(b => b.classList.remove('active'));
    generate();
  });
  document.getElementById('canvasH').addEventListener('change', (e) => {
    state.canvasH = parseInt(e.target.value) || 1080;
    document.querySelectorAll('.preset').forEach(b => b.classList.remove('active'));
    generate();
  });

  // Grid controls
  bindRangeControl('gridCols', 'gridColsVal', v => { state.cols = v; generate(); });
  bindRangeControl('gridRows', 'gridRowsVal', v => { state.rows = v; generate(); });
  bindRangeControl('gridGap', 'gridGapVal', v => { state.gap = v; generate(); });
  bindRangeControl('gridPadding', 'gridPaddingVal', v => { state.padding = v; generate(); });

  document.getElementById('showGrid').addEventListener('change', (e) => {
    state.showGrid = e.target.checked;
    p5Instance.redraw();
  });

  // Shape toggles
  document.querySelectorAll('#shapeToggles input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => {
      state.enabledShapes = Array.from(
        document.querySelectorAll('#shapeToggles input:checked')
      ).map(el => el.value);
      generate();
    });
  });

  bindRangeControl('emptyWeight', 'emptyWeightVal', v => { state.emptyWeight = v; generate(); });
  bindRangeControl('shapeScale', 'shapeScaleVal', v => { state.shapeScale = v; p5Instance.redraw(); });

  // Palette
  renderPalette();
  document.getElementById('addColorBtn').addEventListener('click', () => {
    const color = document.getElementById('addColor').value;
    state.palette.push(color);
    renderPalette();
    generate();
  });

  document.querySelectorAll('[data-palette]').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.palette;
      if (palettes[name]) {
        state.palette = [...palettes[name]];
        renderPalette();
        generate();
      }
    });
  });

  // Images
  const dropZone = document.getElementById('imageDropZone');
  const imageInput = document.getElementById('imageInput');

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
  });
  imageInput.addEventListener('change', (e) => handleFiles(e.target.files));

  bindRangeControl('imageProb', 'imageProbVal', v => { state.imageProb = v; generate(); });
  document.getElementById('grayscaleImages').addEventListener('change', (e) => {
    state.grayscale = e.target.checked;
    p5Instance.redraw();
  });
  document.getElementById('imageOverlap').addEventListener('change', (e) => {
    state.imageOverlap = e.target.checked;
    generate();
  });

  // Composition
  document.getElementById('allowSpan').addEventListener('change', (e) => {
    state.allowSpan = e.target.checked;
    generate();
  });
  document.getElementById('mirrorX').addEventListener('change', (e) => {
    state.mirrorX = e.target.checked;
    generate();
  });
  document.getElementById('mirrorY').addEventListener('change', (e) => {
    state.mirrorY = e.target.checked;
    generate();
  });
  document.getElementById('bgColor').addEventListener('change', (e) => {
    state.bgColor = e.target.value;
    p5Instance.redraw();
  });

  // Seed
  document.getElementById('seedInput').addEventListener('change', (e) => {
    state.seed = parseInt(e.target.value) || 0;
    generate();
  });
  document.getElementById('lockSeed').addEventListener('click', () => {
    state.seedLocked = !state.seedLocked;
    document.getElementById('lockSeed').textContent = state.seedLocked ? '🔒' : '🔓';
  });

  // Actions
  document.getElementById('randomize').addEventListener('click', randomize);
  document.getElementById('exportPNG').addEventListener('click', () => exportPNG(1));
  document.getElementById('export2x').addEventListener('click', () => exportPNG(2));
  document.getElementById('export4x').addEventListener('click', () => exportPNG(4));
  document.getElementById('exportSVG').addEventListener('click', exportSVG);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

    switch (e.key) {
      case ' ':
      case 'r':
        e.preventDefault();
        randomize();
        break;
      case 's':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          exportPNG(2);
        }
        break;
      case 'g':
        state.showGrid = !state.showGrid;
        document.getElementById('showGrid').checked = state.showGrid;
        p5Instance.redraw();
        break;
    }
  });
}

function randomize() {
  if (!state.seedLocked) {
    state.seed = Math.floor(Math.random() * 99999);
    document.getElementById('seedInput').value = state.seed;
  }
  generate();
}

function bindRangeControl(inputId, displayId, callback) {
  const input = document.getElementById(inputId);
  const display = document.getElementById(displayId);
  input.addEventListener('input', () => {
    const v = parseInt(input.value);
    display.textContent = v;
    callback(v);
  });
}

function renderPalette() {
  const container = document.getElementById('paletteSwatches');
  container.innerHTML = '';
  state.palette.forEach((color, i) => {
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.backgroundColor = color;

    const remove = document.createElement('span');
    remove.className = 'remove-swatch';
    remove.textContent = '×';
    remove.addEventListener('click', (e) => {
      e.stopPropagation();
      state.palette.splice(i, 1);
      renderPalette();
      generate();
    });

    swatch.appendChild(remove);
    container.appendChild(swatch);
  });
}

function handleFiles(files) {
  Array.from(files).forEach(file => {
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      p5Instance.loadImage(e.target.result, (img) => {
        state.images.push(img);
        renderThumbnails();
        generate();
      });
    };
    reader.readAsDataURL(file);
  });
}

function renderThumbnails() {
  const container = document.getElementById('imageThumbs');
  container.innerHTML = '';
  state.images.forEach((img, i) => {
    const thumb = document.createElement('div');
    thumb.className = 'thumb';

    // Create a small canvas thumbnail
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    const imgRatio = img.width / img.height;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (imgRatio > 1) {
      sw = img.height;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img.canvas || img.elt, sx, sy, sw, sh, 0, 0, 48, 48);

    const imgEl = document.createElement('img');
    imgEl.src = canvas.toDataURL();
    thumb.appendChild(imgEl);

    const remove = document.createElement('span');
    remove.className = 'remove-thumb';
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      state.images.splice(i, 1);
      renderThumbnails();
      generate();
    });
    thumb.appendChild(remove);

    container.appendChild(thumb);
  });
}

// ─── INIT ─────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  new p5(sketch);
  initUI();
});
