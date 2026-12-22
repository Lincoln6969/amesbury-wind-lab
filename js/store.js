/**
 * AeroLab SI — Persistent State Store & Sample Dataset
 * Stores class experiment trials, saved turbine designs, and unit settings in localStorage.
 */

const STORAGE_KEYS = {
  TRIALS: 'aerolab_si_trials_v1',
  IS_SAMPLE: 'aerolab_si_is_sample_v1',
  UNIT: 'aerolab_si_unit_v1',
  DESIGNS: 'aerolab_si_designs_v1',
};

export const UNITS = {
  mW: { key: 'mW', label: 'Power (mW)', short: 'mW', decimals: 1 },
  V: { key: 'V', label: 'Voltage (V)', short: 'V', decimals: 2 },
  RPM: { key: 'RPM', label: 'Speed (RPM)', short: 'RPM', decimals: 0 },
};

// Classroom mini DC generator model (R = 30 Ω load, Kv = 260 RPM/V)
const LOAD_OHMS = 30;
const MOTOR_KV = 260;

export function convertOutputValue(value, fromUnit, toUnit) {
  const num = Math.max(0, Number(value) || 0);
  if (fromUnit === toUnit) return num;

  // Step 1: normalize to Voltage (V)
  let volts = num;
  if (fromUnit === 'mW') {
    volts = Math.sqrt((num * LOAD_OHMS) / 1000);
  } else if (fromUnit === 'RPM') {
    volts = num / MOTOR_KV;
  }

  // Step 2: convert Voltage (V) to target unit
  if (toUnit === 'mW') {
    return (volts * volts * 1000) / LOAD_OHMS;
  }
  if (toUnit === 'RPM') {
    return volts * MOTOR_KV;
  }
  return volts;
}

export function formatOutput(value, unit) {
  const decimals = UNITS[unit]?.decimals ?? 1;
  return Number(value || 0).toFixed(decimals);
}

// Full-sized utility turbine scaling (250x geometric scale: 1 cm tabletop = 2.5 m full-scale)
export const FULL_SCALE_RATIO = 250; // 1 cm = 2.5 m
const KW_PER_LAB_MW = 32;            // ~1.5 MW for a 40 m blade (16 cm lab model at 46.5 mW)
const FULL_VOLTS_PER_LAB_V = 575;    // ~690 V utility generator bus at 1.2 V tabletop
const FULL_RPM_DIVISOR = 20;         // ~15 RPM utility rotor at 300 RPM tabletop (tip-speed ratio)

export function scaleToFullTurbine(lengthCm, outputValue, unit) {
  const bladeMeters = Number(lengthCm || 0) * (FULL_SCALE_RATIO / 100);
  const rotorDiameterMeters = bladeMeters * 2;
  const sweptAreaM2 = Math.PI * bladeMeters * bladeMeters;

  const powerLabMw = convertOutputValue(outputValue, unit, 'mW');
  const labVolts = convertOutputValue(outputValue, unit, 'V');
  const labRpm = convertOutputValue(outputValue, unit, 'RPM');

  const powerKw = Math.max(0, powerLabMw * KW_PER_LAB_MW);
  const powerMw = powerKw / 1000;
  const fullVolts = Math.max(0, labVolts * FULL_VOLTS_PER_LAB_V);
  const fullRpm = Math.max(0, labRpm / FULL_RPM_DIVISOR);
  // Average US home uses ~1.2 kW continuous (~10,500 kWh/yr); assume ~35% capacity factor
  const homesPowered = Math.round((powerKw * 0.35) / 1.2);

  return {
    bladeMeters,
    rotorDiameterMeters,
    sweptAreaM2,
    powerKw,
    powerMw,
    fullVolts,
    fullRpm,
    homesPowered,
  };
}

export function formatFullScalePower(powerKw) {
  if (powerKw >= 1000) {
    return `${(powerKw / 1000).toFixed(2)} MW`;
  }
  return `${Math.round(powerKw)} kW`;
}

export function formatFullScaleMetric(scaled, unit) {
  if (unit === 'V') {
    if (scaled.fullVolts >= 1000) {
      return `${(scaled.fullVolts / 1000).toFixed(2)} kV`;
    }
    return `${Math.round(scaled.fullVolts)} V`;
  }
  if (unit === 'RPM') {
    return `${scaled.fullRpm.toFixed(1)} RPM`;
  }
  return formatFullScalePower(scaled.powerKw);
}

export function getFullScaleLabel(unit) {
  if (unit === 'V') return 'Full-scale voltage';
  if (unit === 'RPM') return 'Full-scale speed';
  return 'Full-scale power';
}

/**
 * Realistic sample classroom dataset demonstrating the two experiment types:
 * 1) Angle change series (varying blade pitch at fixed 16 cm blade length)
 * 2) Blade length change series (varying blade length at fixed 20° angle)
 * 3) Two combined check trials
 */
export function getSampleTrials() {
  return [
    { id: 's-1', type: 'angle', angle: 5, length: 16, output: 14.2, team: 'Sample — Angle Test', notes: 'Very flat pitch, slow startup' },
    { id: 's-2', type: 'angle', angle: 12, length: 16, output: 33.8, team: 'Sample — Angle Test', notes: 'Strong lift pickup' },
    { id: 's-3', type: 'angle', angle: 20, length: 16, output: 46.5, team: 'Sample — Angle Test', notes: 'Smooth high-speed spin' },
    { id: 's-4', type: 'angle', angle: 30, length: 16, output: 43.1, team: 'Sample — Angle Test', notes: 'Good torque, slight drag' },
    { id: 's-5', type: 'angle', angle: 45, length: 16, output: 30.4, team: 'Sample — Angle Test', notes: 'Noticeable air resistance' },
    { id: 's-6', type: 'angle', angle: 65, length: 16, output: 15.8, team: 'Sample — Angle Test', notes: 'Heavy stall, slow rotation' },
    { id: 's-7', type: 'angle', angle: 80, length: 16, output: 6.2, team: 'Sample — Angle Test', notes: 'Nearly flat against wind' },

    { id: 's-8', type: 'length', angle: 20, length: 8, output: 19.5, team: 'Sample — Length Test', notes: 'Small swept area' },
    { id: 's-9', type: 'length', angle: 20, length: 12, output: 34.0, team: 'Sample — Length Test', notes: 'Faster acceleration' },
    { id: 's-10', type: 'length', angle: 20, length: 20, output: 56.2, team: 'Sample — Length Test', notes: 'Strong power gain' },
    { id: 's-11', type: 'length', angle: 20, length: 26, output: 65.4, team: 'Sample — Length Test', notes: 'High swept area capture' },
    { id: 's-12', type: 'length', angle: 20, length: 32, output: 61.8, team: 'Sample — Length Test', notes: 'Tip flex & extra weight' },

    { id: 's-13', type: 'combined', angle: 25, length: 24, output: 63.1, team: 'Sample — Check', notes: 'Combined verification trial' },
    { id: 's-14', type: 'combined', angle: 35, length: 12, output: 28.9, team: 'Sample — Check', notes: 'Combined verification trial' },
  ];
}

export function getSampleDesigns() {
  return [
    {
      id: 'd-sample-1',
      name: 'Balanced Starter',
      angle: 22,
      length: 18,
      blades: 3,
      profile: 'airfoil',
      color: '#0d9488',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'd-sample-2',
      name: 'High-Torque Wide',
      angle: 38,
      length: 25,
      blades: 3,
      profile: 'airfoil',
      color: '#2563eb',
      createdAt: new Date().toISOString(),
    },
  ];
}

export function loadState() {
  try {
    const rawTrials = localStorage.getItem(STORAGE_KEYS.TRIALS);
    const rawIsSample = localStorage.getItem(STORAGE_KEYS.IS_SAMPLE);
    const rawUnit = localStorage.getItem(STORAGE_KEYS.UNIT);
    const rawDesigns = localStorage.getItem(STORAGE_KEYS.DESIGNS);

    // First-time visit: load sample data so the user can visualize the app right away
    if (rawTrials === null) {
      const sampleTrials = getSampleTrials();
      const sampleDesigns = getSampleDesigns();
      saveState({
        trials: sampleTrials,
        isSampleData: true,
        unit: 'mW',
        savedDesigns: sampleDesigns,
      });
      return {
        trials: sampleTrials,
        isSampleData: true,
        unit: 'mW',
        savedDesigns: sampleDesigns,
      };
    }

    return {
      trials: JSON.parse(rawTrials) || [],
      isSampleData: rawIsSample === 'true',
      unit: UNITS[rawUnit] ? rawUnit : 'mW',
      savedDesigns: rawDesigns ? JSON.parse(rawDesigns) : [],
    };
  } catch {
    return {
      trials: getSampleTrials(),
      isSampleData: true,
      unit: 'mW',
      savedDesigns: getSampleDesigns(),
    };
  }
}

export function saveState({ trials, isSampleData, unit, savedDesigns }) {
  try {
    localStorage.setItem(STORAGE_KEYS.TRIALS, JSON.stringify(trials));
    localStorage.setItem(STORAGE_KEYS.IS_SAMPLE, String(Boolean(isSampleData)));
    localStorage.setItem(STORAGE_KEYS.UNIT, unit);
    localStorage.setItem(STORAGE_KEYS.DESIGNS, JSON.stringify(savedDesigns));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportTrialsToCSV(trials, unit) {
  const header = ['type', 'angle_deg', 'length_cm', `output_${unit}`, 'team', 'notes'];
  const rows = trials.map((t) =>
    [
      t.type || 'combined',
      t.angle,
      t.length,
      t.output,
      `"${String(t.team || '').replace(/"/g, '""')}"`,
      `"${String(t.notes || '').replace(/"/g, '""')}"`,
    ].join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export function parseTrialsFromCSV(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const parsed = [];
  for (let i = 1; i < lines.length; i++) {
    // Simple CSV split respecting quoted fields
    const cols = lines[i].match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)|(?<=,)(?=,)/g);
    const rawParts = [];
    let current = '';
    let inQuotes = false;
    for (const ch of lines[i]) {
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        rawParts.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    rawParts.push(current.trim());

    if (rawParts.length < 4) continue;
    const [typeRaw, angleRaw, lengthRaw, outputRaw, teamRaw = '', notesRaw = ''] = rawParts;
    const angle = parseFloat(angleRaw);
    const length = parseFloat(lengthRaw);
    const output = parseFloat(outputRaw);
    if (!Number.isFinite(angle) || !Number.isFinite(length) || !Number.isFinite(output)) {
      continue;
    }

    const type = ['angle', 'length', 'combined'].includes(typeRaw.toLowerCase())
      ? typeRaw.toLowerCase()
      : 'combined';

    parsed.push({
      id: `csv-${Date.now()}-${i}`,
      type,
      angle: Math.max(0, Math.min(90, angle)),
      length: Math.max(5, Math.min(40, length)),
      output: Math.max(0, output),
      team: teamRaw || 'Imported CSV',
      notes: notesRaw || '',
    });
  }
  return parsed;
}
