import { describe, expect, it } from "vitest";
import {
  reconstructVertices,
  solvePolygon,
  solveTriangle,
  type SolverResult,
} from "./solver";

type Point = { x: number; y: number };
const labels = { sides: ["a", "b", "c"], angles: ["A", "B", "C"] };
const emptyTriangle = [null, null, null];
const triangleAngles = [
  (Math.atan2(3, 4) * 180) / Math.PI,
  (Math.atan2(4, 3) * 180) / Math.PI,
  90,
];

// Independently measure coordinates rather than merely comparing solver arrays.
function measure(points: Point[]) {
  return {
    sides: points.map((p, i) => {
      const q = points[(i + 1) % points.length];
      return Math.hypot(q.x - p.x, q.y - p.y);
    }),
    angles: points.map((p, i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const next = points[(i + 1) % points.length];
      const ux = prev.x - p.x,
        uy = prev.y - p.y;
      const vx = next.x - p.x,
        vy = next.y - p.y;
      return (
        (Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * 180) /
        Math.PI
      );
    }),
  };
}

function expectValues(actual: (number | null)[], expected: number[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => {
    expect(value).not.toBeNull();
    expect(value!).toBeCloseTo(expected[i], 7);
  });
}

function expectPolygon(
  result: SolverResult,
  expected: ReturnType<typeof measure>
) {
  expect(result.error).toBeUndefined();
  expect(result.success).toBe(true);
  expectValues(
    result.sides.map(s => s.value),
    expected.sides
  );
  expectValues(
    result.angles.map(a => a.value),
    expected.angles
  );
  const measured = measure(result.vertices);
  expectValues(measured.sides, expected.sides);
  expectValues(measured.angles, expected.angles);
}

const basePoints = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 4 },
];
const base = measure(basePoints);

describe("solvePolygon triangle boundary/opposite-side mapping", () => {
  it("reconstructs all three 3–4–5 boundary edges and correctly located angles", () => {
    const result = solvePolygon(["A", "B", "C"], [3, 4, 5], emptyTriangle);
    expectPolygon(result, base);
    expect(result.sides.map(s => s.state)).toEqual(["given", "given", "given"]);
    expect(result.angles.map(a => a.state)).toEqual([
      "solved",
      "solved",
      "solved",
    ]);
    expect(result.vertices[0]).toEqual({ x: 0, y: 0 });
    expect(result.vertices[1]).toEqual({ x: 3, y: 0 });
    expect(result.vertices[2].x).toBeCloseTo(3, 8);
    expect(result.vertices[2].y).toBeCloseTo(4, 8);
    expect(result.steps.find(s => s.solved === "B")?.value).toBeCloseTo(90, 8);
  });

  const permutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const permutation of permutations) {
    it(`preserves measured geometry for arbitrary vertex/label permutation ${permutation.join("")}`, () => {
      const names = ["P", "頂點Q", "R′"];
      const expected = measure(permutation.map(i => basePoints[i]));
      expectPolygon(
        solvePolygon(
          permutation.map(i => names[i]),
          expected.sides,
          emptyTriangle
        ),
        expected
      );
    });
  }

  for (let i = 0; i < 3; i++) {
    it(`solves SAS at boundary vertex ${i}, with correctly labelled missing side`, () => {
      const sides: (number | null)[] = [...base.sides];
      const angles: (number | null)[] = [...emptyTriangle];
      const oppositeEdge = (i + 1) % 3;
      sides[oppositeEdge] = null;
      angles[i] = base.angles[i];
      const result = solvePolygon(["A", "B", "C"], sides, angles);
      expectPolygon(result, base);
      const edgeLabels = ["AB", "BC", "CA"];
      expect(
        result.steps.some(
          s => s.law === "cosine" && s.solved === edgeLabels[oppositeEdge]
        )
      ).toBe(true);
      expect(result.sides[oppositeEdge].state).toBe("solved");
    });
    it(`solves ASA using boundary side ${i}`, () => {
      const sides: (number | null)[] = [...emptyTriangle];
      const angles: (number | null)[] = [...emptyTriangle];
      sides[i] = base.sides[i];
      angles[i] = base.angles[i];
      angles[(i + 1) % 3] = base.angles[(i + 1) % 3];
      expectPolygon(solvePolygon(["A", "B", "C"], sides, angles), base);
    });
    it(`solves AAS using boundary side ${i}`, () => {
      const sides: (number | null)[] = [...emptyTriangle];
      const angles: (number | null)[] = [...emptyTriangle];
      sides[i] = base.sides[i];
      angles[i] = base.angles[i];
      angles[(i + 2) % 3] = base.angles[(i + 2) % 3];
      expectPolygon(solvePolygon(["A", "B", "C"], sides, angles), base);
    });
  }

  it("maps incomplete results back without changing nulls or value states", () => {
    const result = solvePolygon(
      ["A", "B", "C"],
      [3, null, null],
      emptyTriangle
    );
    expect(result.success).toBe(false);
    expect(result.sides).toEqual([
      { value: 3, state: "given" },
      { value: null, state: "unknown" },
      { value: null, state: "unknown" },
    ]);
    expect(result.angles.map(a => a.value)).toEqual(emptyTriangle);
    expect(result.vertices).toEqual([]);
  });
});

describe("solveTriangle solving and validation", () => {
  it("uses opposite indexing for SSS", () => {
    const result = solveTriangle([3, 4, 5], emptyTriangle, labels);
    expect(result.success).toBe(true);
    expectValues(result.angles, triangleAngles);
  });

  it("accepts consistent overdetermined data and preserves all given values", () => {
    const result = solveTriangle([3, 4, 5], triangleAngles, labels);
    expect(result.success).toBe(true);
    expect(result.sides).toEqual([3, 4, 5]);
    expect(result.angles).toEqual(triangleAngles);
    expect(result.steps).toEqual([]);
    expectPolygon(solvePolygon(["A", "B", "C"], base.sides, base.angles), base);
  });

  for (const value of [0, -1, NaN, Infinity, -Infinity]) {
    it(`rejects invalid side ${String(value)}`, () => {
      const result = solveTriangle([value, 4, 5], emptyTriangle, labels);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Invalid side/);
      expect(result.steps).toEqual([]);
      expect(result.angles).toEqual(emptyTriangle);
    });
  }

  for (const value of [0, -1, 180, 181, NaN, Infinity]) {
    it(`rejects invalid angle ${String(value)}`, () => {
      const result = solveTriangle(
        [null, null, 5],
        [value, null, null],
        labels
      );
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Invalid angle/);
      expect(result.steps).toEqual([]);
    });
  }

  for (const sides of [
    [1, 2, 3],
    [1, 2, 4],
    [5, 1, 1],
  ]) {
    it(`rejects triangle inequality/degeneracy ${sides.join(",")}`, () => {
      const result = solveTriangle(sides, emptyTriangle, labels);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Triangle inequality/);
      expect(result.angles).toEqual(emptyTriangle);
      expect(result.steps).toEqual([]);
    });
  }

  for (const angles of [
    [100, 80, null],
    [100, 90, null],
    [60, 60, 61],
  ]) {
    it(`rejects invalid angle sum ${angles.join(",")}, without clamping`, () => {
      const result = solveTriangle([3, null, null], angles, labels);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/angle sum/);
      expect(result.angles).toEqual(angles);
      expect(result.steps).toEqual([]);
    });
  }

  it("rejects all-six-known data with correct angle sum but conflicting shape", () => {
    const result = solveTriangle([3, 4, 5], [60, 60, 60], labels);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting/);
  });

  it("rejects a conflicting angle even when other angles are unknown", () => {
    const result = solveTriangle([3, 4, 5], [90, null, null], labels);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting/);
    expect(result.angles).toEqual([90, null, null]);
  });

  it("rejects overdetermined two-side/two-angle ratios", () => {
    const result = solveTriangle([3, 4, null], [60, 60, null], labels);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting.*sine rule/);
    expect(result.sides[2]).toBeNull();
  });

  it("retains angle-sum partial deductions for AAA but never invents a scale", () => {
    const result = solveTriangle(emptyTriangle, [50, 60, null], labels);
    expect(result.success).toBe(false);
    expect(result.errorKind).toBe("insufficient");
    expect(result.sides).toEqual(emptyTriangle);
    expect(result.angles).toEqual([50, 60, 70]);
    expect(result.steps).toHaveLength(1);
  });

  it("rejects malformed arrays", () => {
    expect(solveTriangle([3, 4], emptyTriangle, labels).success).toBe(false);
    expect(solveTriangle([3, 4, 5], [null], labels).success).toBe(false);
    expect(
      solveTriangle([3, 4, 5], emptyTriangle, { sides: ["a"], angles: ["A"] })
        .success
    ).toBe(false);
    expect(solvePolygon(["A", "B", "C"], [3, 4], emptyTriangle).success).toBe(
      false
    );
    expect(solvePolygon(["A", "B"], [3, 4], [90, 90]).success).toBe(false);
  });

  it("does not clamp a genuinely tiny positive SAS angle to 0.001°", () => {
    const result = solveTriangle([1, 1, null], [null, null, 0.0001], labels);
    expect(result.success).toBe(true);
    expect(result.angles[2]).toBe(0.0001);
    expect(result.sides[2]).toBeCloseTo(
      2 * Math.sin((0.0001 * Math.PI) / 180 / 2),
      10
    );
  });

  it("solves finite large-scale SSS without squaring overflow", () => {
    const result = solveTriangle([3e160, 4e160, 5e160], emptyTriangle, labels);
    expect(result.success).toBe(true);
    expectValues(result.angles, triangleAngles);
  });

  it("never returns a wrong complete solution for any of the 64 masks of one scalene triangle", () => {
    const allValues = [3, 4, 5, ...triangleAngles];
    for (let mask = 0; mask < 64; mask++) {
      const given = allValues.map((value, i) =>
        mask & (1 << i) ? value : null
      );
      const result = solveTriangle(given.slice(0, 3), given.slice(3), labels);
      if (result.success) {
        expectValues(result.sides, [3, 4, 5]);
        expectValues(result.angles, triangleAngles);
      } else {
        expect(result.errorKind).not.toBe("invalid");
      }
    }
  });
});

describe("SSA branches", () => {
  for (const permutation of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ]) {
    it(`reports both solutions for ambiguous SSA under opposite-index permutation ${permutation}`, () => {
      const sides = permutation.map(i => [7, 10, null][i]);
      const angles = permutation.map(i => [30, null, null][i]);
      const result = solveTriangle(sides, angles, labels);
      expect(result.success).toBe(false);
      expect(result.errorKind).toBe("ambiguous");
      expect(result.error).toMatch(
        /SSA ambiguous.*two triangles.*another side or angle.*acute or obtuse/
      );
      expect(result.sides).toEqual(sides);
      expect(result.angles).toEqual(angles);
      expect(result.steps).toEqual([]);
    });
  }

  it("reports ambiguous polygon SSA after boundary/opposite conversion", () => {
    const result = solvePolygon(
      ["P", "Q", "R"],
      [null, 7, 10],
      [30, null, null]
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/SSA ambiguous.*∠Q/);
    expect(result.sides.map(s => s.value)).toEqual([null, 7, 10]);
    expect(result.vertices).toEqual([]);
  });

  it("rejects impossible SSA sine ratio instead of clamping to a right angle", () => {
    const result = solveTriangle([2, 10, null], [30, null, null], labels);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Impossible SSA/);
    expect(result.angles).toEqual([30, null, null]);
  });

  it("rejects SSA when a known obtuse angle is opposite the smaller side", () => {
    const result = solveTriangle([5, 6, null], [120, null, null], labels);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Impossible SSA/);
  });

  it("solves the unique SSA triangle with a given obtuse angle", () => {
    const result = solveTriangle([10, 6, null], [120, null, null], labels);
    expect(result.success).toBe(true);
    const B =
      (Math.asin((6 * Math.sin((120 * Math.PI) / 180)) / 10) * 180) / Math.PI;
    expectValues(result.angles, [120, B, 180 - 120 - B]);
    expect(result.steps.some(s => s.law === "sine")).toBe(true);
    expectPolygon(
      solvePolygon(["A", "B", "C"], [null, 10, 6], [120, null, null]),
      measure(
        reconstructVertices(
          [result.sides[2]!, 10, 6],
          result.angles as number[]
        )
      )
    );
  });

  it("solves unique SSA when the supplementary branch would exceed 180°", () => {
    const result = solveTriangle([10, 6, null], [30, null, null], labels);
    expect(result.success).toBe(true);
    const B =
      (Math.asin((6 * Math.sin((30 * Math.PI) / 180)) / 10) * 180) / Math.PI;
    expectValues(result.angles, [30, B, 150 - B]);
  });

  it("recognizes the tangent/right-angle case as one solution, not two", () => {
    const result = solveTriangle([5, 10, null], [30, null, null], labels);
    expect(result.success).toBe(true);
    expectValues(result.angles, [30, 90, 60]);
  });

  it("accepts additional data selecting the obtuse branch of an ambiguous SSA", () => {
    const B =
      180 -
      (Math.asin((10 * Math.sin((30 * Math.PI) / 180)) / 7) * 180) / Math.PI;
    const result = solveTriangle([7, 10, null], [30, B, null], labels);
    expect(result.success).toBe(true);
    expect(result.angles[1]).toBeGreaterThan(90);
    expectValues(result.angles, [30, B, 150 - B]);
  });
});

describe("convex polygon fan triangulation and reconstruction consistency", () => {
  const squareLabels = ["A", "B", "C", "D"];
  const square = measure([
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
  ]);

  it("preserves a complete consistent square", () => {
    expectPolygon(
      solvePolygon(squareLabels, square.sides, square.angles),
      square
    );
  });

  it("derives a rectangle from two adjacent lengths and three right angles", () => {
    const expected = measure([
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
      { x: 0, y: 4 },
    ]);
    const result = solvePolygon(
      squareLabels,
      [3, 4, null, null],
      [90, 90, 90, null]
    );
    expectPolygon(result, expected);
    expect(
      result.steps.some(s => s.law === "polygon_angle_sum" && s.solved === "D")
    ).toBe(true);
  });

  it("absorbs a newly solved starting edge from the first fan triangle", () => {
    const expected = measure([
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
      { x: 0, y: 4 },
    ]);
    const result = solvePolygon(
      squareLabels,
      [null, null, 3, 4],
      [90, 90, 90, 90]
    );
    expectPolygon(result, expected);
    expect(result.sides[0].state).toBe("solved");
  });

  it("derives a square from all sides and one included fan angle", () => {
    expectPolygon(
      solvePolygon(squareLabels, square.sides, [null, 90, null, null]),
      square
    );
  });

  it("derives the origin angle from all fan parts", () => {
    const expected = measure([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 3, y: 2 },
      { x: 0, y: 3 },
    ]);
    expectPolygon(
      solvePolygon(squareLabels, expected.sides, [
        null,
        expected.angles[1],
        null,
        null,
      ]),
      expected
    );
  });

  it("solves an irregular convex pentagon through shared fan diagonals", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 5, y: 2 },
      { x: 3, y: 5 },
      { x: 0, y: 3 },
    ];
    const expected = measure(points);
    const result = solvePolygon(
      ["P", "Q", "R", "S", "T"],
      expected.sides,
      expected.angles.map((a, i) => (i === 0 ? null : a))
    );
    expectPolygon(result, expected);
  });

  it("rejects a full equal-angle rectangle whose supplied closing side is too long", () => {
    const result = solvePolygon(squareLabels, [3, 4, 3, 5], [90, 90, 90, 90]);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting|close|triangle/i);
    expect(result.vertices).toEqual([]);
  });

  it("rejects contradictory endpoint angles even when the total is correct", () => {
    const result = solvePolygon(squareLabels, square.sides, [80, 90, 90, 100]);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting|close/i);
    expect(result.vertices).toEqual([]);
  });

  it("rejects a provided interior angle smaller than its derived fan part", () => {
    const result = solvePolygon(squareLabels, square.sides, [150, 90, 10, 110]);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Conflicting/);
    expect(result.vertices).toEqual([]);
  });

  it("rejects full angle sums that do not total (n−2)×180°", () => {
    const result = solvePolygon(squareLabels, square.sides, [90, 90, 90, 80]);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/polygon angle sum/);
    expect(result.steps).toEqual([]);
  });

  it("rejects an impossible missing convex angle without clamping", () => {
    const result = solvePolygon(
      squareLabels,
      [null, null, null, null],
      [30, 30, 30, null]
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/polygon angle sum/);
    expect(result.angles[3]).toEqual({ value: null, state: "unknown" });
    expect(result.steps).toEqual([]);
  });

  it("rejects polygon inequality even before all angles are known", () => {
    const result = solvePolygon(
      squareLabels,
      [1, 1, 1, 4],
      [null, null, null, null]
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Polygon inequality/);
  });

  it("rejects invalid polygon side/angle values", () => {
    expect(
      solvePolygon(squareLabels, [2, 2, 2, -2], square.angles).error
    ).toMatch(/Invalid side/);
    expect(
      solvePolygon(squareLabels, square.sides, [90, 90, Infinity, null]).error
    ).toMatch(/Invalid angle/);
    expect(
      solvePolygon(squareLabels, square.sides, [90, 90, 270, null]).error
    ).toMatch(/Only convex/);
  });

  it("retains independent partial deductions without claiming success", () => {
    const result = solvePolygon(
      squareLabels,
      [2, null, null, null],
      [90, 90, 90, null]
    );
    expect(result.success).toBe(false);
    expect(result.angles[3]).toEqual({ value: 90, state: "solved" });
    expect(result.sides.map(s => s.value)).toEqual([2, null, null, null]);
    expect(result.vertices).toEqual([]);
  });

  it("guards the standalone reconstruction helper against malformed values", () => {
    expect(reconstructVertices([1, 2], [60, 60])).toEqual([]);
    expect(reconstructVertices([1, 2, 3], [60])).toEqual([]);
    expect(reconstructVertices([1, -2, 3], [60, 60, 60])).toEqual([]);
  });
});
