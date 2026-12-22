/**
 * Wind Lab — Scientific Data Visualizations (HTML5 Canvas)
 * Theme-aware 2D generalized performance heatmap with calibrated vernier axis ticks
 * and 1D response curves.
 */

import { ANGLE_MIN, ANGLE_MAX, LENGTH_MIN, LENGTH_MAX } from './aiModel.js';

function getThemePalette() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  return isDark
    ? {
        emptyBg: '#232325',
        border: 'rgba(237, 237, 237, 0.14)',
        grid: 'rgba(237, 237, 237, 0.08)',
        axisText: '#a1a1a6',
        titleText: '#ededed',
        tick: '#85858b',
        minorTick: 'rgba(237, 237, 237, 0.2)',
        angleDot: '#ededed',
        lengthDot: '#60a5fa',
        combinedDot: '#4cc38a',
        dotStroke: '#141415',
        angleCurve: '#4cc38a',
        angleFill: 'rgba(76, 195, 138, 0.14)',
        lengthCurve: '#60a5fa',
        lengthFill: 'rgba(96, 165, 250, 0.14)',
        boxStroke: 'rgba(237, 237, 237, 0.35)',
      }
    : {
        emptyBg: '#f1f0ec',
        border: 'rgba(23, 23, 23, 0.14)',
        grid: 'rgba(23, 23, 23, 0.08)',
        axisText: '#525252',
        titleText: '#171717',
        tick: '#737373',
        minorTick: 'rgba(23, 23, 23, 0.2)',
        angleDot: '#171717',
        lengthDot: '#1d4ed8',
        combinedDot: '#15803d',
        dotStroke: '#ffffff',
        angleCurve: '#15803d',
        angleFill: 'rgba(21, 128, 61, 0.12)',
        lengthCurve: '#1d4ed8',
        lengthFill: 'rgba(29, 78, 216, 0.12)',
        boxStroke: 'rgba(23, 23, 23, 0.35)',
      };
}

function valueToRGB(t, isDark) {
  const clamped = Math.max(0, Math.min(1, t));
  const stops = isDark
    ? [
        [0.0, [28, 28, 31]],
        [0.25, [30, 64, 110]],
        [0.52, [15, 118, 110]],
        [0.78, [22, 163, 74]],
        [1.0, [234, 179, 8]],
      ]
    : [
        [0.0, [236, 235, 229]],
        [0.24, [186, 214, 245]],
        [0.5, [94, 194, 172]],
        [0.76, [34, 158, 92]],
        [1.0, [217, 132, 16]],
      ];

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const u = (clamped - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + u * (c1[0] - c0[0])),
        Math.round(c0[1] + u * (c1[1] - c0[1])),
        Math.round(c0[2] + u * (c1[2] - c0[2])),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

export function drawHeatmap(canvas, model, unit, highlight = null) {
  if (!canvas) return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  const pal = getThemePalette();

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(300, Math.floor(rect.width || 560));
  const height = Math.max(260, Math.floor(rect.height || 320));

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const pad = { top: 12, right: 64, bottom: 44, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  canvas._plotGeom = { pad, plotW, plotH };

  if (!model || model.trials.length === 0) {
    ctx.fillStyle = pal.emptyBg;
    ctx.fillRect(pad.left, pad.top, plotW, plotH);
    ctx.strokeStyle = pal.border;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);
    ctx.setLineDash([]);
    ctx.fillStyle = pal.axisText;
    ctx.font = '400 13px IBM Plex Sans, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Enter class trials to generate the generalized performance map', pad.left + plotW / 2, pad.top + plotH / 2);
    ctx.restore();
    return;
  }

  const maxOut = Math.max(model.maxOutput || 1, 1);
  const cols = 72;
  const rows = 44;
  const cellW = plotW / cols;
  const cellH = plotH / rows;

  for (let c = 0; c < cols; c++) {
    const angle = ANGLE_MIN + ((c + 0.5) / cols) * (ANGLE_MAX - ANGLE_MIN);
    for (let r = 0; r < rows; r++) {
      const length = LENGTH_MAX - ((r + 0.5) / rows) * (LENGTH_MAX - LENGTH_MIN);
      const pred = model.predict(angle, length);
      const [R, G, B] = valueToRGB(pred.output / maxOut, isDark);
      ctx.fillStyle = `rgb(${R},${G},${B})`;
      ctx.fillRect(
        pad.left + c * cellW,
        pad.top + r * cellH,
        Math.ceil(cellW) + 0.5,
        Math.ceil(cellH) + 0.5
      );
    }
  }

  // Tested range outline
  if (model.bounds) {
    const x0 = pad.left + ((model.bounds.minAngle - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const x1 = pad.left + ((model.bounds.maxAngle - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const y0 = pad.top + ((LENGTH_MAX - model.bounds.maxLength) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    const y1 = pad.top + ((LENGTH_MAX - model.bounds.minLength) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    ctx.save();
    ctx.strokeStyle = pal.boxStroke;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x0, y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
    ctx.restore();
  }

  // Peak marker
  if (model.ready && model.optimum) {
    const ox = pad.left + ((model.optimum.angle - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const oy = pad.top + ((LENGTH_MAX - model.optimum.length) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    ctx.beginPath();
    ctx.arc(ox, oy, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#171717';
    ctx.stroke();
  }

  // Measured class trials
  for (const t of model.trials) {
    const px = pad.left + ((t.angle - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const py = pad.top + ((LENGTH_MAX - t.length) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fillStyle =
      t.type === 'angle' ? pal.angleDot : t.type === 'length' ? pal.lengthDot : pal.combinedDot;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.dotStroke;
    ctx.stroke();
  }

  // Hover reticle
  if (highlight) {
    const hx = pad.left + ((highlight.angle - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const hy = pad.top + ((LENGTH_MAX - highlight.length) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // Plot border
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad.left, pad.top, plotW, plotH);

  // X-axis calibrated vernier ticks (every 5° minor, every 15° major)
  ctx.font = '400 11px IBM Plex Mono, ui-monospace, monospace';
  ctx.textAlign = 'center';
  for (let a = 0; a <= 90; a += 5) {
    const x = pad.left + ((a - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * plotW;
    const isMajor = a % 15 === 0;
    ctx.beginPath();
    ctx.moveTo(x, pad.top + plotH);
    ctx.lineTo(x, pad.top + plotH + (isMajor ? 6 : 3));
    ctx.strokeStyle = isMajor ? pal.tick : pal.minorTick;
    ctx.stroke();
    if (isMajor) {
      ctx.fillStyle = pal.axisText;
      ctx.fillText(`${a}°`, x, pad.top + plotH + 19);
    }
  }
  ctx.fillStyle = pal.titleText;
  ctx.font = '500 12px IBM Plex Sans, -apple-system, sans-serif';
  ctx.fillText('Blade pitch angle (deg)', pad.left + plotW / 2, height - 6);

  // Y-axis calibrated vernier ticks (every 2.5 cm minor, every 5 cm major)
  ctx.font = '400 11px IBM Plex Mono, ui-monospace, monospace';
  ctx.textAlign = 'right';
  for (let l = 5; l <= 40; l += 2.5) {
    const y = pad.top + ((LENGTH_MAX - l) / (LENGTH_MAX - LENGTH_MIN)) * plotH;
    const isMajor = l % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(pad.left - (isMajor ? 6 : 3), y);
    ctx.lineTo(pad.left, y);
    ctx.strokeStyle = isMajor ? pal.tick : pal.minorTick;
    ctx.stroke();
    if (isMajor) {
      ctx.fillStyle = pal.axisText;
      ctx.fillText(`${l}`, pad.left - 9, y + 4);
    }
  }
  ctx.save();
  ctx.translate(14, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = pal.titleText;
  ctx.font = '500 12px IBM Plex Sans, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Blade length (cm)', 0, 0);
  ctx.restore();

  // Colorbar
  const barX = pad.left + plotW + 14;
  const barW = 10;
  for (let y = 0; y < plotH; y++) {
    const t = 1 - y / plotH;
    const [R, G, B] = valueToRGB(t, isDark);
    ctx.fillStyle = `rgb(${R},${G},${B})`;
    ctx.fillRect(barX, pad.top + y, barW, 1.5);
  }
  ctx.strokeStyle = pal.border;
  ctx.strokeRect(barX, pad.top, barW, plotH);

  ctx.fillStyle = pal.axisText;
  ctx.font = '400 10.5px IBM Plex Mono, ui-monospace, monospace';
  ctx.textAlign = 'left';
  const dec = unit === 'V' ? 2 : 0;
  ctx.fillText(`${maxOut.toFixed(dec)}`, barX + barW + 6, pad.top + 8);
  ctx.fillText(`${(maxOut / 2).toFixed(dec)}`, barX + barW + 6, pad.top + plotH / 2 + 3);
  ctx.fillText('0', barX + barW + 6, pad.top + plotH);
  ctx.fillText(unit, barX + barW + 6, pad.top + 22);

  ctx.restore();
}

export function drawSliceChart(canvas, model, mode, unit) {
  if (!canvas) return;
  const pal = getThemePalette();
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(240, Math.floor(rect.width || 320));
  const height = Math.max(160, Math.floor(rect.height || 184));

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const pad = { top: 20, right: 16, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (!model || model.trials.length === 0) {
    ctx.fillStyle = pal.axisText;
    ctx.font = '400 12px IBM Plex Sans, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No data yet', width / 2, height / 2);
    ctx.restore();
    return;
  }

  const fixedLength = model.bounds ? model.bounds.medianLength : 16;
  const fixedAngle = model.bounds ? model.bounds.medianAngle : 20;
  const isAngle = mode === 'angle';
  const minX = isAngle ? ANGLE_MIN : LENGTH_MIN;
  const maxX = isAngle ? ANGLE_MAX : LENGTH_MAX;

  const samples = [];
  let maxY = 1;
  const steps = 45;
  for (let i = 0; i <= steps; i++) {
    const xVal = minX + (i / steps) * (maxX - minX);
    const pred = isAngle
      ? model.predict(xVal, fixedLength)
      : model.predict(fixedAngle, xVal);
    samples.push({ x: xVal, y: pred.output });
    if (pred.output > maxY) maxY = pred.output;
  }

  const relevantTrials = model.trials.filter((t) =>
    isAngle ? Math.abs(t.length - fixedLength) <= 4 : Math.abs(t.angle - fixedAngle) <= 6
  );
  const displayTrials = relevantTrials.length > 0 ? relevantTrials : model.trials;
  for (const t of displayTrials) {
    if (t.output > maxY) maxY = t.output;
  }
  maxY *= 1.12;

  const toX = (v) => pad.left + ((v - minX) / (maxX - minX)) * plotW;
  const toY = (v) => pad.top + plotH - (v / maxY) * plotH;

  // Grid lines
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const yVal = (i / 3) * maxY;
    const y = toY(yVal);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();

    ctx.fillStyle = pal.axisText;
    ctx.font = '400 10.5px IBM Plex Mono, ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(yVal.toFixed(unit === 'V' ? 2 : 0), pad.left - 6, y + 3);
  }

  // Area fill
  ctx.beginPath();
  ctx.moveTo(toX(samples[0].x), toY(0));
  for (const pt of samples) {
    ctx.lineTo(toX(pt.x), toY(pt.y));
  }
  ctx.lineTo(toX(samples[samples.length - 1].x), toY(0));
  ctx.closePath();
  ctx.fillStyle = isAngle ? pal.angleFill : pal.lengthFill;
  ctx.fill();

  // Curve
  ctx.beginPath();
  samples.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.y));
    else ctx.lineTo(toX(pt.x), toY(pt.y));
  });
  ctx.strokeStyle = isAngle ? pal.angleCurve : pal.lengthCurve;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Measured points
  for (const t of displayTrials) {
    const xVal = isAngle ? t.angle : t.length;
    ctx.beginPath();
    ctx.arc(toX(xVal), toY(t.output), 3.6, 0, Math.PI * 2);
    ctx.fillStyle = pal.angleDot;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = pal.dotStroke;
    ctx.stroke();
  }

  // X ticks
  ctx.fillStyle = pal.axisText;
  ctx.font = '400 10.5px IBM Plex Mono, ui-monospace, monospace';
  ctx.textAlign = 'center';
  const xTicks = isAngle ? [0, 30, 60, 90] : [5, 15, 25, 35, 40];
  for (const tick of xTicks) {
    ctx.fillText(isAngle ? `${tick}°` : `${tick}cm`, toX(tick), pad.top + plotH + 16);
  }

  ctx.fillStyle = pal.axisText;
  ctx.font = '400 11px IBM Plex Mono, ui-monospace, monospace';
  ctx.textAlign = 'left';
  const note = isAngle
    ? `At L = ${fixedLength.toFixed(0)} cm (${unit})`
    : `At θ = ${fixedAngle.toFixed(0)}° (${unit})`;
  ctx.fillText(note, pad.left, 12);

  ctx.restore();
}
