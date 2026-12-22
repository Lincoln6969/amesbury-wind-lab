/**
 * Wind Lab — Interactive Wind Turbine SVG Visual & Protractor Pitch Section
 * Scales blade length, updates pitch foreshortening + calibrated 90° protractor,
 * and spins proportionally to predicted output.
 */

function bladePath(bladePx, pitchAngle) {
  const pitchRad = (pitchAngle * Math.PI) / 180;
  const widthScale = 0.42 + 0.85 * Math.sin(pitchRad);

  const midW = 11.5 * widthScale;
  const rootW = 5.6 * widthScale;
  const tipW = 2.2 * widthScale;
  return `M ${-rootW}, -12 C ${-midW}, ${-bladePx * 0.32} ${-midW * 0.82}, ${-bladePx * 0.72} ${-tipW}, ${-bladePx} Q 0, ${-bladePx - 3} ${tipW}, ${-bladePx} C ${midW * 0.45}, ${-bladePx * 0.7} ${midW * 0.55}, ${-bladePx * 0.28} ${rootW}, -12 Z`;
}

function getSvgTheme() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  return isDark
    ? {
        bg: '#141415',
        ground: '#1e1e21',
        grid: 'rgba(237, 237, 237, 0.08)',
        tick: 'rgba(237, 237, 237, 0.26)',
        wind: '#60a5fa',
        towerLeft: '#3a3a3f',
        towerMid: '#525259',
        towerRight: '#2b2b30',
        towerStroke: 'rgba(237, 237, 237, 0.16)',
        base: '#3a3a3f',
        nacelle: '#2e2e33',
        hub: '#ededed',
        hubStroke: '#141415',
        dimLine: '#85858b',
        pillBg: '#19191b',
        pillStroke: 'rgba(237, 237, 237, 0.14)',
        text: '#ededed',
        muted: '#a1a1a6',
        miniBg: '#19191b',
        miniTower: '#3a3a3f',
      }
    : {
        bg: '#f6f5f2',
        ground: '#eae8e2',
        grid: 'rgba(23, 23, 23, 0.08)',
        tick: 'rgba(23, 23, 23, 0.26)',
        wind: '#1d4ed8',
        towerLeft: '#d4d2cb',
        towerMid: '#f6f5f2',
        towerRight: '#a8a69e',
        towerStroke: 'rgba(23, 23, 23, 0.14)',
        base: '#737373',
        nacelle: '#525252',
        hub: '#171717',
        hubStroke: '#ffffff',
        dimLine: '#737373',
        pillBg: '#ffffff',
        pillStroke: 'rgba(23, 23, 23, 0.14)',
        text: '#171717',
        muted: '#525252',
        miniBg: '#f6f5f2',
        miniTower: '#c8c6be',
      };
}

/**
 * Build calibrated 90° protractor ticks (0° to 90° every 15°) for the pitch inset.
 */
function buildProtractorTicks(cx, cy, radius, strokeColor) {
  let out = '';
  for (let deg = 0; deg <= 90; deg += 15) {
    // 0° points straight up (-90° in SVG polar), 90° points right (0°)
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const r0 = radius - (isMajor ? 5 : 3);
    const x1 = cx + Math.cos(rad) * r0;
    const y1 = cy + Math.sin(rad) * r0;
    const x2 = cx + Math.cos(rad) * radius;
    const y2 = cy + Math.sin(rad) * radius;
    out += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${strokeColor}" stroke-width="${isMajor ? 1.2 : 0.9}" />`;
  }
  return out;
}

export class TurbineVisualizer {
  constructor(containerEl) {
    this.container = containerEl;
    this.rotation = 0;
    this.rpmSpeed = 0;
    this.rafId = null;
    this.lastTime = performance.now();
    this.rotorGroup = null;
    this._startLoop();
  }

  _startLoop() {
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      if (this.rotorGroup && this.rpmSpeed > 0.1) {
        this.rotation = (this.rotation + this.rpmSpeed * dt) % 360;
        this.rotorGroup.setAttribute(
          'transform',
          `translate(220, 158) rotate(${this.rotation.toFixed(2)})`
        );
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(design, prediction, maxOutput) {
    if (!this.container) return;

    const isDark = document.documentElement.dataset.theme === 'dark';
    const t = getSvgTheme();
    const { angle, length, color } = design;
    const blades = 3;
    const bladePx = 42 + ((length - 5) / 35) * 84;

    const ratio = maxOutput > 0 ? Math.min(1.25, prediction.output / maxOutput) : 0;
    this.rpmSpeed = prediction.output <= 0.1 ? 0 : 35 + ratio * 310;

    let zoneLabel = 'Lift zone';
    let zoneColor = isDark ? '#4cc38a' : '#15803d';
    if (angle < 10) {
      zoneLabel = 'Low torque';
      zoneColor = isDark ? '#f59e0b' : '#b45309';
    } else if (angle > 52) {
      zoneLabel = 'Stall zone';
      zoneColor = isDark ? '#e5484d' : '#b91c1c';
    } else if (angle > 34) {
      zoneLabel = 'High torque';
      zoneColor = isDark ? '#60a5fa' : '#1d4ed8';
    }

    const pathD = bladePath(bladePx, angle);
    let bladesMarkup = '';
    for (let i = 0; i < blades; i++) {
      const deg = (i * 360) / blades;
      bladesMarkup += `
        <g transform="rotate(${deg})">
          <path d="${pathD}" fill="${color}" fill-opacity="0.92" stroke="${t.hub}" stroke-opacity="0.2" stroke-width="1" />
          <line x1="0" y1="-12" x2="0" y2="${-bladePx + 4}" stroke="#ffffff" stroke-opacity="0.24" stroke-width="1.2" />
        </g>
      `;
    }

    const dimTopY = 158 - bladePx;
    const protractorTicks = buildProtractorTicks(76, 54, 28, t.tick);

    this.container.innerHTML = `
      <svg viewBox="0 0 440 332" class="turbine-svg" role="img" aria-label="Interactive wind turbine preview">
        <defs>
          <linearGradient id="towerGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${t.towerLeft}" />
            <stop offset="45%" stop-color="${t.towerMid}" />
            <stop offset="100%" stop-color="${t.towerRight}" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="440" height="332" fill="${t.bg}" />
        <rect x="0" y="300" width="440" height="32" fill="${t.ground}" />

        <!-- Reference Geometry -->
        <g stroke="${t.grid}" stroke-width="1">
          <line x1="220" y1="16" x2="220" y2="300" stroke-dasharray="3 4" />
          <circle cx="220" cy="158" r="${bladePx.toFixed(1)}" fill="none" stroke="${color}" stroke-opacity="0.24" stroke-dasharray="4 4" />
        </g>

        <!-- Tower & Base -->
        <polygon points="213,162 227,162 233,300 207,300" fill="url(#towerGrad)" stroke="${t.towerStroke}" stroke-width="1" />
        <rect x="192" y="296" width="56" height="8" rx="2" fill="${t.base}" />
        <rect x="208" y="148" width="24" height="19" rx="4" fill="${t.nacelle}" />

        <!-- Rotor -->
        <g id="turbine-rotor-group" transform="translate(220, 158) rotate(${this.rotation.toFixed(2)})">
          ${bladesMarkup}
          <circle cx="0" cy="0" r="12" fill="${t.hub}" stroke="${t.hubStroke}" stroke-width="2" />
          <circle cx="0" cy="0" r="4.5" fill="${color}" />
        </g>

        <!-- Blade Length Dimension -->
        <g stroke="${t.dimLine}" stroke-width="1" opacity="0.85">
          <line x1="362" y1="158" x2="362" y2="${dimTopY.toFixed(1)}" />
          <line x1="357" y1="158" x2="367" y2="158" />
          <line x1="357" y1="${dimTopY.toFixed(1)}" x2="367" y2="${dimTopY.toFixed(1)}" />
          <line x1="220" y1="${dimTopY.toFixed(1)}" x2="356" y2="${dimTopY.toFixed(1)}" stroke-dasharray="3 3" stroke-opacity="0.4" />
        </g>
        <rect x="370" y="${((158 + dimTopY) / 2 - 11).toFixed(1)}" width="58" height="22" rx="4" fill="${t.pillBg}" stroke="${t.pillStroke}" />
        <text x="399" y="${((158 + dimTopY) / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="IBM Plex Mono, ui-monospace, monospace" font-weight="500" fill="${t.text}">${(length * 2.5).toFixed(1).replace(/\.0$/, '')} m</text>

        <!-- Calibrated Protractor Pitch Section Inset -->
        <g transform="translate(16, 212)">
          <rect x="0" y="0" width="136" height="104" rx="8" fill="${t.pillBg}" stroke="${t.pillStroke}" />
          <text x="10" y="18" font-size="11" font-family="IBM Plex Sans, -apple-system, sans-serif" font-weight="500" fill="${t.muted}">Pitch section</text>

          <!-- Incoming airflow direction -->
          <g stroke="${t.wind}" stroke-width="1.3" fill="none" opacity="0.85">
            <line x1="12" y1="46" x2="34" y2="46" />
            <polyline points="29,42 34,46 29,50" />
            <line x1="12" y1="62" x2="34" y2="62" />
            <polyline points="29,58 34,62 29,66" />
          </g>

          <!-- 90° calibrated protractor arc & ticks -->
          <path d="M 76,26 A 28,28 0 0 1 104,54" fill="none" stroke="${t.grid}" stroke-width="1" />
          ${protractorTicks}
          <line x1="76" y1="26" x2="76" y2="80" stroke="${t.grid}" stroke-dasharray="2 3" />

          <!-- Tilted blade cross-section -->
          <g transform="translate(76, 54) rotate(${angle})">
            <rect x="-3.5" y="-22" width="7" height="44" rx="3.5" fill="${color}" />
          </g>

          <text x="10" y="94" font-size="11" font-family="IBM Plex Mono, ui-monospace, monospace" font-weight="500" fill="${t.text}">θ = ${angle}°</text>
          <text x="126" y="94" text-anchor="end" font-size="11" font-family="IBM Plex Sans, -apple-system, sans-serif" font-weight="500" fill="${zoneColor}">${zoneLabel}</text>
        </g>
      </svg>
    `;

    this.rotorGroup = this.container.querySelector('#turbine-rotor-group');
  }
}

export function renderMiniTurbineSVG(design) {
  const t = getSvgTheme();
  const { angle, length, color } = design;
  const bladePx = 22 + ((length - 5) / 35) * 28;
  const pathD = bladePath(bladePx, angle);

  let bladesMarkup = '';
  for (let i = 0; i < 3; i++) {
    const deg = i * 120 + 15;
    bladesMarkup += `<path d="${pathD}" transform="rotate(${deg})" fill="${color}" fill-opacity="0.92" />`;
  }

  return `
    <svg viewBox="0 0 120 120" class="mini-turbine-svg" aria-hidden="true">
      <rect width="120" height="120" fill="${t.miniBg}" />
      <polygon points="57,56 63,56 66,112 54,112" fill="${t.miniTower}" />
      <g transform="translate(60, 54)">
        ${bladesMarkup}
        <circle cx="0" cy="0" r="5.5" fill="${t.hub}" />
        <circle cx="0" cy="0" r="2.2" fill="${color}" />
      </g>
    </svg>
  `;
}
