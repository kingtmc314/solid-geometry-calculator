/**
 * Polygon solver from partial edge/angle data.
 * Polygon sides s[i] join vertices i and (i+1)%n; angles A[i] are at vertex i.
 * Triangle formulas instead use opposite sides [a,b,c] for angles [A,B,C].
 * Convex polygons with n>3 are solved by fan triangulation from vertex 0.
 */

export type ValueState = "given" | "solved" | "unknown";

export interface PolygonValue {
  value: number | null;
  state: ValueState;
}

export interface SolverStep {
  law: "cosine" | "sine" | "angle_sum" | "given" | "polygon_angle_sum";
  description: string;
  latex: string;
  result: string;
  solved: string;
  value: number;
}

export interface SolverResult {
  sides: PolygonValue[];
  angles: PolygonValue[];
  steps: SolverStep[];
  success: boolean;
  error?: string;
  vertices: Array<{ x: number; y: number }>;
}

// Success narrows to complete arrays; failures honestly retain unknown nulls.
export type TriangleSolverResult = {
  steps: SolverStep[];
} & (
  | {
      success: true;
      sides: number[];
      angles: number[];
      error?: undefined;
      errorKind?: undefined;
    }
  | {
      success: false;
      sides: (number | null)[];
      angles: (number | null)[];
      error: string;
      errorKind: "invalid" | "insufficient" | "ambiguous";
    }
);

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const LENGTH_TOLERANCE = 1e-7;
const ANGLE_TOLERANCE = 1e-5; // Degrees, only for floating-point consistency checks.
const ROUND_OFF = 1e-12;

function fmt(n: number, dp = 4): string {
  return n.toFixed(dp);
}

function validAngle(a: number): boolean {
  return Number.isFinite(a) && a > 0 && a < 180;
}

function sameLength(a: number, b: number): boolean {
  return (
    Math.abs(a - b) <= LENGTH_TOLERANCE * Math.max(Math.abs(a), Math.abs(b))
  );
}

function sameAngle(a: number, b: number): boolean {
  return Math.abs(a - b) <= ANGLE_TOLERANCE;
}

function validateValues(
  sides: (number | null)[],
  angles: (number | null)[]
): string | undefined {
  if (sides.some(s => s !== null && (!Number.isFinite(s) || s <= 0))) {
    return "Invalid side length — every given side must be finite and greater than zero.";
  }
  if (angles.some(a => a !== null && !validAngle(a))) {
    return "Invalid angle — angles must be finite and strictly between 0° and 180°. Only convex polygons are supported.";
  }
}

// Normalize before squaring, to avoid overflow with large but finite lengths.
function cosineAngle(sides: number[], i: number): number {
  const scale = Math.max(...sides);
  const c = sides[i] / scale;
  const a = sides[(i + 1) % 3] / scale;
  const b = sides[(i + 2) % 3] / scale;
  const cosine = (a * a + b * b - c * c) / (2 * a * b);
  // Only tiny round-off excursions may be corrected, never impossible geometry.
  if (
    !Number.isFinite(cosine) ||
    cosine < -1 - ROUND_OFF ||
    cosine > 1 + ROUND_OFF
  )
    return NaN;
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * RAD;
}

function validateTriangle(
  sides: (number | null)[],
  angles: (number | null)[]
): string | undefined {
  const invalid = validateValues(sides, angles);
  if (invalid) return invalid;
  const knownAngles = angles.filter((a): a is number => a !== null);
  const sum = knownAngles.reduce((total, a) => total + a, 0);
  if (
    (knownAngles.length === 3 && !sameAngle(sum, 180)) ||
    (knownAngles.length < 3 && sum >= 180)
  ) {
    return "Invalid triangle angle sum — three angles must total 180°, and known partial angles must total less than 180°.";
  }
  if (sides.every((s): s is number => s !== null)) {
    const scale = Math.max(...sides);
    const normalized = sides.map(s => s / scale).sort((a, b) => a - b);
    if (normalized[0] + normalized[1] <= normalized[2]) {
      return "Triangle inequality violated — the sum of any two sides must be greater than the third.";
    }
    for (let i = 0; i < 3; i++) {
      const expected = cosineAngle(sides, i);
      if (!validAngle(expected))
        return "Triangle is degenerate or too ill-conditioned to solve reliably.";
      if (angles[i] !== null && !sameAngle(angles[i]!, expected)) {
        return "Conflicting triangle data — given sides and angles do not describe the same triangle. Check the side opposite each angle.";
      }
    }
  }
  // Two angles fix the third, so all known side ratios can already be checked.
  if (knownAngles.length >= 2) {
    const fullAngles = [...angles];
    const missing = fullAngles.indexOf(null);
    if (missing >= 0) fullAngles[missing] = 180 - sum;
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        if (sides[i] !== null && sides[j] !== null) {
          const expected =
            (sides[j]! * Math.sin(fullAngles[i]! * DEG)) /
            Math.sin(fullAngles[j]! * DEG);
          if (!sameLength(sides[i]!, expected)) {
            return "Conflicting triangle data — given side ratios disagree with the given angles (sine rule).";
          }
        }
      }
    }
  }
}

/** Solve a triangle. Side a is opposite angle A, b opposite B, c opposite C. */
export function solveTriangle(
  sides: (number | null)[],
  angles: (number | null)[],
  labels: { sides: string[]; angles: string[] }
): TriangleSolverResult {
  const s = [...sides];
  const a = [...angles];
  const steps: SolverStep[] = [];
  let error: string | undefined;
  let errorKind: "invalid" | "insufficient" | "ambiguous" = "invalid";
  const fail = (
    message: string,
    kind: typeof errorKind = "invalid"
  ): TriangleSolverResult => ({
    sides: s,
    angles: a,
    steps,
    success: false,
    error: message,
    errorKind: kind,
  });
  if (
    s.length !== 3 ||
    a.length !== 3 ||
    labels.sides.length !== 3 ||
    labels.angles.length !== 3
  ) {
    return fail(
      "Triangle input must contain exactly three sides, angles, and labels; use null for unknown values."
    );
  }
  const initialError = validateTriangle(s, a);
  if (initialError) return fail(initialError);

  const known = () =>
    s.filter(v => v !== null).length + a.filter(v => v !== null).length;
  const tryAngleSum = () => {
    const ki = a.map((v, i) => (v !== null ? i : -1)).filter(i => i >= 0);
    if (ki.length !== 2) return false;
    const ui = a.indexOf(null);
    const val = 180 - a[ki[0]]! - a[ki[1]]!;
    if (!validAngle(val)) {
      error = "Invalid triangle angle sum — no positive third angle remains.";
      return false;
    }
    a[ui] = val;
    const lbl = labels.angles[ui];
    steps.push({
      law: "angle_sum",
      description: `Angle sum: ∠${lbl} = 180° − ∠${labels.angles[ki[0]]} − ∠${labels.angles[ki[1]]}`,
      latex:
        `\\angle ${lbl} = 180^\\circ - \\angle ${labels.angles[ki[0]]} - \\angle ${labels.angles[ki[1]]}` +
        ` = 180^\\circ - ${fmt(a[ki[0]]!, 2)}^\\circ - ${fmt(a[ki[1]]!, 2)}^\\circ = ${fmt(val, 2)}^\\circ`,
      result: `∠${lbl} = ${fmt(val, 2)}°`,
      solved: lbl,
      value: val,
    });
    return true;
  };

  const tryCosine = () => {
    for (let ci = 0; ci < 3; ci++) {
      const ai = (ci + 1) % 3,
        bi = (ci + 2) % 3;
      if (
        s[ai] !== null &&
        s[bi] !== null &&
        a[ci] !== null &&
        s[ci] === null
      ) {
        const av = s[ai]!,
          bv = s[bi]!,
          Cv = a[ci]!;
        const scale = Math.max(av, bv);
        const cv =
          scale *
          Math.hypot(
            (av - bv) / scale,
            2 *
              Math.sqrt(av / scale) *
              Math.sqrt(bv / scale) *
              Math.sin((Cv * DEG) / 2)
          );
        if (!Number.isFinite(cv) || cv <= 0) {
          error =
            "Triangle side cannot be computed reliably from these values.";
          return false;
        }
        s[ci] = cv;
        steps.push({
          law: "cosine",
          description: `Cosine rule: find ${labels.sides[ci]}`,
          latex:
            `\\textbf{Cosine Rule:}\\quad ${labels.sides[ci]}^2 = ${labels.sides[ai]}^2 + ${labels.sides[bi]}^2 - 2 \\cdot ${labels.sides[ai]} \\cdot ${labels.sides[bi]} \\cdot \\cos(\\angle ${labels.angles[ci]})` +
            `\\\\ ${labels.sides[ci]}^2 = ${fmt(av)}^2 + ${fmt(bv)}^2 - 2(${fmt(av)})(${fmt(bv)})\\cos(${fmt(Cv, 2)}^\\circ)` +
            `\\\\ ${labels.sides[ci]} = ${fmt(cv)}`,
          result: `${labels.sides[ci]} = ${fmt(cv)}`,
          solved: labels.sides[ci],
          value: cv,
        });
        return true;
      }
    }
    if (s.every((v): v is number => v !== null)) {
      for (let ci = 0; ci < 3; ci++) {
        if (a[ci] !== null) continue;
        const ai = (ci + 1) % 3,
          bi = (ci + 2) % 3;
        const Cv = cosineAngle(s, ci);
        if (!validAngle(Cv)) {
          error =
            "Triangle is degenerate or too ill-conditioned to solve reliably.";
          return false;
        }
        const cosC = Math.cos(Cv * DEG);
        a[ci] = Cv;
        steps.push({
          law: "cosine",
          description: `Cosine rule: find ∠${labels.angles[ci]}`,
          latex:
            `\\textbf{Cosine Rule:}\\quad \\cos(\\angle ${labels.angles[ci]}) = \\dfrac{${labels.sides[ai]}^2 + ${labels.sides[bi]}^2 - ${labels.sides[ci]}^2}{2 \\cdot ${labels.sides[ai]} \\cdot ${labels.sides[bi]}}` +
            `\\\\ \\cos(\\angle ${labels.angles[ci]}) = \\dfrac{${fmt(s[ai])}^2 + ${fmt(s[bi])}^2 - ${fmt(s[ci])}^2}{2(${fmt(s[ai])})(${fmt(s[bi])})} = ${fmt(cosC)}` +
            `\\\\ \\angle ${labels.angles[ci]} = \\cos^{-1}(${fmt(cosC)}) = ${fmt(Cv, 2)}^\\circ`,
          result: `∠${labels.angles[ci]} = ${fmt(Cv, 2)}°`,
          solved: labels.angles[ci],
          value: Cv,
        });
        return true;
      }
    }
    return false;
  };

  const trySine = () => {
    for (let i = 0; i < 3; i++) {
      if (s[i] !== null || a[i] === null) continue;
      for (let j = 0; j < 3; j++) {
        if (j === i || s[j] === null || a[j] === null) continue;
        const sv = s[j]!,
          Av = a[i]!,
          Bv = a[j]!;
        const val = (sv * Math.sin(Av * DEG)) / Math.sin(Bv * DEG);
        if (!Number.isFinite(val) || val <= 0) {
          error =
            "Triangle side cannot be computed reliably from these values.";
          return false;
        }
        s[i] = val;
        steps.push({
          law: "sine",
          description: `Sine rule: find ${labels.sides[i]}`,
          latex:
            `\\textbf{Sine Rule:}\\quad \\dfrac{${labels.sides[i]}}{\\sin(\\angle ${labels.angles[i]})} = \\dfrac{${labels.sides[j]}}{\\sin(\\angle ${labels.angles[j]})}` +
            `\\\\ ${labels.sides[i]} = \\dfrac{${fmt(sv)} \\cdot \\sin(${fmt(Av, 2)}^\\circ)}{\\sin(${fmt(Bv, 2)}^\\circ)} = ${fmt(val)}`,
          result: `${labels.sides[i]} = ${fmt(val)}`,
          solved: labels.sides[i],
          value: val,
        });
        return true;
      }
    }
    // SSA: asin has acute and supplementary branches. Never silently select one.
    for (let i = 0; i < 3; i++) {
      if (a[i] !== null || s[i] === null) continue;
      for (let j = 0; j < 3; j++) {
        if (j === i || s[j] === null || a[j] === null) continue;
        const si = s[i]!,
          sj = s[j]!,
          Aj = a[j]!;
        const sinI = (si / sj) * Math.sin(Aj * DEG);
        if (!Number.isFinite(sinI) || sinI <= 0 || sinI > 1 + ROUND_OFF) {
          error =
            "Impossible SSA data — the sine rule requires a sine greater than 1. Check the opposite side and angle.";
          return false;
        }
        // sin(30°) may be one ulp below 0.5; preserve exact tangency.
        const inverseInput =
          Math.abs(sinI - 1) <= Number.EPSILON * 8 ? 1 : Math.min(1, sinI);
        const acute = Math.asin(inverseInput) * RAD;
        const possible = [acute, 180 - acute].filter(
          (v, index, values) =>
            validAngle(v) &&
            Aj + v < 180 &&
            (index === 0 || Math.abs(v - values[0]) > 1e-10)
        );
        const candidates = possible.filter(Ai => {
          const candidateAngles = [...a];
          candidateAngles[i] = Ai;
          return !validateTriangle(s, candidateAngles);
        });
        if (candidates.length === 0) {
          error =
            "Impossible SSA data — no triangle satisfies the given sides and angles.";
          return false;
        }
        if (candidates.length > 1) {
          error = `SSA ambiguous — two triangles are possible (∠${labels.angles[i]} = ${fmt(candidates[0], 2)}° or ${fmt(candidates[1], 2)}°). Provide another side or angle, or specify whether this angle is acute or obtuse.`;
          errorKind = "ambiguous";
          return false;
        }
        const Ai = candidates[0];
        a[i] = Ai;
        const inverse =
          Ai > 90
            ? `180^\\circ - \\sin^{-1}(${fmt(sinI)})`
            : `\\sin^{-1}(${fmt(sinI)})`;
        steps.push({
          law: "sine",
          description: `Sine rule: find ∠${labels.angles[i]} (unique SSA solution)`,
          latex:
            `\\textbf{Sine Rule:}\\quad \\dfrac{\\sin(\\angle ${labels.angles[i]})}{${labels.sides[i]}} = \\dfrac{\\sin(\\angle ${labels.angles[j]})}{${labels.sides[j]}}` +
            `\\\\ \\sin(\\angle ${labels.angles[i]}) = \\dfrac{${fmt(si)} \\cdot \\sin(${fmt(Aj, 2)}^\\circ)}{${fmt(sj)}} = ${fmt(sinI)}` +
            `\\\\ \\angle ${labels.angles[i]} = ${inverse} = ${fmt(Ai, 2)}^\\circ`,
          result: `∠${labels.angles[i]} = ${fmt(Ai, 2)}°`,
          solved: labels.angles[i],
          value: Ai,
        });
        return true;
      }
    }
    return false;
  };

  let maxIter = 20;
  while (known() < 6 && maxIter-- > 0) {
    const prev = known();
    tryAngleSum() || tryCosine() || trySine();
    if (error) return fail(error, errorKind);
    const invalid = validateTriangle(s, a);
    if (invalid) return fail(invalid);
    if (known() === prev) break;
  }
  const finalError = validateTriangle(s, a);
  if (finalError) return fail(finalError);
  if (
    s.every((v): v is number => v !== null) &&
    a.every((v): v is number => v !== null)
  ) {
    return { sides: s, angles: a, steps, success: true };
  }
  return fail(
    "Insufficient data to solve triangle — provide SSS, SAS, ASA, AAS, or an unambiguous SSA combination including at least one side.",
    "insufficient"
  );
}

/** Reconstruct coordinates in boundary order; callers validate closure separately. */
export function reconstructVertices(
  sides: number[],
  angles: number[]
): Array<{ x: number; y: number }> {
  const n = sides.length;
  if (n < 3 || angles.length !== n || validateValues(sides, angles)) return [];
  const verts = [
    { x: 0, y: 0 },
    { x: sides[0], y: 0 },
  ];
  let dir = 0;
  for (let i = 1; i < n - 1; i++) {
    dir += Math.PI - angles[i] * DEG;
    const prev = verts[verts.length - 1];
    verts.push({
      x: prev.x + sides[i] * Math.cos(dir),
      y: prev.y + sides[i] * Math.sin(dir),
    });
  }
  return verts;
}

function validatePolygonAngles(angles: (number | null)[]): string | undefined {
  const target = (angles.length - 2) * 180;
  const known = angles.filter((a): a is number => a !== null);
  const sum = known.reduce((total, a) => total + a, 0);
  const missing = angles.length - known.length;
  if (
    (missing === 0 && !sameAngle(sum, target)) ||
    (missing > 0 && (sum >= target || target - sum >= missing * 180))
  ) {
    return `Invalid polygon angle sum — a convex ${angles.length}-gon must total ${target}°, with every angle between 0° and 180°.`;
  }
}

// A full array is not proof of a solution: the closing edge and both endpoint
// angles are not used by reconstructVertices, so measure them independently.
function validateReconstruction(
  sides: number[],
  angles: number[],
  vertices: Array<{ x: number; y: number }>,
  givenSides: (number | null)[],
  givenAngles: (number | null)[]
): string | undefined {
  const n = sides.length;
  if (
    vertices.length !== n ||
    vertices.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    return "Polygon reconstruction is not finite; check the supplied values.";
  }
  const invalid =
    validateValues(sides, angles) || validatePolygonAngles(angles);
  if (invalid) return invalid;
  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n],
      curr = vertices[i],
      next = vertices[(i + 1) % n];
    const edge = Math.hypot(next.x - curr.x, next.y - curr.y);
    if (
      !sameLength(edge, sides[i]) ||
      (givenSides[i] !== null && !sameLength(edge, givenSides[i]!))
    ) {
      return "Conflicting polygon data — reconstructed edges do not close with the supplied lengths. Check the closing side and interior angles.";
    }
    const ux = prev.x - curr.x,
      uy = prev.y - curr.y;
    const vx = next.x - curr.x,
      vy = next.y - curr.y;
    const turn = vx * uy - vy * ux;
    const angle = Math.atan2(Math.abs(turn), ux * vx + uy * vy) * RAD;
    if (
      turn <= 0 ||
      !sameAngle(angle, angles[i]) ||
      (givenAngles[i] !== null && !sameAngle(angle, givenAngles[i]!))
    ) {
      return "Conflicting polygon data — reconstructed interior angles disagree with the supplied angles, or the polygon is not convex.";
    }
  }
  // All other vertices must lie strictly to the left of every directed edge.
  // This also excludes self-intersecting polygons with locally positive turns.
  for (let i = 0; i < n; i++) {
    const p = vertices[i],
      q = vertices[(i + 1) % n];
    for (let j = 0; j < n; j++) {
      if (j === i || j === (i + 1) % n) continue;
      const r = vertices[j];
      if ((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) <= 0) {
        return "Polygon reconstruction is not a simple convex polygon; check vertex order and supplied angles.";
      }
    }
  }
}

/** Main polygon solver; inputs and outputs are always in boundary order. */
export function solvePolygon(
  vertexLabels: string[],
  inputSides: (number | null)[],
  inputAngles: (number | null)[]
): SolverResult {
  const n = vertexLabels.length;
  if (n < 3)
    return {
      sides: [],
      angles: [],
      steps: [],
      success: false,
      error: "Need at least 3 vertices",
      vertices: [],
    };
  const steps: SolverStep[] = [];
  const solvedSides = Array.from(
    { length: n },
    (_, i) => inputSides[i] ?? null
  );
  const solvedAngles = Array.from(
    { length: n },
    (_, i) => inputAngles[i] ?? null
  );
  const values = (
    solved: (number | null)[],
    given: (number | null)[]
  ): PolygonValue[] =>
    solved.map((v, i) => ({
      value: v,
      state: given[i] != null ? "given" : v !== null ? "solved" : "unknown",
    }));
  const finish = (error?: string): SolverResult => {
    const complete =
      solvedSides.every((v): v is number => v !== null) &&
      solvedAngles.every((v): v is number => v !== null);
    let vertices =
      !error && complete
        ? reconstructVertices(solvedSides as number[], solvedAngles as number[])
        : [];
    if (!error && complete)
      error = validateReconstruction(
        solvedSides as number[],
        solvedAngles as number[],
        vertices,
        inputSides,
        inputAngles
      );
    if (error) vertices = [];
    return {
      sides: values(solvedSides, inputSides),
      angles: values(solvedAngles, inputAngles),
      steps,
      success: complete && !error,
      error:
        error ??
        (complete
          ? undefined
          : "Insufficient data — please provide more sides or angles."),
      vertices,
    };
  };
  if (inputSides.length !== n || inputAngles.length !== n) {
    return finish(
      "Polygon input must contain one side and angle per vertex; use null for unknown values."
    );
  }
  const initialError =
    validateValues(solvedSides, solvedAngles) ||
    validatePolygonAngles(solvedAngles);
  if (initialError) return finish(initialError);

  if (n === 3) {
    const sideLabels = vertexLabels.map(
      (label, i) => `${label}${vertexLabels[(i + 1) % n]}`
    );
    // Boundary [AB,BC,CA] -> opposite [BC,CA,AB], then map back.
    const res = solveTriangle(
      [inputSides[1], inputSides[2], inputSides[0]],
      inputAngles,
      {
        sides: [sideLabels[1], sideLabels[2], sideLabels[0]],
        angles: vertexLabels,
      }
    );
    solvedSides.splice(0, 3, res.sides[2], res.sides[0], res.sides[1]);
    solvedAngles.splice(0, 3, ...res.angles);
    steps.push(...res.steps);
    return finish(res.error);
  }
  if (solvedSides.every((s): s is number => s !== null)) {
    const scale = Math.max(...solvedSides);
    if (solvedSides.reduce((sum, s) => sum + s / scale, 0) <= 2) {
      return finish(
        "Polygon inequality violated — the longest side must be shorter than the sum of the other sides."
      );
    }
  }

  let fatalError: string | undefined;
  let pendingAmbiguity: string | undefined;
  const applyPolygonAngleSum = () => {
    const invalid = validatePolygonAngles(solvedAngles);
    if (invalid) {
      fatalError = invalid;
      return false;
    }
    if (solvedAngles.filter(a => a !== null).length !== n - 1) return false;
    const sum = solvedAngles.reduce<number>((total, a) => total + (a ?? 0), 0);
    const target = (n - 2) * 180;
    const ui = solvedAngles.indexOf(null);
    const val = target - sum;
    if (!validAngle(val)) {
      fatalError =
        "Invalid polygon angle sum — no valid missing angle remains.";
      return false;
    }
    solvedAngles[ui] = val;
    steps.push({
      law: "polygon_angle_sum",
      description: `Polygon angle sum: ∠${vertexLabels[ui]} = (${n}−2)×180° − (others)`,
      latex:
        `\\textbf{Polygon Angle Sum:}\\quad \\sum \\angle_i = (${n}-2) \\times 180^\\circ = ${target}^\\circ` +
        `\\\\ \\angle ${vertexLabels[ui]} = ${target}^\\circ - ${fmt(sum, 2)}^\\circ = ${fmt(val, 2)}^\\circ`,
      result: `∠${vertexLabels[ui]} = ${fmt(val, 2)}°`,
      solved: vertexLabels[ui],
      value: val,
    });
    return true;
  };
  applyPolygonAngleSum();

  // Triangle k is (V0,V(k+1),V(k+2)); side order is opposite indexing.
  // d[-1]=s[0], d[n-3]=s[n-1], with n-3 internal diagonals.
  const diagonals: (number | null)[] = new Array(n - 3).fill(null);
  const triAngles: Array<[number | null, number | null, number | null]> =
    Array.from({ length: n - 2 }, () => [null, null, null]);
  const getDiag = (k: number): number | null =>
    k === -1 ? solvedSides[0] : k === n - 3 ? solvedSides[n - 1] : diagonals[k];
  const setDiag = (k: number, value: number) => {
    // The first/last fan legs are polygon edges, not internal diagonals.
    const boundary = k === -1 ? 0 : k === n - 3 ? n - 1 : null;
    if (boundary !== null && solvedSides[boundary] === null) {
      solvedSides[boundary] = value;
      return true;
    }
    if (k >= 0 && k < n - 3 && diagonals[k] === null) {
      diagonals[k] = value;
      return true;
    }
    return false;
  };
  const getTriAngleAtV1 = (k: number) =>
    k === 0 ? solvedAngles[1] : triAngles[k][1];
  const getTriAngleAtV2 = (k: number) =>
    k === n - 3 ? solvedAngles[n - 1] : triAngles[k][2];
  const partialStep = (vi: number, parts: number[], val: number) => {
    steps.push({
      law: "angle_sum",
      description: `∠${vertexLabels[vi]} = partial angles from fan triangles`,
      latex: `\\angle ${vertexLabels[vi]} = ${parts.map(p => `${fmt(p, 2)}^\\circ`).join(" + ")} = ${fmt(val, 2)}^\\circ`,
      result: `∠${vertexLabels[vi]} = ${fmt(val, 2)}°`,
      solved: vertexLabels[vi],
      value: val,
    });
  };
  const propagateInteriorAngles = () => {
    let progress = false;
    for (let k = 0; k < n - 3; k++) {
      const vi = k + 2;
      const polyAngle = solvedAngles[vi],
        partA = triAngles[k][2],
        partB = triAngles[k + 1][1];
      if (polyAngle !== null && (partA === null) !== (partB === null)) {
        const val = polyAngle - (partA ?? partB)!;
        if (!validAngle(val)) {
          fatalError = `Conflicting polygon data — ∠${vertexLabels[vi]} leaves no valid angle for the adjacent fan triangle.`;
          return false;
        }
        if (partA === null) triAngles[k][2] = val;
        else triAngles[k + 1][1] = val;
        progress = true;
      }
      if (partA !== null && partB !== null) {
        const val = partA + partB;
        if (
          !validAngle(val) ||
          (polyAngle !== null && !sameAngle(val, polyAngle))
        ) {
          fatalError = `Conflicting polygon data — partial fan angles disagree with ∠${vertexLabels[vi]}.`;
          return false;
        }
        if (polyAngle === null) {
          solvedAngles[vi] = val;
          partialStep(vi, [partA, partB], val);
          progress = true;
        }
      }
    }
    // V0 belongs to every fan triangle, so its parts must also agree.
    const originParts = triAngles.map(a => a[0]);
    const originSum = originParts.reduce<number>((sum, a) => sum + (a ?? 0), 0);
    const missing = originParts.filter(a => a === null).length;
    if (missing === 0) {
      if (
        !validAngle(originSum) ||
        (solvedAngles[0] !== null && !sameAngle(originSum, solvedAngles[0]!))
      ) {
        fatalError = `Conflicting polygon data — fan angles disagree with ∠${vertexLabels[0]}.`;
        return false;
      }
      if (solvedAngles[0] === null) {
        solvedAngles[0] = originSum;
        partialStep(0, originParts as number[], originSum);
        progress = true;
      }
    } else if (missing === 1 && solvedAngles[0] !== null) {
      const val = solvedAngles[0]! - originSum;
      if (!validAngle(val)) {
        fatalError = `Conflicting polygon data — ∠${vertexLabels[0]} leaves no valid remaining fan angle.`;
        return false;
      }
      triAngles[originParts.indexOf(null)][0] = val;
      progress = true;
    }
    return progress;
  };

  let maxIter = (n - 2) * 8;
  let progress = true;
  while (progress && !fatalError && maxIter-- > 0) {
    progress = false;
    pendingAmbiguity = undefined;
    if (applyPolygonAngleSum()) progress = true;
    if (propagateInteriorAngles()) progress = true;
    if (fatalError) break;
    for (let k = 0; k < n - 2; k++) {
      const res = solveTriangle(
        [solvedSides[k + 1], getDiag(k), getDiag(k - 1)],
        [triAngles[k][0], getTriAngleAtV1(k), getTriAngleAtV2(k)],
        {
          sides: [
            `${vertexLabels[k + 1]}${vertexLabels[k + 2]}`,
            `${vertexLabels[0]}${vertexLabels[k + 2]}`,
            `${vertexLabels[0]}${vertexLabels[k + 1]}`,
          ],
          angles: [vertexLabels[0], vertexLabels[k + 1], vertexLabels[k + 2]],
        }
      );
      if (!res.success && res.errorKind === "invalid") {
        fatalError = `Fan triangle ${vertexLabels[0]}${vertexLabels[k + 1]}${vertexLabels[k + 2]}: ${res.error}`;
        break;
      }
      if (!res.success && res.errorKind === "ambiguous")
        pendingAmbiguity = res.error;
      // Insufficient/ambiguous results can still contain independent deductions.
      let triProgress = false;
      if (res.sides[0] !== null && solvedSides[k + 1] === null) {
        solvedSides[k + 1] = res.sides[0];
        triProgress = true;
      }
      if (res.sides[1] !== null && setDiag(k, res.sides[1])) triProgress = true;
      if (res.sides[2] !== null && setDiag(k - 1, res.sides[2]))
        triProgress = true;
      if (res.angles[0] !== null && triAngles[k][0] === null) {
        triAngles[k][0] = res.angles[0];
        triProgress = true;
      }
      if (res.angles[1] !== null) {
        if (k === 0 && solvedAngles[1] === null) {
          solvedAngles[1] = res.angles[1];
          triProgress = true;
        } else if (k > 0 && triAngles[k][1] === null) {
          triAngles[k][1] = res.angles[1];
          triProgress = true;
        }
      }
      if (res.angles[2] !== null) {
        if (k === n - 3 && solvedAngles[n - 1] === null) {
          solvedAngles[n - 1] = res.angles[2];
          triProgress = true;
        } else if (k < n - 3 && triAngles[k][2] === null) {
          triAngles[k][2] = res.angles[2];
          triProgress = true;
        }
      }
      if (triProgress) {
        steps.push(...res.steps);
        progress = true;
      }
    }
    if (!fatalError && propagateInteriorAngles()) progress = true;
  }
  if (!fatalError) applyPolygonAngleSum();
  return finish(fatalError ?? pendingAmbiguity);
}
