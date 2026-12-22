/**
 * AeroLab SI — In-Browser AI Generalization Engine
 * Uses a Ridge-regularized 2D Quadratic Response Surface + Gaussian RBF residual smoothing
 * to generalize wind turbine performance across unseen (bladeAngle, bladeLength) combinations.
 */

export const ANGLE_MIN = 0;
export const ANGLE_MAX = 90;
export const LENGTH_MIN = 5;
export const LENGTH_MAX = 40;

function normAngle(a) {
  return (a - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN);
}

function normLength(l) {
  return (l - LENGTH_MIN) / (LENGTH_MAX - LENGTH_MIN);
}

function basis(x1, x2) {
  return [1, x1, x2, x1 * x1, x1 * x2, x2 * x2];
}

/**
 * Solve linear system A * w = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxVal) {
        maxVal = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }

    if (maxVal < 1e-12) continue;
    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) {
      M[col][c] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

export class TurbineAIModel {
  constructor(trials = []) {
    this.trials = [];
    this.weights = null;
    this.residuals = [];
    this.r2 = null;
    this.mae = null;
    this.bounds = null;
    this.optimum = null;
    this.maxOutput = 0;
    this.ready = false;
    this.train(trials);
  }

  train(trials) {
    this.trials = (trials || [])
      .filter(
        (t) =>
          Number.isFinite(Number(t.angle)) &&
          Number.isFinite(Number(t.length)) &&
          Number.isFinite(Number(t.output))
      )
      .map((t) => ({
        ...t,
        angle: Number(t.angle),
        length: Number(t.length),
        output: Math.max(0, Number(t.output)),
        x1: normAngle(Number(t.angle)),
        x2: normLength(Number(t.length)),
      }));

    const n = this.trials.length;
    if (n === 0) {
      this.ready = false;
      this.weights = null;
      this.r2 = null;
      this.mae = null;
      this.bounds = null;
      this.optimum = null;
      this.maxOutput = 0;
      return;
    }

    const angles = this.trials.map((t) => t.angle);
    const lengths = this.trials.map((t) => t.length);
    const outputs = this.trials.map((t) => t.output);

    this.bounds = {
      minAngle: Math.min(...angles),
      maxAngle: Math.max(...angles),
      minLength: Math.min(...lengths),
      maxLength: Math.max(...lengths),
      medianAngle: this._median(angles),
      medianLength: this._median(lengths),
    };

    const p = 6; // [1, x1, x2, x1^2, x1*x2, x2^2]
    const XtX = Array.from({ length: p }, () => Array(p).fill(0));
    const Xty = Array(p).fill(0);

    for (const t of this.trials) {
      const phi = basis(t.x1, t.x2);
      for (let i = 0; i < p; i++) {
        Xty[i] += phi[i] * t.output;
        for (let j = 0; j < p; j++) {
          XtX[i][j] += phi[i] * phi[j];
        }
      }
    }

    // Adaptive ridge regularization so sparse or 1D-sweep datasets remain smooth and well-conditioned
    const lambda = n < 6 ? 0.08 : 0.005;
    for (let i = 1; i < p; i++) {
      // Extra regularization on the angle*length interaction term (index 4) to prevent corner runaway
      XtX[i][i] += i === 4 ? Math.max(0.06, lambda * 8) : lambda;
    }
    XtX[0][0] += 1e-6;

    this.weights = solveLinearSystem(XtX, Xty);

    // Compute residuals for local RBF correction
    this.residuals = this.trials.map((t) => {
      const polyPred = this._predictPoly(t.x1, t.x2);
      return t.output - polyPred;
    });

    this.ready = n >= 3;

    // Evaluate fit metrics (R² and MAE)
    const meanY = outputs.reduce((s, v) => s + v, 0) / n;
    let ssTot = 0;
    let ssRes = 0;
    let absErr = 0;

    for (const t of this.trials) {
      const pred = this._predictRaw(t.x1, t.x2);
      ssTot += (t.output - meanY) ** 2;
      ssRes += (t.output - pred) ** 2;
      absErr += Math.abs(t.output - pred);
    }

    this.mae = absErr / n;
    this.r2 = ssTot > 1e-9 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;

    // Grid search for AI-predicted optimum within the tested range (with a modest margin)
    // so AI Auto-Optimize favors reliable, high-confidence peaks over wild corner extrapolation
    const optMinA = Math.max(ANGLE_MIN, this.bounds.minAngle - 5);
    const optMaxA = Math.min(ANGLE_MAX, this.bounds.maxAngle + 5);
    const optMinL = Math.max(LENGTH_MIN, this.bounds.minLength - 2);
    const optMaxL = Math.min(LENGTH_MAX, this.bounds.maxLength + 2);

    let best = { angle: this.bounds.medianAngle, length: this.bounds.medianLength, output: 0 };
    let maxVal = Math.max(...outputs, 1);

    for (let a = ANGLE_MIN; a <= ANGLE_MAX; a += 2) {
      for (let l = LENGTH_MIN; l <= LENGTH_MAX; l += 1) {
        const y = this._predictRaw(normAngle(a), normLength(l));
        if (y > maxVal) maxVal = y;
        if (a >= optMinA && a <= optMaxA && l >= optMinL && l <= optMaxL && y > best.output) {
          best = { angle: a, length: l, output: y };
        }
      }
    }

    this.optimum = best;
    this.maxOutput = maxVal;
  }

  _median(arr) {
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  _predictPoly(x1, x2) {
    if (!this.weights) return 0;
    const phi = basis(x1, x2);
    let sum = 0;
    for (let i = 0; i < phi.length; i++) {
      sum += this.weights[i] * phi[i];
    }
    return sum;
  }

  _predictRaw(x1, x2) {
    if (this.trials.length === 0) return 0;
    if (this.trials.length < 3) {
      // Weighted inverse-distance fallback when fewer than 3 points exist
      let num = 0;
      let den = 0;
      for (const t of this.trials) {
        const d2 = (x1 - t.x1) ** 2 + (x2 - t.x2) ** 2;
        const w = Math.exp(-d2 / 0.08);
        num += w * t.output;
        den += w;
      }
      return den > 1e-9 ? Math.max(0, num / den) : this.trials[0].output;
    }

    const base = this._predictPoly(x1, x2);

    // Gentle Gaussian RBF residual blending so exact measurements are respected
    const sigma2 = 0.018;
    let resNum = 0;
    let resDen = 0.35; // damping factor prevents wild oscillations
    for (let i = 0; i < this.trials.length; i++) {
      const t = this.trials[i];
      const d2 = (x1 - t.x1) ** 2 + (x2 - t.x2) ** 2;
      const k = Math.exp(-d2 / (2 * sigma2));
      resNum += k * this.residuals[i];
      resDen += k;
    }

    return Math.max(0, base + resNum / resDen);
  }

  /**
   * Predict output + source classification + confidence + nearest measured trial.
   */
  predict(angle, length) {
    if (this.trials.length === 0) {
      return {
        output: 0,
        source: 'no-data',
        sourceLabel: 'No Data Yet',
        confidence: 0,
        nearest: null,
        distance: Infinity,
      };
    }

    const x1 = normAngle(angle);
    const x2 = normLength(length);
    const output = this._predictRaw(x1, x2);

    // Find nearest measured trial
    let nearest = this.trials[0];
    let minDist = Infinity;
    for (const t of this.trials) {
      const d = Math.hypot(x1 - t.x1, x2 - t.x2);
      if (d < minDist) {
        minDist = d;
        nearest = t;
      }
    }

    const b = this.bounds;
    const angleMargin = 2;
    const lengthMargin = 1;
    const insideBounds =
      angle >= b.minAngle - angleMargin &&
      angle <= b.maxAngle + angleMargin &&
      length >= b.minLength - lengthMargin &&
      length <= b.maxLength + lengthMargin;

    let source;
    let sourceLabel;
    let confidence;

    if (minDist <= 0.028) {
      source = 'measured';
      sourceLabel = 'Measured Class Data';
      confidence = Math.round(99 - minDist * 100);
    } else if (insideBounds && this.ready) {
      source = 'interpolated';
      sourceLabel = 'AI Interpolated';
      confidence = Math.round(Math.max(62, Math.min(95, 95 - minDist * 65)));
    } else {
      source = 'extrapolated';
      sourceLabel = this.ready ? 'AI Extrapolated' : 'Low-Data Estimate';
      confidence = Math.round(Math.max(25, Math.min(64, 66 - minDist * 58)));
    }

    return {
      output,
      source,
      sourceLabel,
      confidence,
      nearest,
      distance: minDist,
    };
  }

  /**
   * Generate a helpful, human-readable coaching insight for the current design.
   */
  getDesignInsight(angle, length, unit) {
    if (this.trials.length === 0) {
      return {
        tone: 'neutral',
        title: 'No class data recorded',
        message:
          'Add at least 3 angle and blade length trials in Class Data to train the generalization model.',
      };
    }

    const pred = this.predict(angle, length);
    const opt = this.optimum;

    if (!this.ready) {
      return {
        tone: 'amber',
        title: `${3 - this.trials.length} more trial${3 - this.trials.length === 1 ? '' : 's'} needed`,
        message:
          'Record at least 3 measurements across different angles and blade lengths to fit the full response surface.',
      };
    }

    const pctOfOpt = opt && opt.output > 0 ? Math.round((pred.output / opt.output) * 100) : 0;

    if (pred.source === 'extrapolated') {
      return {
        tone: 'amber',
        title: 'Extrapolating outside tested range',
        message: `Class measurements cover ${this.bounds.minAngle}°–${this.bounds.maxAngle}° and ${this.bounds.minLength}–${this.bounds.maxLength} cm. Confidence drops to ${pred.confidence}% outside that range.`,
      };
    }

    const fmt = (val) =>
      unit === 'V' ? val.toFixed(2) : unit === 'RPM' ? val.toFixed(0) : val.toFixed(1);

    if (pctOfOpt >= 92) {
      return {
        tone: 'emerald',
        title: `Near modeled peak (${pctOfOpt}% of max)`,
        message: `At ${angle}° and ${length} cm, predicted output is close to the modeled peak of ${fmt(opt.output)} ${unit}.`,
      };
    }

    const angleDiff = opt.angle - angle;
    const lengthDiff = opt.length - length;
    const hints = [];

    if (angle > 55) {
      hints.push('Pitch angles above 55° increase drag and reduce rotation speed.');
    } else if (angle < 8) {
      hints.push('Angles below 8° produce low starting torque.');
    }

    if (Math.abs(angleDiff) >= 6) {
      hints.push(
        `Model peak trends ${angleDiff > 0 ? 'higher' : 'lower'} in angle (around ${Math.round(opt.angle)}°).`
      );
    }
    if (Math.abs(lengthDiff) >= 3) {
      hints.push(
        `Model peak trends ${lengthDiff > 0 ? 'longer' : 'shorter'} in blade length (around ${Math.round(opt.length)} cm).`
      );
    }

    return {
      tone: 'sky',
      title: `${pctOfOpt}% of modeled peak output`,
      message:
        hints.join(' ') ||
        `Nearest measured trial: ${pred.nearest.angle}° / ${pred.nearest.length} cm (${fmt(pred.nearest.output)} ${unit}).`,
    };
  }
}
