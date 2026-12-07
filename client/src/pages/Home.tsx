/**
 * Home.tsx — Solid Geometry Calculator
 *
 * Design: Deep Tech Dark
 * - Background: #0a0e1a (deepest navy)
 * - Panels: #0f1629
 * - Accent: #00d4ff (cyan)
 * - Values: #ffb800 (amber)
 * - Success: #00ff9d (green)
 * - Fonts: Space Grotesk + JetBrains Mono
 *
 * Workflow:
 *   Step 1: Name vertices → input sides & angles → auto-solve with LaTeX steps → 2D diagram
 *   Step 2: Build 3D solid → 3D viewer + volume + dihedral angles (click to select)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { Link } from "wouter";
import { useIsMobile } from "@/hooks/useMobile";
import { useLang } from "@/contexts/LangContext";
import BaseCanvas2D, { type CenterVisibility, type BaseCanvas2DHandle } from "@/components/BaseCanvas2D";
import SolidViewer, { type SolidViewerHandle } from "@/components/SolidViewer";
import { generatePDFReport } from "@/lib/pdfReport";
import KaTeXRenderer from "@/components/KaTeXRenderer";
import DihedralUnfold2D from "@/components/DihedralUnfold2D";
import SolidNet2D from "@/components/SolidNet2D";
import DerivationDialog from "@/components/DerivationDialog";
import QuestionImportDialog from "@/components/QuestionImportDialog";
import type { ImportedQuestionModel } from "@/lib/questionImport";
import VectorMethodPanel from "@/components/VectorMethodPanel";
import VectorAngleDiagram from "@/components/VectorAngleDiagram";
import { analyzePlanePair, type VectorAngleChoice } from "@/lib/vectorGeometry";
import { toast } from "sonner";
import {
  computeBase,
  computeSolid,
  computeCenters,
  getFaceColor,
  CENTER_COLORS,
  linePlaneAngle as computeLinePlaneAngle,
  getSolidEdges,
  type NamedPoint,
  type SolidType,
  type Face3D,
  inverseDihedralByHeight,
  type InverseDihedralResult,
} from "@/lib/geometry";
import { solvePolygon, type SolverResult } from "@/lib/solver";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Plus, RotateCcw, Trash2, ArrowRight, ArrowLeft,
  MousePointerClick, ChevronDown, ChevronUp, CheckCircle2, AlertCircle,
  FileDown, Loader2, BookOpen, FileUp, Play, X
} from "lucide-react";

// ── Presets ───────────────────────────────────────────────────────────────────
const PRESETS: Record<string, NamedPoint[]> = {
  "3": [{ label: "A", x: 0, y: 0 }, { label: "B", x: 4, y: 0 }, { label: "C", x: 2, y: 3 }],
  "4": [{ label: "A", x: 0, y: 0 }, { label: "B", x: 4, y: 0 }, { label: "C", x: 4, y: 3 }, { label: "D", x: 0, y: 3 }],
  "5": [{ label: "A", x: 0, y: 0 }, { label: "B", x: 4, y: 0 }, { label: "C", x: 5, y: 3 }, { label: "D", x: 2, y: 5 }, { label: "E", x: -1, y: 3 }],
  "6": [{ label: "A", x: 2, y: 0 }, { label: "B", x: 4, y: 1 }, { label: "C", x: 4, y: 3 }, { label: "D", x: 2, y: 4 }, { label: "E", x: 0, y: 3 }, { label: "F", x: 0, y: 1 }],
};

const CENTER_KEYS = ["centroid", "circumcenter", "incenter", "orthocenter"] as const;
type CenterKey = (typeof CENTER_KEYS)[number];
const CENTER_SYMBOL: Record<CenterKey, string> = { centroid: "G", circumcenter: "O", incenter: "I", orthocenter: "H" };

// ── Tokens ────────────────────────────────────────────────────────────────────
const T = {
  bg: "#0a0e1a", panel: "#0f1629", card: "#141d35", input: "#1a2540",
  borderDim: "#1e2d4a", borderMid: "#263554", borderHi: "#2e4070",
  textHi: "#e8f0ff", textMid: "#8899bb", textDim: "#3d5070",
  cyan: "#00d4ff", cyanDim: "#0099bb", cyanGlow: "rgba(0,212,255,0.12)",
  green: "#00ff9d", amber: "#ffb800", rose: "#ff4466", violet: "#8b5cf6",
  mono: "'JetBrains Mono', monospace", sans: "'Space Grotesk', sans-serif",
};

const fmt = (n: number, dp = 4) => n.toFixed(dp);

export default function Home() {

  const { t, lang, setLang } = useLang();
  const isMobile = useIsMobile();
  // Mobile: which panel is active (left=input, center=canvas, right=results)
  const [mobilePanel, setMobilePanel] = useState<"input" | "canvas" | "results">("canvas");
  // ── State ─────────────────────────────────────────────────────────────────
  const [step, setStep] = useState<1 | 2>(1);
  const [points, setPoints] = useState<NamedPoint[]>(PRESETS["3"]);
  // A solved side/angle set may offer a reconstructed preview. Once the teacher
  // drags a point, the hand-drawn shape takes precedence until inputs change.
  const [manualPointLayout, setManualPointLayout] = useState(false);
  const [solidType, setSolidType] = useState<SolidType>("prism");
  const [height, setHeight] = useState<number>(5);
  const [apexLabel, setApexLabel] = useState<string>("A'");
  const [topLabels, setTopLabels] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(true);

  // Solver inputs retain numerical values; text states additionally preserve
  // symbolic expressions such as 3k or 2(k-1) when a problem is parameterised.
  const [inputSides, setInputSides] = useState<(number | null)[]>([3, 4, 5]);
  const [inputAngles, setInputAngles] = useState<(number | null)[]>([null, null, null]);
  const [sideExpressions, setSideExpressions] = useState<string[]>(["3", "4", "5"]);
  const [angleExpressions, setAngleExpressions] = useState<string[]>(["", "", ""]);
  const [parameterK, setParameterK] = useState<string>("");

  // Centers
  const [centerVis, setCenterVis] = useState<CenterVisibility>({
    centroid: false, circumcenter: false, incenter: false, orthocenter: false,
    circumcircle: false, incircle: false, eulerLine: false,
  });

  // Dihedral
  const [faceAIdx, setFaceAIdx] = useState<number>(0);
  const [faceBIdx, setFaceBIdx] = useState<number>(1);
  const [clickSelectStep, setClickSelectStep] = useState<0 | 1>(0);

  // Steps expanded
  const [expandedStep, setExpandedStep] = useState<number | null>(null);

  // Line-plane angle
  const [lpEdgeIdx, setLpEdgeIdx] = useState<number>(0);
  const [lpFaceIdx, setLpFaceIdx] = useState<number>(0);

  // Step 2 right-panel tab
  const [step2Tab, setStep2Tab] = useState<"volume" | "faces" | "matrix" | "linePlane" | "unfold" | "net" | "vectors">("volume");
  // Optional extension: the original geometric view remains the default.
  const [vectorView, setVectorView] = useState(false);
  const [vectorChoice, setVectorChoice] = useState<VectorAngleChoice>("acute");
  const [showNormalVectors, setShowNormalVectors] = useState(true);
  const [showVectorGeometry, setShowVectorGeometry] = useState(false);

  // Vertex 3D overrides (label -> {x, y, z})
  const [vertex3D, setVertex3D] = useState<Record<string, { x: number; y: number; z: number }>>({});
  const [apexOverride, setApexOverride] = useState<{ x: number; y: number; z: number } | null>(null);
  const [showVertexXYZ, setShowVertexXYZ] = useState(false);

  // Inverse dihedral
  const [invTargetAngle, setInvTargetAngle] = useState<string>("60");
  const [invResult, setInvResult] = useState<InverseDihedralResult | null>(null);
  const [invSolving, setInvSolving] = useState(false);
  const [invShowSteps, setInvShowSteps] = useState(false);
  // PDF export refs (handlers defined after computed values below)
  const [exporting, setExporting] = useState(false);
  const canvas2DRef = useRef<BaseCanvas2DHandle>(null);
  const canvas3DRef = useRef<SolidViewerHandle>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [derivationOpen, setDerivationOpen] = useState(false);
  const [importedSource, setImportedSource] = useState<string | null>(null);
  const [importedConstraintsOnly, setImportedConstraintsOnly] = useState(false);

  // ── Sync points count with solver inputs ──────────────────────────────────
  const syncInputArrays = (n: number) => {
    setInputSides((prev) => {
      const next = [...prev];
      while (next.length < n) next.push(null);
      return next.slice(0, n);
    });
    setInputAngles((prev) => {
      const next = [...prev];
      while (next.length < n) next.push(null);
      return next.slice(0, n);
    });
    setSideExpressions((prev) => {
      const next = [...prev];
      while (next.length < n) next.push("");
      return next.slice(0, n);
    });
    setAngleExpressions((prev) => {
      const next = [...prev];
      while (next.length < n) next.push("");
      return next.slice(0, n);
    });
  };

  // ── Solver ────────────────────────────────────────────────────────────────
  // ── Symbolic parameter k ──────────────────────────────────────────────
  const normalizedK = useMemo(() => {
    const parsed = Number(parameterK);
    return parameterK.trim() !== "" && Number.isFinite(parsed) ? parsed : null;
  }, [parameterK]);

  const hasK = (value: string) => /k/i.test(value);
  const evaluateParameterExpression = useCallback((raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const compact = trimmed.replace(/\s+/g, "").replace(/−/g, "-");
    // Accept elementary arithmetic only. Normalize implicit multiplication:
    // 3k → 3*k, 2(k-1) → 2*(k-1), (k+1)2 → (k+1)*2.
    if (!/^[0-9kK+\-*/^().]+$/.test(compact)) return null;
    if (hasK(compact) && normalizedK === null) return null;
    const js = compact
      .replace(/\^/g, "**")
      .replace(/(\d|\))(?=k|K|\()/g, "$1*")
      .replace(/(k|K|\))(?=\d|\()/g, "$1*");
    try {
      const value = Function("k", `"use strict"; return (${js});`)(normalizedK ?? 0);
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }, [normalizedK]);

  const unresolvedK = useMemo(
    () => normalizedK === null && [...sideExpressions, ...angleExpressions].some((value) => hasK(value)),
    [normalizedK, sideExpressions, angleExpressions],
  );

  const symbolicPerimeter = useMemo(() => {
    if (!unresolvedK) return null;
    const terms = sideExpressions.slice(0, points.length).map((value) => value.trim() || "?");
    return terms.length ? terms.join(" + ") : null;
  }, [unresolvedK, sideExpressions, points.length]);

  const solverResult: SolverResult | null = useMemo(() => {
    if (points.length < 3) return null;
    const n = points.length;
    const sides = inputSides.slice(0, n);
    const angles = inputAngles.slice(0, n);
    return solvePolygon(points.map((p) => p.label), sides, angles);
  }, [points, inputSides, inputAngles, parameterK, sideExpressions, angleExpressions]);

  // Sync solved coordinates back to points for 2D display
  const displayPoints: NamedPoint[] = useMemo(() => {
    // Imported underdetermined data retains labels for the input grid, but
    // internal placeholder coordinates must never be drawn or measured.
    if (importedConstraintsOnly && (!solverResult?.success || unresolvedK)) return [];
    let base: NamedPoint[];
    if (!manualPointLayout && solverResult?.success && solverResult.vertices.length === points.length) {
      base = points.map((p, i) => ({
        ...p,
        x: solverResult.vertices[i].x,
        y: solverResult.vertices[i].y,
      }));
    } else {
      base = points;
    }
    // Apply vertex3D overrides (x/y/z)
    return base.map((p) => {
      const ov = vertex3D[p.label];
      if (!ov) return p;
      return { ...p, x: ov.x, y: ov.y, z: ov.z };
    });
  }, [solverResult, points, vertex3D, manualPointLayout, importedConstraintsOnly, unresolvedK]);

  // ── Geometry from solved/display points ──────────────────────────────────
  const baseResult = useMemo(() => {
    if (displayPoints.length < 3) return null;
    return computeBase(displayPoints);
  }, [displayPoints]);

  // A direct drag makes the rendered vertices the source of truth.  In that
  // mode every displayed numerical value comes from those coordinates rather
  // than from an older side/angle constraint set.
  const isLiveMeasurement = manualPointLayout || Object.keys(vertex3D).length > 0;

  useEffect(() => {
    if (!isLiveMeasurement || !baseResult) return;
    const measuredSides = baseResult.edgeLengths.map((value) => Number(value.toFixed(4)));
    const measuredAngles = baseResult.angles.map((value) => Number(value.toFixed(3)));
    const sameValues = (previous: (number | null)[], next: number[]) =>
      previous.length === next.length && previous.every((value, index) => value !== null && Math.abs(value - next[index]) < 1e-6);
    const sameExpressions = (previous: string[], next: number[]) =>
      previous.length === next.length && previous.every((value, index) => value === String(next[index]));

    // Keep the left data grid in sync too. React batches these updates during
    // a drag, while dashboard reads from baseResult immediately in the same frame.
    // Returning the old array for equal values is essential: baseResult is a new
    // memo object after each render, so allocating identical expression arrays
    // here would otherwise trigger an infinite render cycle.
    setInputSides((previous) => sameValues(previous, measuredSides) ? previous : measuredSides);
    setInputAngles((previous) => sameValues(previous, measuredAngles) ? previous : measuredAngles);
    setSideExpressions((previous) => sameExpressions(previous, measuredSides) ? previous : measuredSides.map(String));
    setAngleExpressions((previous) => sameExpressions(previous, measuredAngles) ? previous : measuredAngles.map(String));
  }, [isLiveMeasurement, baseResult]);

  useEffect(() => {
    if (isLiveMeasurement) return;
    setInputSides((previous) => sideExpressions.map((expression, index) => {
      const value = evaluateParameterExpression(expression);
      return previous[index] === value ? previous[index] : value;
    }));
    setInputAngles((previous) => angleExpressions.map((expression, index) => {
      const value = evaluateParameterExpression(expression);
      return previous[index] === value ? previous[index] : value;
    }));
  }, [parameterK, sideExpressions, angleExpressions, evaluateParameterExpression, isLiveMeasurement]);

  const centersResult = useMemo(() => {
    if (unresolvedK || displayPoints.length < 3) return null;
    return computeCenters(displayPoints);
  }, [displayPoints, unresolvedK]);

  const solidResult = useMemo(() => {
    if (unresolvedK || height <= 0 || displayPoints.length < 3) return null;
    return computeSolid(displayPoints, solidType, height, apexLabel, apexOverride, topLabels);
  }, [displayPoints, solidType, height, apexLabel, apexOverride, topLabels, unresolvedK]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const updateLabel = useCallback((i: number, label: string) => {
    const nextLabel = label.slice(0, 6);
    setPoints((prev) => {
      const oldLabel = prev[i]?.label;
      const next = [...prev];
      if (!next[i]) return prev;
      next[i] = { ...next[i], label: nextLabel };
      if (oldLabel && oldLabel !== nextLabel) {
        setVertex3D((overrides) => {
          if (!overrides[oldLabel]) return overrides;
          const revised = { ...overrides, [nextLabel]: overrides[oldLabel] };
          delete revised[oldLabel];
          return revised;
        });
      }
      return next;
    });
  }, []);

  const movePoint = useCallback((i: number, x: number, y: number) => {
    // Freeze the currently rendered solved shape, not the older preset. This
    // prevents the other vertices jumping back on the first pointer movement.
    setPoints(displayPoints.map((point, index) => index === i ? { ...point, x, y } : { ...point }));
    setVertex3D({});
    setManualPointLayout(true);
  }, [displayPoints]);

  const addPoint = () => {
    if (points.length >= 6) return;
    setManualPointLayout(true);
    setTopLabels([]);
    const used = new Set(points.map((p) => p.label));
    let lbl = "";
    for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") { if (!used.has(c)) { lbl = c; break; } }
    if (!lbl) lbl = `P${points.length + 1}`;
    const n = points.length + 1;
    setPoints((prev) => [...prev, { label: lbl, x: 0, y: 0 }]);
    syncInputArrays(n);
  };

  const removePoint = (i: number) => {
    if (points.length <= 3) return;
    setManualPointLayout(true);
    const n = points.length - 1;
    setPoints((prev) => prev.filter((_, idx) => idx !== i));
    setTopLabels((prev) => prev.filter((_, idx) => idx !== i));
    setInputSides((prev) => prev.filter((_, idx) => idx !== i).slice(0, n));
    setInputAngles((prev) => prev.filter((_, idx) => idx !== i).slice(0, n));
    setSideExpressions((prev) => prev.filter((_, idx) => idx !== i).slice(0, n));
    setAngleExpressions((prev) => prev.filter((_, idx) => idx !== i).slice(0, n));
  };

  const applyPreset = (n: string) => {
    setManualPointLayout(false);
    setImportedConstraintsOnly(false);
    setImportedSource(null);
    setVertex3D({});
    setApexOverride(null);
    setPoints(PRESETS[n]);
    setTopLabels([]);
    const count = Number(n);
    setInputSides(new Array(count).fill(null));
    setInputAngles(new Array(count).fill(null));
    setSideExpressions(new Array(count).fill(""));
    setAngleExpressions(new Array(count).fill(""));
    setParameterK("");
  };

  const toggleCenter = (key: keyof CenterVisibility) => {
    setCenterVis((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleFaceClick = useCallback((faceIdx: number) => {
    if (clickSelectStep === 0) { setFaceAIdx(faceIdx); setClickSelectStep(1); }
    else { if (faceIdx !== faceAIdx) setFaceBIdx(faceIdx); setClickSelectStep(0); }
  }, [clickSelectStep, faceAIdx]);

  // ── Dihedral ──────────────────────────────────────────────────────────────
  const faces = solidResult?.faces ?? [];
  const dihedralDeg = solidResult && faces.length > 1 && faceAIdx !== faceBIdx
    ? (solidResult.dihedralMatrix[faceAIdx]?.[faceBIdx] ?? 0) : 0;
  const dihedralRad = (dihedralDeg * Math.PI) / 180;
  const vectorAnalysis = useMemo(() => analyzePlanePair(faces[faceAIdx], faces[faceBIdx]), [solidResult, faceAIdx, faceBIdx]);
  const selectedFaceIndices = useMemo(() => step2Tab === "linePlane" || faceAIdx === faceBIdx ? [] : [faceAIdx, faceBIdx], [step2Tab, faceAIdx, faceBIdx]);

  // ── Inverse dihedral solve ────────────────────────────────────────────────
  const handleInverseSolve = useCallback(() => {
    const target = parseFloat(invTargetAngle);
    if (isNaN(target) || target <= 0 || target >= 180) return;
    if (faceAIdx === faceBIdx) return;
    setInvSolving(true);
    setInvResult(null);
    // Use setTimeout to allow UI to update before heavy computation
    setTimeout(() => {
      const result = inverseDihedralByHeight(
        displayPoints, solidType, faceAIdx, faceBIdx, target, apexLabel
      );
      setInvResult(result);
      // Apply the found height to the main solid
      if (result.found && result.height !== null) {
        setHeight(result.height);
      }
      setInvSolving(false);
    }, 20);
  }, [invTargetAngle, faceAIdx, faceBIdx, displayPoints, solidType, apexLabel]);

  // ── Vertex drag (3D) ────────────────────────────────────────────────────
  const handleVertexDrag = useCallback((label: string, newX: number, newY: number, newZ: number) => {
    const rounded = (value: number) => parseFloat(value.toFixed(3));
    const isBase = displayPoints.some((p) => p.label === label);
    if (isBase) {
      setPoints(displayPoints.map(point => ({ ...point })));
      setManualPointLayout(true);
      setVertex3D((prev) => ({
        ...prev,
        [label]: { x: rounded(newX), y: rounded(newY), z: rounded(newZ) },
      }));
      return;
    }

    if (solidType === "prism") {
      // A prism keeps corresponding top/base vertices aligned. Dragging a top
      // point therefore edits its matching base point in x/y; Shift/elevation
      // movement updates the common prism height.
      const topIndex = displayPoints.findIndex((p, i) => (topLabels[i] || `${p.label}'`) === label);
      const baseLabel = displayPoints[topIndex]?.label;
      const base = displayPoints.find((point) => point.label === baseLabel);
      if (base) {
        setPoints(displayPoints.map(point => ({ ...point })));
        setManualPointLayout(true);
        setVertex3D((prev) => ({
          ...prev,
          [baseLabel]: { x: rounded(newX), y: rounded(newY), z: base.z ?? 0 },
        }));
        const baseZ = base.z ?? 0;
        if (Math.abs(newZ - (baseZ + height)) > 0.01) setHeight(Math.max(0.1, parseFloat((newZ - baseZ).toFixed(2))));
      }
      return;
    }

    // Pyramid apex is a genuine free point. Update it independently so the
    // faces and all derived measurements rebuild with the new shape.
    if (solidType === "pyramid" && label === apexLabel) {
      setApexOverride({ x: rounded(newX), y: rounded(newY), z: rounded(newZ) });
      const meanBaseZ = displayPoints.reduce((sum, point) => sum + (point.z ?? 0), 0) / Math.max(1, displayPoints.length);
      setHeight(Math.max(0.1, parseFloat((newZ - meanBaseZ).toFixed(2))));
    }
  }, [displayPoints, solidType, apexLabel, topLabels, height]);

  // ── Line-plane angle ──────────────────────────────────────────────────────
  const solidEdges = useMemo(() => {
    if (!solidResult) return [];
    return getSolidEdges(displayPoints, solidType, apexLabel, topLabels);
  }, [solidResult, displayPoints, solidType, apexLabel, topLabels]);

  const lpAngleDeg = useMemo(() => {
    if (!solidResult || solidEdges.length === 0 || faces.length === 0) return null;
    const edge = solidEdges[lpEdgeIdx];
    const face = faces[lpFaceIdx];
    if (!edge || !face) return null;
    // Find 3D positions of edge endpoints
    const allVerts3D: Record<string, { x: number; y: number; z: number }> = {};
    const n = displayPoints.length;
    displayPoints.forEach((p) => { allVerts3D[p.label] = { x: p.x, y: p.y, z: p.z ?? 0 }; });
    if (solidType === "prism") {
      displayPoints.forEach((p, i) => { allVerts3D[topLabels[i] || `${p.label}'`] = { x: p.x, y: p.y, z: (p.z ?? 0) + height }; });
    } else {
      const cx = displayPoints.reduce((s, p) => s + p.x, 0) / n;
      const cy = displayPoints.reduce((s, p) => s + p.y, 0) / n;
      allVerts3D[apexLabel] = apexOverride ?? { x: cx, y: cy, z: height };
    }
    const p1 = allVerts3D[edge.v1];
    const p2 = allVerts3D[edge.v2];
    if (!p1 || !p2) return null;
    return computeLinePlaneAngle(p1, p2, face.normal);
  }, [solidResult, solidEdges, faces, lpEdgeIdx, lpFaceIdx, displayPoints, solidType, apexLabel, topLabels, height, apexOverride]);

  const lpHighlightEdge = useMemo((): [string, string] | null => {
    if (solidEdges.length === 0) return null;
    const e = solidEdges[lpEdgeIdx];
    return e ? [e.v1, e.v2] : null;
  }, [solidEdges, lpEdgeIdx]);

  // ── Side/angle input helpers ──────────────────────────────────────────────
  const n = points.length;
  const sideLabel = (i: number) => `${points[i].label}${points[(i + 1) % n].label}`;
  const angleLabel = (i: number) => points[i].label;

  const setSide = (i: number, v: string) => {
    setManualPointLayout(false);
    setVertex3D({});
    setSideExpressions((prev) => { const next = [...prev]; next[i] = v; return next; });
    const value = evaluateParameterExpression(v);
    setInputSides((prev) => { const next = [...prev]; next[i] = value; return next; });
  };
  const setAngle = (i: number, v: string) => {
    setManualPointLayout(false);
    setVertex3D({});
    setAngleExpressions((prev) => { const next = [...prev]; next[i] = v; return next; });
    const value = evaluateParameterExpression(v);
    setInputAngles((prev) => { const next = [...prev]; next[i] = value; return next; });
  };

  const applyImportedQuestion = useCallback((model: ImportedQuestionModel) => {
    // Apply as one event: clear stale 3D overrides / selections and never use
    // a former question's height to build an incomplete imported solid.
    const constraintsOnly = model.points.length === 0;
    setImportedConstraintsOnly(constraintsOnly);
    setPoints(constraintsOnly ? (model.vertexLabels ?? []).map(label => ({ label, x: 0, y: 0 })) : model.points.map(point => ({ ...point })));
    setManualPointLayout(model.mode === "coordinates");
    setVertex3D({});
    setParameterK(model.parameterK);
    setSideExpressions(model.sideExpressions);
    setAngleExpressions(model.angleExpressions);
    setInputSides(model.sideExpressions.map(value => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null));
    setInputAngles(model.angleExpressions.map(value => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null));
    if (model.solidType) setSolidType(model.solidType);
    setHeight(model.height ?? 0);
    setApexLabel(model.apexLabel ?? (model.solidType === "pyramid" ? "P" : "A'"));
    setApexOverride(model.apexOverride ?? null);
    setTopLabels(model.topLabels ?? []);
    setFaceAIdx(0); setFaceBIdx(1); setLpEdgeIdx(0); setLpFaceIdx(0);
    setInvResult(null); setClickSelectStep(0);
    setStep(model.solidType && model.height !== null && model.mode !== "symbolic" ? 2 : 1);
    setMobilePanel("canvas");
    setImportedSource(model.source);
    setImportOpen(false);
    toast.success(lang === "zh" ? (constraintsOnly ? "已導入條件；請補充資料或指定 k 後建模。" : "已按核對後的題目資料建立模型。") : (constraintsOnly ? "Conditions imported. Add information or set k to build a model." : "Model created from the reviewed question data."));
  }, [lang]);

  // ── PDF Export ──────────────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 80));
      await generatePDFReport({
        lang,
        points: displayPoints,
        solidType,
        height,
        apexLabel,
        solverResult,
        baseResult,
        solidResult: solidResult ?? null,
        canvas2DRef: canvas2DRef.current?.getCanvas() ?? null,
        canvas3DRef: canvas3DRef.current?.getCanvas() ?? null,
      });
    } finally {
      setExporting(false);
    }
  }, [lang, displayPoints, solidType, height, apexLabel, solverResult, baseResult, solidResult]);

  // ── Render ──────────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ background: T.bg, color: T.textHi, fontFamily: T.sans, display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>

            {/* ── Header ── */}
      <header style={{ background: T.panel, borderBottom: `1px solid ${T.borderDim}`, boxShadow: "0 1px 12px rgba(0,0,0,0.4)", flexShrink: 0 }}
        className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <div style={{
            width: 30, height: 30, borderRadius: 7, flexShrink: 0,
            background: "linear-gradient(135deg, #00b8d9 0%, #0050aa 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontWeight: 900, fontSize: 15, color: "#fff",
            boxShadow: "0 0 16px rgba(0,212,255,0.3)",
          }}>Σ</div>
          {!isMobile && (
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: T.textHi, letterSpacing: "0.02em" }}>
                {t.appTitle}
              </div>
              <div style={{ fontSize: 10, color: T.textDim, fontFamily: T.mono }}>
                Solid Geometry Calculator
              </div>
            </div>
          )}
        </div>
        {/* Step tabs */}
        <div className="flex items-center gap-1.5" style={{ fontSize: isMobile ? 11 : 12 }}>
          {[1, 2].map((s) => (
            <button key={s} onClick={() => { if (s === 2 && displayPoints.length < 3) return; setStep(s as 1 | 2); }}
              style={{
                padding: isMobile ? "4px 10px" : "5px 14px", borderRadius: 20, fontWeight: 700,
                background: step === s ? (s === 1 ? T.cyan : T.amber) : T.card,
                color: step === s ? "#000d1a" : T.textMid,
                border: `1px solid ${step === s ? (s === 1 ? T.cyan : T.amber) : T.borderMid}`,
                boxShadow: step === s ? `0 0 12px ${s === 1 ? "rgba(0,212,255,0.3)" : "rgba(255,184,0,0.3)"}` : "none",
                transition: "all 0.2s",
              }}>
              {s === 1 ? t.step1Label : t.step2Label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/formula"
            title={lang === "zh" ? "公式參考頁" : "Formula Reference"}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-slate-800"
            style={{ borderColor: T.cyan + "55", color: T.cyan, background: "transparent" }}
          >
            <BookOpen size={12} />
            {!isMobile && (lang === "zh" ? "公式" : "Formulas")}
          </Link>
          {/* Export PDF button */}
          <button
            onClick={handleExport}
            disabled={exporting || !solverResult}
            title={lang === "zh" ? "匯出計算報告 PDF" : "Export PDF Report"}
            style={{
              fontSize: 11, padding: "4px 10px", borderRadius: 6,
              border: `1px solid ${exporting ? T.amber + "88" : T.amber + "55"}`,
              color: exporting ? T.amber : T.amber + "cc",
              background: exporting ? "rgba(255,184,0,0.08)" : "transparent",
              fontWeight: 600, display: "flex", alignItems: "center", gap: 4,
              transition: "all 0.2s",
              opacity: !solverResult ? 0.35 : 1,
            }}
            className="hover:bg-amber-900/20 disabled:cursor-not-allowed"
          >
            {exporting
              ? <Loader2 size={12} className="animate-spin" />
              : <FileDown size={12} />}
            {!isMobile && (lang === "zh" ? "匯出 PDF" : "Export PDF")}
          </button>
          <button onClick={() => setLang(lang === "zh" ? "en" : "zh")}
            style={{
              fontSize: 11, padding: "4px 10px", borderRadius: 6,
              border: `1px solid ${T.borderMid}`, color: T.cyan,
              background: "transparent", fontWeight: 600,
            }}>
            {t.langSwitch}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2" style={{ background: T.panel, borderColor: T.borderDim, flexShrink: 0 }}>
        <button onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-cyan-950" style={{ border: `1px solid ${T.cyan}66`, color: T.cyan }}><FileUp size={14}/>{lang === "zh" ? "導入題目" : "Import question"}</button>
        <button onClick={() => setDerivationOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-amber-950" style={{ border: `1px solid ${T.amber}66`, color: T.amber }}><Play size={14}/>{lang === "zh" ? "動畫推導" : "Animate derivation"}</button>
        <button data-testid="vector-mode-toggle" aria-pressed={vectorView} disabled={!solidResult} onClick={() => {
          setVectorView(!vectorView);
          if (!vectorView) { setStep(2); setStep2Tab("vectors"); setMobilePanel("canvas"); }
          else if (step2Tab === "vectors") setStep2Tab("volume");
        }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40" style={{ border: `1px solid ${T.violet}88`, color: vectorView ? "#fff" : "#c4b5fd", background: vectorView ? "#6d28d9" : "transparent" }}>{lang === "zh" ? "向量法（選用）" : "Vector method (optional)"}</button>
        {isMobile && vectorView && step === 2 && <button onClick={() => { setStep2Tab("vectors"); setMobilePanel("results"); }} className="rounded-md border px-2 py-1 text-xs" style={{ borderColor: T.violet, color: "#c4b5fd" }}>{lang === "zh" ? "向量步驟" : "Vector steps"}</button>}
        {!isMobile && <span className="text-[11px]" style={{ color: T.textMid }}>{lang === "zh" ? "貼上題目／上載檔案 → 核對條件 → 建模與逐步教學" : "Paste / upload → review conditions → model & guided constructions"}</span>}
        {importedSource && <button className="ml-auto inline-flex max-w-[220px] items-center gap-1 rounded-md px-2 py-1 text-[10px]" style={{ color: T.green, background: "rgba(0,255,157,.06)" }} title={importedSource} onClick={() => setImportedSource(null)}><CheckCircle2 size={11}/><span className="truncate">{lang === "zh" ? "已導入題目" : "Question imported"}</span><X size={11}/></button>}
      </div>
      <QuestionImportDialog open={importOpen} onOpenChange={setImportOpen} onApply={applyImportedQuestion}/>
      {derivationOpen && <DerivationDialog open={derivationOpen} onOpenChange={setDerivationOpen} points={displayPoints} solidType={solidType} height={height} apexLabel={apexLabel} apexOverride={apexOverride} unresolvedK={unresolvedK}/>}

      {/* ── Mobile panel tabs (below header) ── */}
      {isMobile && (
        <div style={{
          display: "flex", background: T.panel,
          borderBottom: `1px solid ${T.borderDim}`,
          position: "relative", zIndex: 20,
          flexShrink: 0,
        }}>
          {(["input", "canvas", "results"] as const).map((panel) => (
            <button key={panel} onClick={() => setMobilePanel(panel)}
              style={{
                flex: 1, padding: "8px 0", fontSize: 11, fontWeight: 600,
                background: mobilePanel === panel ? T.card : "transparent",
                color: mobilePanel === panel ? T.cyan : T.textMid,
                borderBottom: mobilePanel === panel ? `2px solid ${T.cyan}` : "2px solid transparent",
                transition: "all 0.15s",
              }}>
              {panel === "input"
                ? (lang === "zh" ? "輸入" : "Input")
                : panel === "canvas"
                ? (lang === "zh" ? "圖形" : "Canvas")
                : (lang === "zh" ? "結果" : "Results")}
            </button>
          ))}
        </div>
      )}

            {/* ── Main ── */}
      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: isMobile ? "auto" : "hidden" }}>
        {/* ── Left panel ── */}
        {(!isMobile || mobilePanel === "input") && (
        <aside className="flex flex-col gap-2 p-3"
          style={{
            ...(isMobile ? {
              flex: 1, width: "100%",
            } : {
              width: 264, minWidth: 200,
              display: "flex", flexShrink: 0,
              borderRight: `1px solid ${T.borderDim}`,
            }),
            background: T.panel,
            overflowY: "auto",
            WebkitOverflowScrolling: "touch" as any,
          }}>

          {/* Vertex labels */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: T.cyan, textTransform: "uppercase" }}>
                {t.sectionVertices}
              </span>
              <div className="flex gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button onClick={() => applyPreset(String(points.length))}
                      className="p-1 rounded transition-colors hover:bg-slate-800">
                      <RotateCcw size={12} style={{ color: T.textMid }} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{t.tooltipReset}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button onClick={addPoint} disabled={points.length >= 6}
                      className="p-1 rounded transition-colors hover:bg-slate-800 disabled:opacity-30">
                      <Plus size={12} style={{ color: T.cyan }} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{t.tooltipAddPoint}</TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* Preset buttons */}
            <div className="flex gap-1 mb-2">
              {(["3", "4", "5", "6"] as const).map((n) => (
                <button key={n} onClick={() => applyPreset(n)}
                  style={{
                    flex: 1, padding: "3px 0", fontSize: 11, borderRadius: 5, fontWeight: 600,
                    background: points.length === Number(n) ? T.cyan : T.card,
                    color: points.length === Number(n) ? "#000d1a" : T.textMid,
                    border: `1px solid ${points.length === Number(n) ? T.cyan : T.borderMid}`,
                  }}>
                  {n === "3" ? t.presetTriangle : n === "4" ? t.presetSquare : n === "5" ? t.presetPentagon : t.presetHexagon}
                </button>
              ))}
            </div>

            {/* Vertex name rows */}
            <div className="flex items-center justify-between mb-1">
              <span style={{ fontSize: 9, color: T.textDim, letterSpacing: "0.08em" }}>
                {lang === "zh" ? "可自訂標籤（預設 A/B/C）" : "Custom labels (default A/B/C)"}
              </span>
              <button
                onClick={() => setPoints(prev => prev.map((p, i) => ({ ...p, label: "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i] || `P${i+1}` })))}
                style={{ fontSize: 9, color: T.cyan, background: "none", border: "none", cursor: "pointer", padding: "1px 4px", borderRadius: 3, opacity: 0.8 }}
                title={lang === "zh" ? "重設為 A/B/C..." : "Reset to A/B/C..."}
              >
                {lang === "zh" ? "重設" : "Reset"}
              </button>
            </div>
            {points.map((pt, i) => (
              <div key={i} className="flex items-center gap-1 mb-1">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: getFaceColor(i + 2) }} />
                <Input value={pt.label} onChange={(e) => updateLabel(i, e.target.value)}
                  className="tech-input h-6 px-1 font-bold text-center"
                  style={{ width: 48, minWidth: 0, color: getFaceColor(i + 2), fontSize: 12 }}
                  maxLength={6}
                  placeholder={"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i] || `P${i+1}`}
                />
                <span style={{ fontSize: 10, color: T.textDim, flex: 1, textAlign: "center" }}>
                  {lang === "zh" ? "頂點" : "vertex"} {i + 1}
                </span>
                <button onClick={() => removePoint(i)} disabled={points.length <= 3}
                  className="p-0.5 rounded hover:bg-rose-900/30 transition-colors disabled:opacity-20">
                  <Trash2 size={11} style={{ color: T.rose }} />
                </button>
              </div>
            ))}
          </section>

          {/* ── Input: sides & angles ── */}
          <section style={{ background: T.card, border: `1px solid ${T.borderDim}`, borderRadius: 8, padding: "10px" }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: T.amber, textTransform: "uppercase", marginBottom: 8 }}>
              {lang === "zh" ? "輸入已知數據" : "Known Values"}
            </div>

            <div className="mb-2 rounded-md px-2 py-1.5" style={{ background: "rgba(20,184,166,0.08)", border: `1px solid ${T.cyan}33` }}>
              <div className="flex items-center gap-1.5">
                <span style={{ fontSize: 10, color: T.cyan, fontWeight: 700 }}>{lang === "zh" ? "參數 k" : "Parameter k"}</span>
                <Input type="text" inputMode="decimal" placeholder={lang === "zh" ? "留空：保留 k" : "Blank: keep k"} value={parameterK}
                  onChange={(e) => setParameterK(e.target.value)} className="tech-input h-6 px-1.5 text-center" style={{ fontSize: 11, flex: 1, color: T.cyan }} />
              </div>
              <div style={{ fontSize: 9, color: T.textDim, marginTop: 3 }}>{lang === "zh" ? "支援 3k、k+2、2(k−1)；留空時保留代數表示。" : "Supports 3k, k+2, 2(k−1); leave blank to retain symbols."}</div>
            </div>

            {/* Column headers */}
            <div className="flex gap-1 mb-1" style={{ fontSize: 9, color: T.textDim }}>
              <div style={{ width: 28 }} />
              <div style={{ flex: 1, textAlign: "center" }}>{lang === "zh" ? "邊長" : "Side"}</div>
              <div style={{ flex: 1, textAlign: "center" }}>{lang === "zh" ? "角度°" : "Angle°"}</div>
            </div>

            {points.map((_, i) => {
              const sLbl = sideLabel(i);
              const aLbl = angleLabel(i);
              const sVal = inputSides[i];
              const aVal = inputAngles[i];
              const sExpr = sideExpressions[i] ?? "";
              const aExpr = angleExpressions[i] ?? "";
              const sSolved = solverResult?.sides[i];
              const aSolved = solverResult?.angles[i];
              const measuredSide = isLiveMeasurement ? baseResult?.edgeLengths[i] : undefined;
              const measuredAngle = isLiveMeasurement ? baseResult?.angles[i] : undefined;

              return (
                <div key={i} className="flex items-center gap-1 mb-1">
                  <div style={{ width: 28, fontSize: 10, color: T.textMid, fontFamily: T.mono, textAlign: "right" }}>
                    <span style={{ color: getFaceColor(i + 2) }}>{aLbl}</span>
                  </div>

                  {/* Side input */}
                  <div style={{ flex: 1, position: "relative" }}>
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder={sLbl}
                      value={sExpr}
                      onChange={(e) => setSide(i, e.target.value)}
                      className="tech-input h-6 px-1 text-center"
                      style={{ fontSize: 11, width: "100%", color: sExpr !== "" ? T.cyan : T.textDim }}
                    />
                    {sExpr === "" && (measuredSide !== undefined || (sSolved?.state === "solved" && sSolved.value !== null)) && (
                      <div style={{
                        position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 11, color: T.green, fontFamily: T.mono, pointerEvents: "none",
                        background: "rgba(0,255,157,0.06)", borderRadius: 4,
                      }}>
                        {fmt(measuredSide ?? sSolved!.value!, 3)}
                      </div>
                    )}
                  </div>

                  {/* Angle input */}
                  <div style={{ flex: 1, position: "relative" }}>
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder={`∠${aLbl}`}
                      value={aExpr}
                      onChange={(e) => setAngle(i, e.target.value)}
                      className="tech-input h-6 px-1 text-center"
                      style={{ fontSize: 11, width: "100%", color: aExpr !== "" ? T.amber : T.textDim }}
                    />
                    {aExpr === "" && (measuredAngle !== undefined || (aSolved?.state === "solved" && aSolved.value !== null)) && (
                      <div style={{
                        position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 11, color: T.green, fontFamily: T.mono, pointerEvents: "none",
                        background: "rgba(0,255,157,0.06)", borderRadius: 4,
                      }}>
                        {fmt(measuredAngle ?? aSolved!.value!, 2)}°
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Solver / live measurement status */}
            {unresolvedK ? (
              <div className="flex items-center gap-1.5 mt-2 px-2 py-1.5 rounded"
                style={{ background: "rgba(255,184,0,0.08)", border: `1px solid ${T.amber}55` }}>
                <AlertCircle size={12} style={{ color: T.amber }} />
                <span style={{ fontSize: 10, color: T.amber }}>{lang === "zh" ? "已保留 k 的代數表示；輸入 k 的數值後才可作數值計算。" : "k is retained symbolically; enter a value for k to calculate numerically."}</span>
              </div>
            ) : isLiveMeasurement && baseResult ? (
              <div className="flex items-center gap-1.5 mt-2 px-2 py-1.5 rounded"
                style={{ background: "rgba(0,212,255,0.08)", border: `1px solid ${T.cyan}44` }}>
                <CheckCircle2 size={12} style={{ color: T.cyan }} />
                <span style={{ fontSize: 10, color: T.cyan }}>
                  {lang === "zh" ? "圖形量測已即時同步" : "Live shape measurements synchronized"}
                </span>
              </div>
            ) : solverResult && (
              <div className="flex items-center gap-1.5 mt-2 px-2 py-1.5 rounded"
                style={{
                  background: solverResult.success ? "rgba(0,255,157,0.08)" : "rgba(255,68,102,0.08)",
                  border: `1px solid ${solverResult.success ? T.green + "44" : T.rose + "44"}`,
                }}>
                {solverResult.success
                  ? <CheckCircle2 size={12} style={{ color: T.green }} />
                  : <AlertCircle size={12} style={{ color: T.rose }} />}
                <span style={{ fontSize: 10, color: solverResult.success ? T.green : T.rose }}>
                  {solverResult.success
                    ? (lang === "zh" ? "✓ 已完全求解" : "✓ Fully solved")
                    : (solverResult.error ?? (lang === "zh" ? "資料不足" : "Insufficient data"))}
                </span>
              </div>
            )}
          </section>

          {/* ── Step 2: Solid settings ── */}
          {step === 2 && (
            <section style={{ background: "rgba(255,184,0,0.06)", border: `1px solid rgba(255,184,0,0.2)`, borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: T.amber, textTransform: "uppercase", marginBottom: 8 }}>
                {t.sectionSolidType}
              </div>
              <div className="flex gap-2 mb-2">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{t.labelType}</div>
                  <Select value={solidType} onValueChange={(v) => setSolidType(v as SolidType)}>
                    <SelectTrigger className="h-7 text-xs tech-input" style={{ color: T.amber }}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="prism">{t.optPrism}</SelectItem>
                      <SelectItem value="pyramid">{t.optPyramid}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{t.labelHeight}</div>
                  <Input type="number" value={height > 0 ? height : ""} placeholder={lang === "zh" ? "請指定高度" : "Set height"}
                    onChange={(e) => setHeight(parseFloat(e.target.value) || 0)}
                    className="h-7 tech-input" style={{ color: T.amber }} min={0.1} step={0.5} />
                </div>
              </div>
              {solidType === "pyramid" && (
                <div>
                  <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{t.labelApexLabel}</div>
                  <Input value={apexLabel} onChange={(e) => setApexLabel(e.target.value)}
                    className="h-7 tech-input" style={{ color: T.amber }} maxLength={4} />
                </div>
              )}

              {/* Vertex 3D position overrides */}
              <div style={{ marginTop: 8 }}>
                <button
                  onClick={() => setShowVertexXYZ((v) => !v)}
                  className="flex items-center gap-1.5 w-full"
                  style={{ fontSize: 10, color: T.textMid, background: "none", border: "none", cursor: "pointer", padding: 0 }}
                >
                  {showVertexXYZ ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                  <span style={{ fontWeight: 600 }}>{lang === "zh" ? "頂點 3D 座標（自由移動）" : "Vertex 3D Positions (Free)"}</span>
                </button>
                {showVertexXYZ && (
                  <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
                    {displayPoints.map((p) => {
                      const ov = vertex3D[p.label] ?? { x: p.x, y: p.y, z: p.z ?? 0 };
                      return (
                        <div key={p.label} style={{ background: T.card, borderRadius: 6, padding: "6px 8px", border: `1px solid ${T.borderDim}` }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: getFaceColor(displayPoints.indexOf(p) + 2), marginBottom: 4 }}>{p.label}</div>
                          <div className="flex gap-1">
                            {(["x", "y", "z"] as const).map((axis) => (
                              <div key={axis} style={{ flex: 1 }}>
                                <div style={{ fontSize: 9, color: T.textDim, textAlign: "center", marginBottom: 2 }}>{axis}</div>
                                <Input
                                  type="number"
                                  value={ov[axis]}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setVertex3D((prev) => ({
                                      ...prev,
                                      [p.label]: { ...ov, [axis]: val },
                                    }));
                                  }}
                                  className="h-6 tech-input text-center"
                                  style={{ fontSize: 10, color: axis === "z" ? T.amber : T.cyan }}
                                  step={0.1}
                                />
                              </div>
                            ))}
                            <button
                              onClick={() => setVertex3D((prev) => { const n = { ...prev }; delete n[p.label]; return n; })}
                              style={{ alignSelf: "flex-end", padding: "2px 4px", fontSize: 9, color: T.textDim, background: "none", border: "none", cursor: "pointer" }}
                              title={lang === "zh" ? "重置" : "Reset"}
                            >✕</button>
                          </div>
                        </div>
                      );
                    })}
                    <button
                      onClick={() => { setVertex3D({}); setApexOverride(null); }}
                      style={{ fontSize: 10, color: T.rose, background: "none", border: `1px solid ${T.rose}44`, borderRadius: 5, padding: "3px 8px", cursor: "pointer" }}
                    >{lang === "zh" ? "重置所有頂點" : "Reset All Vertices"}</button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ── Step 2: Dihedral selector ── */}
          {step === 2 && solidResult && faces.length > 1 && (
            <section style={{ background: "rgba(0,212,255,0.05)", border: `1px solid rgba(0,212,255,0.15)`, borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: T.cyan, textTransform: "uppercase", marginBottom: 8 }}>
                {t.sectionDihedral}
              </div>
              <div className="flex items-center gap-1.5 mb-2 px-2 py-1.5 rounded"
                style={{
                  background: clickSelectStep === 1 ? "rgba(255,184,0,0.1)" : "rgba(0,255,157,0.08)",
                  border: `1px solid ${clickSelectStep === 1 ? "rgba(255,184,0,0.3)" : "rgba(0,255,157,0.2)"}`,
                  fontSize: 10, color: clickSelectStep === 1 ? T.amber : T.green,
                }}>
                <MousePointerClick size={11} />
                {clickSelectStep === 0 ? t.viewerClickFaceHint : t.viewerClickFace2Hint}
              </div>
              {/* Oblique face shortcuts — only for prism */}
              {solidType === "prism" && faces.length > 2 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 9, color: T.textDim, marginBottom: 4, letterSpacing: "0.08em" }}>
                    {t.obliqueFaceShortcut} — {t.obliqueFaceHint}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {faces.slice(2).map((f, li) => {
                      const lateralIdx = li + 2; // faces[0]=base, faces[1]=top, faces[2+]=lateral
                      const isActive = (faceAIdx === 0 && faceBIdx === lateralIdx) || (faceAIdx === lateralIdx && faceBIdx === 0);
                      return (
                        <button
                          key={lateralIdx}
                          onClick={() => { setFaceAIdx(0); setFaceBIdx(lateralIdx); }}
                          style={{
                            fontSize: 10,
                            padding: "2px 7px",
                            borderRadius: 4,
                            border: `1px solid ${isActive ? getFaceColor(lateralIdx) : T.borderDim}`,
                            background: isActive ? `${getFaceColor(lateralIdx)}22` : "transparent",
                            color: isActive ? getFaceColor(lateralIdx) : T.textMid,
                            cursor: "pointer",
                            fontWeight: isActive ? 700 : 400,
                            transition: "all 0.15s",
                          }}
                        >
                          {faces[0].name} ↔ {f.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex gap-2 mb-2">
                {[{ label: t.labelPlaneA, idx: faceAIdx, setIdx: setFaceAIdx },
                  { label: t.labelPlaneB, idx: faceBIdx, setIdx: setFaceBIdx }].map(({ label, idx, setIdx }) => (
                  <div key={label} style={{ flex: 1 }}>
                    <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{label}</div>
                    <Select value={String(idx)} onValueChange={(v) => setIdx(Number(v))}>
                      <SelectTrigger className="h-7 text-xs tech-input"
                        style={{ borderColor: getFaceColor(idx), color: getFaceColor(idx), fontWeight: 700 }}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {faces.map((f, i) => (
                          <SelectItem key={i} value={String(i)}>
                            <span style={{ color: getFaceColor(i) }}>{f.name}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              {faceAIdx !== faceBIdx ? (
                <div className="rounded-lg p-3 text-center"
                  style={{ background: T.card, border: `1px solid ${T.borderMid}` }}>
                  <div style={{ fontSize: 10, color: T.textMid, marginBottom: 4 }}>
                    <span style={{ color: getFaceColor(faceAIdx) }}>{faces[faceAIdx]?.name}</span>
                    {" ∩ "}
                    <span style={{ color: getFaceColor(faceBIdx) }}>{faces[faceBIdx]?.name}</span>
                  </div>
                  <div style={{ fontSize: 30, fontWeight: 900, color: T.amber, fontFamily: T.mono, lineHeight: 1 }}>
                    {fmt(dihedralDeg, 2)}°
                  </div>
                  <div style={{ fontSize: 10, color: T.textDim, marginTop: 4, fontFamily: T.mono }}>
                    ≈ {fmt(dihedralRad, 4)} rad
                  </div>
                </div>
              ) : (
                <p style={{ fontSize: 10, textAlign: "center", color: T.textDim }}>{t.dihedralHint}</p>
              )}
            </section>
          )}

          {/* Step transition */}
          <div className="mt-auto pt-2">
            {step === 1 ? (
              <button onClick={() => setStep(2)} disabled={displayPoints.length < 3}
                className="w-full btn-cyan py-2 rounded-lg text-sm flex items-center justify-center gap-2 disabled:opacity-40">
                {t.btnToStep2} <ArrowRight size={14} />
              </button>
            ) : (
              <button onClick={() => setStep(1)}
                className="w-full py-2 rounded-lg text-sm flex items-center justify-center gap-2"
                style={{ border: `1px solid ${T.cyan}`, color: T.cyan, background: "transparent" }}>
                <ArrowLeft size={14} /> {t.btnBackStep1}
              </button>
            )}
          </div>
                </aside>
        )}
        {/* ── Centre: diagram / viewer ── */}
        {(!isMobile || mobilePanel === "canvas") && (
        <main style={{
          ...(isMobile ? {
            flex: 1, width: "100%", display: "flex",
          } : {
            flex: 1, display: "flex", minWidth: 0,
          }),
          flexDirection: "column",
          background: T.bg,
          overflow: "hidden",
        }}>
          {step === 1 ? (
            <div className="flex-1 relative" style={{ minHeight: 0 }}>
              <div className="absolute inset-0">
                {displayPoints.length < 3 ? <div className="flex h-full items-center justify-center bg-white px-6 text-center text-slate-600"><div><AlertCircle className="mx-auto mb-3 text-amber-600" size={30}/><p className="font-semibold">{lang === "zh" ? "條件尚未唯一決定數值模型" : "The conditions do not yet determine a unique numerical model"}</p><p className="mt-2 text-sm">{lang === "zh" ? "請補充邊長、角度或指定 k；不會用預設圖形代替題目答案。" : "Add side lengths, angles or a numerical k. No preset shape is used as the answer."}</p></div></div> : <BaseCanvas2D
                  ref={canvas2DRef}
                  points={displayPoints}
                  onPointMove={movePoint}
                  showGrid={showGrid}
                  centers={centersResult}
                  centerVisibility={centerVis}
                />}
              </div>
              <div className="absolute bottom-3 left-3 flex items-center gap-3">
                <label className="flex items-center gap-1.5 cursor-pointer"
                  style={{ fontSize: 11, color: T.textMid }}>
                  <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="w-3 h-3" />
                  {t.canvas2DGrid}
                </label>
              </div>
              <div className="absolute bottom-3 right-3 px-2 py-1 rounded"
                style={{ fontSize: 10, color: T.textDim, background: "rgba(10,14,26,0.7)" }}>
                {lang === "zh" ? "直接拖曳彩色頂點改變形狀" : "Drag coloured vertices to reshape"}
              </div>
              {manualPointLayout && (
                <div className="absolute top-3 left-3 px-2 py-1 rounded" style={{ fontSize: 9, color: T.cyan, background: "rgba(10,14,26,0.7)", border: `1px solid ${T.cyan}44` }}>
                  {lang === "zh" ? "手動形狀" : "Manual shape"}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col" style={{ minHeight: 0 }}>
              {/* 3D viewer - top 60% */}
              <div style={{ flex: "0 0 60%", minHeight: 0, position: "relative", borderBottom: `1px solid ${T.borderDim}` }}>
                {solidResult ? (
                  <SolidViewer
                    ref={canvas3DRef}
                    points={displayPoints}
                    solidType={solidType}
                    height={height}
                    apexLabel={apexLabel}
                    topLabels={topLabels}
                    fitToModel={isMobile || vectorView}
                    fitKey={`${points.length}:${importedSource ?? ""}`}
                    faces={solidResult.faces}
                    highlightFaceIndices={selectedFaceIndices}
                    showGeometricHelpers={!vectorView || (showVectorGeometry && vectorAnalysis.ok)}
                    vectorAnalysis={vectorView && step2Tab !== "linePlane" ? vectorAnalysis : undefined}
                    vectorAngleChoice={vectorChoice}
                    showNormalVectors={vectorView && showNormalVectors && step2Tab !== "linePlane"}
                    onFaceClick={step2Tab === "linePlane" ? undefined : handleFaceClick}
                    onVertexDrag={handleVertexDrag}
                    highlightEdge={step2Tab === "linePlane" ? lpHighlightEdge : null}
                    linePlaneAngle={step2Tab === "linePlane" ? lpAngleDeg : null}
                    linePlaneFace={step2Tab === "linePlane" ? (faces[lpFaceIdx] ?? null) : null}
                    apexPosition={apexOverride}
                  />
                ) : (
                  <div className="flex items-center justify-center h-full"
                    style={{ fontSize: 13, color: T.textMid }}>{height <= 0 ? (lang === "zh" ? "題目未提供有效垂直高度；請在左方輸入後建立立體。" : "Set a positive perpendicular height in the input panel to build the solid.") : t.viewerNeedPoints}</div>
                )}
                {/* Zoom buttons */}
                <div className="absolute top-2 right-2 flex flex-col gap-1">
                  <button
                    onClick={() => canvas3DRef.current?.zoom(0.75)}
                    title={lang === "zh" ? "放大" : "Zoom In"}
                    style={{
                      width: 28, height: 28, borderRadius: 6, border: `1px solid ${T.borderMid}`,
                      background: "rgba(15,22,41,0.85)", color: T.cyan, fontSize: 18, fontWeight: 700,
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                      lineHeight: 1,
                    }}
                  >+</button>
                  <button
                    onClick={() => canvas3DRef.current?.zoom(1.33)}
                    title={lang === "zh" ? "縮小" : "Zoom Out"}
                    style={{
                      width: 28, height: 28, borderRadius: 6, border: `1px solid ${T.borderMid}`,
                      background: "rgba(15,22,41,0.85)", color: T.cyan, fontSize: 18, fontWeight: 700,
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                      lineHeight: 1,
                    }}
                  >−</button>
                  <button
                    onClick={() => canvas3DRef.current?.resetView()}
                    title={lang === "zh" ? "重設視角" : "Reset View"}
                    style={{
                      width: 28, height: 28, borderRadius: 6, border: `1px solid ${T.borderMid}`,
                      background: "rgba(15,22,41,0.85)", color: T.amber, fontSize: 15, fontWeight: 700,
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                      lineHeight: 1,
                    }}
                  >↺</button>
                </div>
                <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded"
                  style={{ fontSize: 9, color: T.textDim, background: "rgba(10,14,26,0.7)", pointerEvents: "none", whiteSpace: "nowrap" }}>
                  {lang === "zh" ? "拖空白處旋轉 · 拖頂點改形 · Shift+拖動改高度 · 滾輪縮放" : "Drag empty space to orbit · Drag a vertex to reshape · Shift-drag for height"}
                </div>
              </div>

              {/* Bottom panel: diagram based on current tab */}
              <div style={{ flex: "0 0 40%", minHeight: 0, overflow: "hidden", background: T.bg }}>
                {solidResult && step2Tab === "unfold" && faceAIdx !== faceBIdx ? (
                  <div style={{ height: "100%", overflow: "auto", padding: "8px 12px" }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: T.amber, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>
                      {lang === "zh" ? "交角攤平圖" : "Dihedral Unfold"}
                    </div>
                    <DihedralUnfold2D
                      faceA={faces[faceAIdx]}
                      faceB={faces[faceBIdx]}
                      faceAIndex={faceAIdx}
                      faceBIndex={faceBIdx}
                      angleDeg={dihedralDeg}
                    />
                  </div>
                ) : solidResult && step2Tab === "net" ? (
                  <div style={{ height: "100%", overflow: "auto", padding: "8px 12px" }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: T.green, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>
                      {lang === "zh" ? "展開圖" : "Net (Unfolded)"}
                    </div>
                    <SolidNet2D faces={solidResult.faces} />
                  </div>
                ) : solidResult && vectorView && step2Tab !== "linePlane" ? (
                  <div className="h-full overflow-auto bg-white px-2 py-1"><VectorAngleDiagram analysis={vectorAnalysis} choice={vectorChoice} lang={lang}/></div>
                ) : (
                  <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 11, color: T.textDim, textAlign: "center", padding: "0 24px" }}>
                      {lang === "zh"
                        ? "選擇右側分頁查看計算結果、各面資料或攤平圖"
                        : "Select a tab on the right to view results, face data, or diagrams"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
                </main>
        )}
        {/* ── Right panel: results ── */}
        {(!isMobile || mobilePanel === "results") && (
        <aside className="flex flex-col"
          style={{
            ...(isMobile ? {
              flex: 1, width: "100%", display: "flex",
            } : {
              width: 340, minWidth: 280,
              display: "flex", flexShrink: 0,
              borderLeft: `1px solid ${T.borderDim}`,
            }),
            background: T.panel,
            overflowY: "auto",
            WebkitOverflowScrolling: "touch" as any,
          }}>

          {step === 1 ? (
            <Tabs defaultValue="steps" className="flex-1 flex flex-col">
              <TabsList className="grid grid-cols-4 m-2 mb-0"
                style={{ background: T.card, border: `1px solid ${T.borderDim}` }}>
                <TabsTrigger value="steps" className="text-xs">{lang === "zh" ? "步驟" : "Steps"}</TabsTrigger>
                <TabsTrigger value="results" className="text-xs">{lang === "zh" ? "結果" : "Results"}</TabsTrigger>
                <TabsTrigger value="centers" className="text-xs">{t.tab2DCenters}</TabsTrigger>
                <TabsTrigger value="area" className="text-xs">{t.tab2DArea}</TabsTrigger>
              </TabsList>

              {/* ── Steps tab ── */}
              <TabsContent value="steps" className="flex-1 overflow-y-auto p-3">
                {isLiveMeasurement && baseResult ? (
                  <div className="space-y-2">
                    <TechCard title={lang === "zh" ? "即時圖形量測" : "Live Shape Measurements"} color={T.cyan}>
                      <p style={{ fontSize: 10, color: T.textMid, lineHeight: 1.55, marginBottom: 8 }}>
                        {lang === "zh" ? "拖曳頂點後，所有數據均由目前座標即時重算。" : "All values below are recalculated directly from the current vertex coordinates."}
                      </p>
                      <div className="flex flex-col gap-1">
                        <TechRow label={lang === "zh" ? "周長" : "Perimeter"} value={fmt(baseResult.perimeter)} state="solved" color={T.amber} />
                        <TechRow label={lang === "zh" ? "面積" : "Area"} value={fmt(baseResult.area)} state="solved" color={T.amber} />
                        <TechRow label={lang === "zh" ? "內角和" : "Angle sum"} value={`${fmt(baseResult.angles.reduce((sum, value) => sum + value, 0), 2)}°`} state="solved" color={T.amber} />
                      </div>
                    </TechCard>
                  </div>
                ) : !solverResult || solverResult.steps.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 gap-2"
                    style={{ color: T.textDim, fontSize: 12 }}>
                    <div style={{ fontSize: 28, opacity: 0.3 }}>∑</div>
                    {lang === "zh" ? "輸入已知邊長或角度以開始求解" : "Enter known sides or angles to solve"}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {solverResult.steps.map((step, si) => (
                      <div key={si}
                        style={{
                          background: T.card, border: `1px solid ${T.borderDim}`,
                          borderRadius: 8, overflow: "hidden",
                        }}>
                        {/* Step header */}
                        <button
                          className="w-full flex items-center justify-between px-3 py-2 transition-colors hover:bg-slate-800/50"
                          onClick={() => setExpandedStep(expandedStep === si ? null : si)}
                        >
                          <div className="flex items-center gap-2">
                            <div style={{
                              width: 20, height: 20, borderRadius: "50%", fontSize: 10, fontWeight: 700,
                              background: step.law === "cosine" ? T.cyan : step.law === "sine" ? T.amber : T.green,
                              color: "#000d1a", display: "flex", alignItems: "center", justifyContent: "center",
                            }}>{si + 1}</div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: T.textHi, textAlign: "left" }}>
                                {step.law === "cosine"
                                  ? (lang === "zh" ? "餘弦定理" : "Cosine Rule")
                                  : step.law === "sine"
                                  ? (lang === "zh" ? "正弦定理" : "Sine Rule")
                                  : step.law === "angle_sum" || step.law === "polygon_angle_sum"
                                  ? (lang === "zh" ? "角度和" : "Angle Sum")
                                  : (lang === "zh" ? "已知" : "Given")}
                              </div>
                              <div style={{ fontSize: 10, color: T.textMid, textAlign: "left" }}>{step.result}</div>
                            </div>
                          </div>
                          {expandedStep === si
                            ? <ChevronUp size={13} style={{ color: T.textDim }} />
                            : <ChevronDown size={13} style={{ color: T.textDim }} />}
                        </button>

                        {/* LaTeX expansion */}
                        {expandedStep === si && (
                          <div style={{
                            borderTop: `1px solid ${T.borderDim}`,
                            padding: "12px 12px",
                            background: "rgba(0,0,0,0.2)",
                            overflowX: "auto",
                          }}>
                            <KaTeXRenderer latex={step.latex} block />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* ── Results tab ── */}
              <TabsContent value="results" className="flex-1 overflow-y-auto p-3">
                <TechCard title={lang === "zh" ? "邊長" : "Side Lengths"} color={T.cyan}>
                  {points.map((_, i) => {
                    const lbl = sideLabel(i);
                    const sv = solverResult?.sides[i];
                    const expression = sideExpressions[i] ?? "";
                    const symbolic = !isLiveMeasurement && unresolvedK && hasK(expression) ? expression : null;
                    const value = isLiveMeasurement ? baseResult?.edgeLengths[i] : sv?.value;
                    return (
                      <TechRow key={i} label={lbl} color={getFaceColor(i + 2)}
                        value={symbolic ?? (value !== null && value !== undefined ? fmt(value) : "—")}
                        state={symbolic ? "given" : (isLiveMeasurement ? "solved" : (sv?.state ?? "unknown"))} />
                    );
                  })}
                  {baseResult && (
                    <>
                      <div style={{ borderTop: `1px solid ${T.borderDim}`, margin: "6px 0" }} />
                      <TechRow label={lang === "zh" ? "周長" : "Perimeter"} color={T.amber}
                        value={unresolvedK ? (symbolicPerimeter ?? "—") : fmt(baseResult.perimeter)} state={unresolvedK ? "given" : "solved"} highlight />
                    </>
                  )}
                </TechCard>

                <div style={{ height: 8 }} />

                <TechCard title={lang === "zh" ? "角度" : "Angles"} color={T.amber}>
                  {points.map((p, i) => {
                    const av = solverResult?.angles[i];
                    const expression = angleExpressions[i] ?? "";
                    const symbolic = !isLiveMeasurement && unresolvedK && hasK(expression) ? expression : null;
                    const value = isLiveMeasurement ? baseResult?.angles[i] : av?.value;
                    return (
                      <TechRow key={i} label={`∠${p.label}`} color={getFaceColor(i + 2)}
                        value={symbolic ?? (value !== null && value !== undefined ? `${fmt(value, 2)}°` : "—")}
                        state={symbolic ? "given" : (isLiveMeasurement ? "solved" : (av?.state ?? "unknown"))} />
                    );
                  })}
                </TechCard>
              </TabsContent>

              {/* ── Centers tab ── */}
              <TabsContent value="centers" className="flex-1 overflow-y-auto p-3">
                <div style={{ fontSize: 10, color: T.textDim, marginBottom: 8 }}>
                  {unresolvedK
                    ? (lang === "zh" ? "參數 k 未指定：四心的數值坐標待定" : "Parameter k is unresolved: numerical centre coordinates are pending")
                    : points.length === 3
                    ? (lang === "zh" ? "✓ 三角形精確計算" : "✓ Exact for triangle")
                    : (lang === "zh" ? "多邊形近似值" : "Approximate for polygon")}
                </div>

                {/* Toggle grid */}
                <div className="grid grid-cols-2 gap-1.5 mb-3">
                  {CENTER_KEYS.map((key) => {
                    const color = CENTER_COLORS[key];
                    const active = centerVis[key];
                    const names: Record<CenterKey, string> = {
                      centroid: t.centerCentroid, circumcenter: t.centerCircumcenter,
                      incenter: t.centerIncenter, orthocenter: t.centerOrthocenter,
                    };
                    return (
                      <button key={key} onClick={() => toggleCenter(key)}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-md transition-all"
                        style={{
                          background: active ? color + "15" : T.card,
                          border: `1.5px solid ${active ? color : T.borderMid}`,
                          color: active ? color : T.textMid, fontSize: 11, fontWeight: 600,
                        }}>
                        <span style={{
                          width: 18, height: 18, borderRadius: "50%", fontSize: 10, fontWeight: 700,
                          background: active ? color : T.borderHi, color: active ? "#000d1a" : T.textDim,
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>{CENTER_SYMBOL[key]}</span>
                        {names[key]}
                      </button>
                    );
                  })}
                </div>

                {/* Circle and Euler-line toggles */}
                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  {(["circumcircle", "incircle", "eulerLine"] as const).map((key) => {
                    const color = key === "circumcircle" ? CENTER_COLORS.circumcenter : key === "incircle" ? CENTER_COLORS.incenter : "#0f766e";
                    const active = centerVis[key];
                    const lbl = key === "circumcircle" ? t.showCircumcircle : key === "incircle" ? t.showIncircle : t.showEulerLine;
                    const enabled = key !== "eulerLine" || points.length === 3;
                    return (
                      <button key={key} onClick={() => enabled && toggleCenter(key)} disabled={!enabled}
                        className="py-1.5 rounded-md transition-all text-xs disabled:opacity-35"
                        style={{
                          background: active ? color + "15" : T.card,
                          border: `1px solid ${active ? color : T.borderMid}`,
                          color: active ? color : T.textMid,
                        }}>{key === "eulerLine" ? "—" : "○"} {lbl}</button>
                    );
                  })}
                </div>

                {/* Center data cards */}
                {centersResult && CENTER_KEYS.map((key) => {
                  const pt = centersResult[key];
                  const color = CENTER_COLORS[key];
                  const active = centerVis[key];
                  const names: Record<CenterKey, string> = {
                    centroid: t.centerCentroid, circumcenter: t.centerCircumcenter,
                    incenter: t.centerIncenter, orthocenter: t.centerOrthocenter,
                  };
                  const descs: Record<CenterKey, string> = {
                    centroid: t.centerCentroidDesc, circumcenter: t.centerCircumcenterDesc,
                    incenter: t.centerIncenterDesc, orthocenter: t.centerOrthocenterDesc,
                  };
                  const extra = key === "circumcenter" && centersResult.circumradius !== null
                    ? `R = ${centersResult.circumradius.toFixed(3)}`
                    : key === "incenter" && centersResult.inradius !== null
                    ? `r = ${centersResult.inradius.toFixed(3)}`
                    : null;
                  return (
                    <div key={key} onClick={() => toggleCenter(key)} className="mb-2 rounded-lg p-2.5 cursor-pointer transition-all"
                      style={{ background: active ? color + "0d" : T.card, border: `1.5px solid ${active ? color : T.borderDim}` }}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1.5">
                          <span style={{ width: 18, height: 18, borderRadius: "50%", fontSize: 10, fontWeight: 700,
                            background: active ? color : T.borderHi, color: active ? "#000d1a" : T.textDim,
                            display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                            {CENTER_SYMBOL[key]}
                          </span>
                          <span style={{ fontSize: 11, fontWeight: 700, color: active ? color : T.textHi }}>{names[key]}</span>
                        </div>
                        <div style={{ width: 14, height: 14, borderRadius: "50%", border: `2px solid ${active ? color : T.borderMid}`,
                          display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {active && <div style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />}
                        </div>
                      </div>
                      <div style={{ fontSize: 10, color: T.textDim, marginBottom: 4 }}>{descs[key]}</div>
                      {pt && (
                        <div style={{ fontSize: 11, color: active ? color : T.textMid, fontFamily: T.mono }}>
                          ({pt.x.toFixed(3)}, {pt.y.toFixed(3)})
                        </div>
                      )}
                      {extra && <div style={{ fontSize: 10, color: active ? color + "cc" : T.textDim, marginTop: 2 }}>{extra}</div>}
                    </div>
                  );
                })}

                {points.length === 3 && centersResult?.eulerLine && (
                  <div className="mt-3 rounded-lg p-3" style={{ background: centerVis.eulerLine ? "rgba(15,118,110,0.10)" : T.card, border: `1.5px solid ${centerVis.eulerLine ? "#0f766e" : T.borderDim}` }}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#14b8a6" }}>{t.eulerLineTitle}</span>
                      <button onClick={() => toggleCenter("eulerLine")} style={{ fontSize: 10, color: centerVis.eulerLine ? "#14b8a6" : T.textMid, background: "none", border: "none", padding: 0 }}>
                        {centerVis.eulerLine ? (lang === "zh" ? "隱藏" : "Hide") : (lang === "zh" ? "顯示" : "Show")}
                      </button>
                    </div>
                    {centersResult.eulerLine.isEquilateral ? (
                      <p style={{ fontSize: 10, color: T.textMid, lineHeight: 1.55 }}>{t.eulerLineEquilateral}</p>
                    ) : (
                      <>
                        <p style={{ fontSize: 10, color: T.textMid, lineHeight: 1.55 }}>{t.eulerLineDesc}</p>
                        <div className="grid grid-cols-2 gap-1.5 mt-2" style={{ fontFamily: T.mono, fontSize: 10 }}>
                          <div style={{ color: "#14b8a6" }}>{t.eulerLineRatio}</div>
                          <div style={{ color: T.textMid }}>OG={fmt(centersResult.eulerLine.og ?? 0, 3)}</div>
                          <div style={{ color: T.textMid }}>GH={fmt(centersResult.eulerLine.gh ?? 0, 3)}</div>
                          <div style={{ color: "#f59e0b" }}>{t.ninePointCenter}=({fmt(centersResult.eulerLine.ninePointCenter?.x ?? 0, 3)}, {fmt(centersResult.eulerLine.ninePointCenter?.y ?? 0, 3)})</div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </TabsContent>

              {/* ── Area tab ── */}
              <TabsContent value="area" className="flex-1 overflow-y-auto p-3">
                <TechCard title={t.tab2DArea} color={T.amber}>
                  {baseResult && !unresolvedK ? (
                    <div className="text-center py-4">
                      <div style={{ fontSize: 42, fontWeight: 900, color: T.amber, fontFamily: T.mono, lineHeight: 1 }}>
                        {fmt(baseResult.area)}
                      </div>
                      <div style={{ fontSize: 11, color: T.textDim, marginTop: 4 }}>{t.unitAreaSq}</div>
                      <div style={{ fontSize: 10, color: T.textDim, marginTop: 6 }}>{t.formulaArea}</div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: T.textDim, textAlign: "center", padding: "16px 0", lineHeight: 1.6 }}>
                      {unresolvedK
                        ? (lang === "zh" ? "面積仍含參數 k；請輸入 k 的數值後再作數值計算。" : "Area still contains k; enter a value for k before numerical calculation.")
                        : (lang === "zh" ? "需先求解多邊形" : "Solve polygon first")}
                    </div>
                  )}
                </TechCard>
              </TabsContent>
            </Tabs>

          ) : step === 2 && solidResult ? (
            <Tabs value={step2Tab} onValueChange={(v) => setStep2Tab(v as typeof step2Tab)} className="flex-1 flex flex-col">
              <TabsList className="grid grid-cols-3 m-2 mb-0"
                style={{ background: T.card, border: `1px solid ${T.borderDim}` }}>
                <TabsTrigger value="volume" className="text-xs">{t.tabVolume}</TabsTrigger>
                <TabsTrigger value="faces" className="text-xs">{t.tabFaces}</TabsTrigger>
                <TabsTrigger value="matrix" className="text-xs">{t.tabDihedralMatrix}</TabsTrigger>
              </TabsList>
              <div className="grid grid-cols-2 gap-1 mx-2 mb-0 mt-1">
                {(["linePlane", "unfold", "net", "vectors"] as const).map((tab) => (
                  <button key={tab} onClick={() => { setStep2Tab(tab); if (tab === "vectors") setVectorView(true); }}
                    style={{
                      flex: 1, padding: "4px 0", fontSize: 10, borderRadius: 5, fontWeight: 600,
                      background: step2Tab === tab ? T.violet : T.card,
                      color: step2Tab === tab ? "#fff" : T.textMid,
                      border: `1px solid ${step2Tab === tab ? T.violet : T.borderMid}`,
                      transition: "all 0.15s",
                    }}>
                    {tab === "linePlane" ? (lang === "zh" ? "線面交角" : "Line-Plane")
                      : tab === "unfold" ? (lang === "zh" ? "攤平圖" : "Unfold")
                      : tab === "vectors" ? (lang === "zh" ? "向量法" : "Vectors")
                      : (lang === "zh" ? "展開圖" : "Net")}
                  </button>
                ))}
              </div>

              {step2Tab === "vectors" && <div className="flex-1 min-h-0 overflow-y-auto p-3"><VectorMethodPanel
                lang={lang} faces={faces} faceAIdx={faceAIdx} faceBIdx={faceBIdx}
                onFaceAChange={setFaceAIdx} onFaceBChange={setFaceBIdx}
                analysis={vectorAnalysis} choice={vectorChoice} onChoiceChange={setVectorChoice}
                showNormals={showNormalVectors} onShowNormalsChange={setShowNormalVectors}
                showGeometry={showVectorGeometry} onShowGeometryChange={setShowVectorGeometry}
              /></div>}

              <TabsContent value="volume" className="flex-1 overflow-y-auto p-3">
                <TechCard title={t.tabVolume} color={T.amber}>
                  <div className="text-center py-4">
                    <div style={{ fontSize: 42, fontWeight: 900, color: T.amber, fontFamily: T.mono, lineHeight: 1 }}>
                      {fmt(solidResult.volume)}
                    </div>
                    <div style={{ fontSize: 11, color: T.textDim, marginTop: 4 }}>{t.unitVolCube}</div>
                    <div style={{ fontSize: 10, color: T.textDim, marginTop: 6 }}>
                      {solidType === "prism" ? t.formulaPrism : t.formulaPyramid}
                    </div>
                  </div>
                  <div style={{ borderTop: `1px solid ${T.borderDim}`, margin: "8px 0" }} />
                  <TechRow label={t.labelBaseArea} value={fmt(baseResult?.area ?? 0)} state="solved" />
                  <TechRow label={t.labelHeightH} value={fmt(height)} state="given" />
                  <div style={{ borderTop: `1px solid ${T.borderDim}`, margin: "8px 0" }} />
                  <div style={{ fontSize: 10, color: T.textMid, marginBottom: 4 }}>{t.labelLateralEdges}</div>
                  {solidResult.lateralEdgeLengths.map((len, i) => (
                    <TechRow key={i} label={solidResult.lateralEdgeLabels[i]} value={fmt(len)} state="solved" />
                  ))}
                </TechCard>
              </TabsContent>

              <TabsContent value="faces" className="flex-1 overflow-y-auto p-3">
                <TechCard title={t.tabFaces} color={T.cyan}>
                  {solidResult.faces.map((face, i) => {
                    const isHL = faceAIdx === i || faceBIdx === i;
                    return (
                      <div key={i} onClick={() => handleFaceClick(i)}
                        className="flex items-center justify-between py-1.5 px-2 rounded-md mb-1 cursor-pointer transition-all"
                        style={{
                          background: isHL ? getFaceColor(i) + "18" : T.card,
                          border: `1.5px solid ${isHL ? getFaceColor(i) : T.borderDim}`,
                        }}>
                        <div className="flex items-center gap-2">
                          <div style={{ width: 10, height: 10, borderRadius: 2, background: getFaceColor(i) }} />
                          <span style={{ fontSize: 11, fontWeight: 700, color: getFaceColor(i) }}>{face.name}</span>
                          <span style={{ fontSize: 10, color: T.textDim }}>
                            ({face.type === "base" ? (lang === "zh" ? "底" : "base")
                              : face.type === "top" ? (lang === "zh" ? "頂" : "top")
                              : (lang === "zh" ? "側" : "side")})
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: T.amber, fontFamily: T.mono }}>
                          {solidResult.faceAreas[i].toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </TechCard>
              </TabsContent>

              <TabsContent value="matrix" className="flex-1 overflow-y-auto p-3">
                <TechCard title={t.tabDihedralMatrix} color={T.violet}>
                  <p style={{ fontSize: 10, color: T.textDim, marginBottom: 8 }}>{t.dihedralMatrixHint}</p>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                      <thead>
                        <tr>
                          <th style={{ padding: "4px 6px", color: T.textDim, borderBottom: `1px solid ${T.borderDim}`, textAlign: "left" }}>
                            {t.colFace}
                          </th>
                          {solidResult.faces.map((f, i) => (
                            <th key={i} style={{
                              padding: "4px 6px", color: getFaceColor(i), textAlign: "center",
                              borderBottom: `1px solid ${T.borderDim}`, fontFamily: T.mono, minWidth: 44,
                            }}>{f.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {solidResult.faces.map((rowFace, ri) => (
                          <tr key={ri}>
                            <td style={{ padding: "3px 6px", fontWeight: 700, color: getFaceColor(ri) }}>{rowFace.name}</td>
                            {solidResult.faces.map((_, ci) => {
                              const val = solidResult.dihedralMatrix[ri][ci];
                              const isSel = (ri === faceAIdx && ci === faceBIdx) || (ri === faceBIdx && ci === faceAIdx);
                              return (
                                <td key={ci}
                                  onClick={() => { if (ri !== ci) { setFaceAIdx(ri); setFaceBIdx(ci); } }}
                                  style={{
                                    padding: "3px 6px", textAlign: "center", cursor: ri !== ci ? "pointer" : "default",
                                    color: ri === ci ? T.textDim : isSel ? "#000d1a" : T.textHi,
                                    background: isSel ? T.amber : "transparent",
                                    fontFamily: T.mono, fontWeight: isSel ? 700 : 400,
                                    borderRadius: 3,
                                  }}>
                                  {ri === ci ? "—" : `${val.toFixed(1)}°`}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </TechCard>
              </TabsContent>

              {/* ── Line-Plane Angle tab ── */}
              {step2Tab === "linePlane" && (
                <div className="flex-1 overflow-y-auto p-3">
                  <TechCard title={lang === "zh" ? "線面交角" : "Line-Plane Angle"} color={T.violet}>
                    <p style={{ fontSize: 10, color: T.textDim, marginBottom: 10 }}>
                      {lang === "zh" ? "選擇一條稜線和一個平面，即時顯示線面交角" : "Select an edge and a face to compute the line-plane angle"}
                    </p>
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{lang === "zh" ? "稜線" : "Edge"}</div>
                      <Select value={String(lpEdgeIdx)} onValueChange={(v) => setLpEdgeIdx(Number(v))}>
                        <SelectTrigger className="h-7 text-xs tech-input" style={{ color: T.violet }}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {solidEdges.map((e, i) => (
                            <SelectItem key={i} value={String(i)}>
                              <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{e.label}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 10, color: T.textMid, marginBottom: 3 }}>{lang === "zh" ? "平面" : "Face"}</div>
                      <Select value={String(lpFaceIdx)} onValueChange={(v) => setLpFaceIdx(Number(v))}>
                        <SelectTrigger className="h-7 text-xs tech-input" style={{ color: getFaceColor(lpFaceIdx), fontWeight: 700 }}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {faces.map((f, i) => (
                            <SelectItem key={i} value={String(i)}>
                              <span style={{ color: getFaceColor(i) }}>{f.name}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {lpAngleDeg !== null ? (
                      <div className="flex flex-col gap-3">
                        <div className="rounded-lg p-3 text-center" style={{ background: T.bg, border: `1px solid ${T.violet}44` }}>
                          <div style={{ fontSize: 10, color: T.textMid, marginBottom: 4 }}>
                            <span style={{ fontFamily: "'JetBrains Mono', monospace", color: T.violet }}>
                              {solidEdges[lpEdgeIdx]?.label}
                            </span>
                            {" ∩ "}
                            <span style={{ color: getFaceColor(lpFaceIdx) }}>{faces[lpFaceIdx]?.name}</span>
                          </div>
                          <div style={{ fontSize: 36, fontWeight: 900, color: T.violet, fontFamily: "'JetBrains Mono', monospace", lineHeight: 1 }}>
                            {lpAngleDeg.toFixed(2)}°
                          </div>
                          <div style={{ fontSize: 10, color: T.textDim, marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>
                            ≈ {((lpAngleDeg * Math.PI) / 180).toFixed(4)} rad
                          </div>
                        </div>
                        {/* LaTeX steps for line-plane angle */}
                        {(() => {
                          const edge = solidEdges[lpEdgeIdx];
                          const face = faces[lpFaceIdx];
                          if (!edge || !face || !solidResult) return null;
                          // Compute 3D vertex positions (same logic as lpAngleDeg)
                          const allV: Record<string, { x: number; y: number; z: number }> = {};
                          displayPoints.forEach((p) => { allV[p.label] = { x: p.x, y: p.y, z: p.z ?? 0 }; });
                          if (solidType === "prism") {
                            displayPoints.forEach((p, i) => { allV[topLabels[i] || `${p.label}'`] = { x: p.x, y: p.y, z: (p.z ?? 0) + height }; });
                          } else {
                            const cx = displayPoints.reduce((s, p) => s + p.x, 0) / displayPoints.length;
                            const cy = displayPoints.reduce((s, p) => s + p.y, 0) / displayPoints.length;
                            allV[apexLabel] = apexOverride ?? { x: cx, y: cy, z: height };
                          }
                          const ep1 = allV[edge.v1];
                          const ep2 = allV[edge.v2];
                          if (!ep1 || !ep2) return null;
                          const d = { x: ep2.x - ep1.x, y: ep2.y - ep1.y, z: ep2.z - ep1.z };
                          const n = face.normal;
                          const dLen = Math.sqrt(d.x**2+d.y**2+d.z**2);
                          const nLen = Math.sqrt(n.x**2+n.y**2+n.z**2);
                          const dotVal = d.x*n.x+d.y*n.y+d.z*n.z;
                          const sinVal = Math.abs(dotVal)/(dLen*nLen);
                          const f4 = (v: number) => v.toFixed(4);
                          const f3 = (v: number) => v.toFixed(3);
                          const steps = [
                            `\\text{Step 1: Edge direction vector}`,
                            `\\vec{\\ell} = (${f3(d.x)},\\; ${f3(d.y)},\\; ${f3(d.z)})`,
                            `\\text{Step 2: Face normal vector}`,
                            `\\vec{n}_{${face.name}} = (${f3(n.x)},\\; ${f3(n.y)},\\; ${f3(n.z)})`,
                            `\\text{Step 3: Dot product}`,
                            `\\vec{\\ell} \\cdot \\vec{n} = (${f3(d.x)})(${f3(n.x)}) + (${f3(d.y)})(${f3(n.y)}) + (${f3(d.z)})(${f3(n.z)}) = ${f4(dotVal)}`,
                            `\\text{Step 4: Magnitudes}`,
                            `|\\vec{\\ell}| = ${f4(dLen)},\\quad |\\vec{n}| = ${f4(nLen)}`,
                            `\\text{Step 5: Line-plane angle}`,
                            `\\theta = \\arcsin\\left(\\frac{|\\vec{\\ell} \\cdot \\vec{n}|}{|\\vec{\\ell}||\\vec{n}|}\\right) = \\arcsin\\left(\\frac{${f4(Math.abs(dotVal))}}{${f4(dLen)} \\times ${f4(nLen)}}\\right)`,
                            `= \\arcsin(${f4(sinVal)}) = ${lpAngleDeg.toFixed(2)}^\\circ`,
                          ];
                          return (
                            <div style={{ background: T.card, border: `1px solid ${T.borderDim}`, borderRadius: 8, padding: "10px 12px" }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: T.violet, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 8 }}>
                                {lang === "zh" ? "計算步驟" : "Calculation Steps"}
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {steps.map((s, i) => (
                                  <div key={i} style={{
                                    padding: "3px 7px", borderRadius: 4,
                                    background: s.startsWith("\\text") ? "rgba(139,92,246,0.1)" : "transparent",
                                    borderLeft: s.startsWith("\\text") ? `3px solid ${T.violet}` : "none",
                                  }}>
                                    <KaTeXRenderer latex={s} block={!s.startsWith("\\text")} className="text-xs" />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                                        ) : (
                      <p style={{ fontSize: 10, textAlign: "center", color: T.textDim }}>
                        {lang === "zh" ? "請選擇稜線和平面" : "Select an edge and a face"}
                      </p>
                    )}
                  </TechCard>

                  {/* ── Three Perpendiculars Theorem ── */}
                  <TechCard title={lang === "zh" ? "三垂線定理" : "Three Perpendiculars Theorem"} color={T.green}>
                    <p style={{ fontSize: 10, color: T.textDim, marginBottom: 8, lineHeight: 1.6 }}>
                      {lang === "zh"
                        ? "設 PA 為斜線，A 在平面 α 上，O 為 P 在平面 α 的垂足（PO ⊥ α）。若 OA ⊥ l（l 在 α 內），則 PA ⊥ l。"
                        : "Let PA be a slant line with A on plane α, and O the foot of perpendicular from P to α (PO ⊥ α). If OA ⊥ l (l in α), then PA ⊥ l."}
                    </p>
                    {lpAngleDeg !== null && faces[lpFaceIdx] ? (() => {
                      // Compute P, A, O from selected edge and face
                      const edge = solidEdges[lpEdgeIdx];
                      const face = faces[lpFaceIdx];
                      if (!edge || !face || !solidResult) return null;
                      const allV: Record<string, { x: number; y: number; z: number }> = {};
                      displayPoints.forEach((p) => { allV[p.label] = { x: p.x, y: p.y, z: p.z ?? 0 }; });
                      if (solidType === "prism") {
                        displayPoints.forEach((p, i) => { allV[topLabels[i] || `${p.label}'`] = { x: p.x, y: p.y, z: (p.z ?? 0) + height }; });
                      } else {
                        const cx = displayPoints.reduce((s, p) => s + p.x, 0) / displayPoints.length;
                        const cy = displayPoints.reduce((s, p) => s + p.y, 0) / displayPoints.length;
                        allV[apexLabel] = apexOverride ?? { x: cx, y: cy, z: height };
                      }
                      const ep1 = allV[edge.v1];
                      const ep2 = allV[edge.v2];
                      if (!ep1 || !ep2) return null;
                      // Face normal
                      const fn = face.normal;
                      const fnLen = Math.sqrt(fn.x**2+fn.y**2+fn.z**2);
                      const fnUnit = { x: fn.x/fnLen, y: fn.y/fnLen, z: fn.z/fnLen };
                      // Foot of perpendicular from ep1 to face plane
                      const fv0 = face.vertices[0];
                      const dot1 = (ep1.x-fv0.x)*fnUnit.x+(ep1.y-fv0.y)*fnUnit.y+(ep1.z-fv0.z)*fnUnit.z;
                      const dot2 = (ep2.x-fv0.x)*fnUnit.x+(ep2.y-fv0.y)*fnUnit.y+(ep2.z-fv0.z)*fnUnit.z;
                      // P = endpoint further from plane, A = closer
                      const isEp1P = Math.abs(dot1) >= Math.abs(dot2);
                      const ptP = isEp1P ? ep1 : ep2;
                      const ptA = isEp1P ? ep2 : ep1;
                      const labelP = isEp1P ? edge.v1 : edge.v2;
                      const labelA = isEp1P ? edge.v2 : edge.v1;
                      const distP = isEp1P ? dot1 : dot2;
                      // O = P - distP * fnUnit
                      const ptO = { x: ptP.x - distP*fnUnit.x, y: ptP.y - distP*fnUnit.y, z: ptP.z - distP*fnUnit.z };
                      const poLen = Math.abs(distP);
                      const oaVec = { x: ptA.x-ptO.x, y: ptA.y-ptO.y, z: ptA.z-ptO.z };
                      const oaLen = Math.sqrt(oaVec.x**2+oaVec.y**2+oaVec.z**2);
                      const paVec = { x: ptA.x-ptP.x, y: ptA.y-ptP.y, z: ptA.z-ptP.z };
                      const paLen = Math.sqrt(paVec.x**2+paVec.y**2+paVec.z**2);
                      const f3 = (v: number) => v.toFixed(3);
                      const f4 = (v: number) => v.toFixed(4);
                      // Check OA ⊥ face normal (OA should be in the plane)
                      const oaDotN = oaVec.x*fnUnit.x+oaVec.y*fnUnit.y+oaVec.z*fnUnit.z;
                      // For three perp theorem: user selects a line l in the face
                      // We use face edges as candidate lines l
                      const faceEdges: { label: string; v1: string; v2: string }[] = [];
                      for (let i = 0; i < face.vertices.length; i++) {
                        const j = (i+1) % face.vertices.length;
                        const vl1 = face.vertexLabels?.[i] ?? `V${i}`;
                        const vl2 = face.vertexLabels?.[j] ?? `V${j}`;
                        faceEdges.push({ label: `${vl1}${vl2}`, v1: vl1, v2: vl2 });
                      }
                      return (
                        <div className="flex flex-col gap-2">
                          {/* P, O, A summary */}
                          <div className="rounded p-2" style={{ background: T.bg, border: `1px solid ${T.green}44`, fontSize: 10 }}>
                            <div style={{ color: T.green, fontWeight: 700, marginBottom: 4 }}>
                              {lang === "zh" ? "三點坐標" : "Key Points"}
                            </div>
                            <div style={{ fontFamily: "'JetBrains Mono', monospace", color: T.textMid, lineHeight: 1.8 }}>
                              <div><span style={{ color: T.amber }}>P</span> = {labelP} = ({f3(ptP.x)}, {f3(ptP.y)}, {f3(ptP.z)})</div>
                              <div><span style={{ color: T.cyan }}>A</span> = {labelA} = ({f3(ptA.x)}, {f3(ptA.y)}, {f3(ptA.z)})</div>
                              <div><span style={{ color: "#dc2626" }}>O</span> = ({f3(ptO.x)}, {f3(ptO.y)}, {f3(ptO.z)}) <span style={{ color: T.textDim }}>(垂足)</span></div>
                            </div>
                          </div>
                          {/* LaTeX steps */}
                          <div style={{ background: T.card, border: `1px solid ${T.borderDim}`, borderRadius: 8, padding: "10px 12px" }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: T.green, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 8 }}>
                              {lang === "zh" ? "三垂線定理驗證" : "Three Perpendiculars Verification"}
                            </div>
                            <div className="flex flex-col gap-1.5">
                              {[
                                `\\text{Step 1: PO \\perp \\alpha (given, PO = ${f3(poLen)})}`,
                                `PO = |${f3(distP)}| = ${f3(poLen)}`,
                                `\\vec{PO} = -(${f4(distP)})\\hat{n},\\quad \\vec{PO} \\times \\hat{n} = \\vec{0}`,
                                `\\text{Step 2: OA in plane \\alpha}`,
                                `\\vec{OA} = (${f3(oaVec.x)},\\; ${f3(oaVec.y)},\\; ${f3(oaVec.z)}),\\; |OA| = ${f3(oaLen)}`,
                                `\\vec{OA} \\cdot \\hat{n} = ${f4(oaDotN)} \\approx 0 \\Rightarrow OA \\subset \\alpha`,
                                `\\text{Step 3: By Three Perp. Thm}`,
                                `\\text{If } OA \\perp l \\Rightarrow PA \\perp l`,
                                `\\text{Verification: } |PA| = ${f3(paLen)},\\; |PO| = ${f3(poLen)},\\; |OA| = ${f3(oaLen)}`,
                                `|PA|^2 = |PO|^2 + |OA|^2 = ${f3(poLen**2)} + ${f3(oaLen**2)} = ${f3(poLen**2+oaLen**2)} \\approx ${f3(paLen**2)}`,
                              ].map((s, i) => (
                                <div key={i} style={{
                                  padding: "3px 7px", borderRadius: 4,
                                  background: s.startsWith("\\text") ? "rgba(16,185,129,0.1)" : "transparent",
                                  borderLeft: s.startsWith("\\text") ? `3px solid ${T.green}` : "none",
                                }}>
                                  <KaTeXRenderer latex={s} block={!s.startsWith("\\text")} className="text-xs" />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })() : (
                      <p style={{ fontSize: 10, textAlign: "center", color: T.textDim }}>
                        {lang === "zh" ? "請先選擇稜線和平面以計算三垂線定理" : "Select an edge and face above to apply the theorem"}
                      </p>
                    )}
                  </TechCard>
                </div>
              )}
              {/* ── Dihedral Unfold tab ── */}
              {step2Tab === "unfold" && (
                <div className="flex-1 overflow-y-auto p-3" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <TechCard title={lang === "zh" ? "交角攞平圖" : "Dihedral Unfold"} color={T.amber}>
                    <p style={{ fontSize: 10, color: T.textDim, marginBottom: 8 }}>
                      {lang === "zh" ? "展示兩個選中面攞平後的 2D 圖像，請先在「交角矩陣」選取兩個面" : "2D diagram of the two selected faces unfolded flat. Select faces in the Dihedral Matrix tab first."}
                    </p>
                    {faceAIdx !== faceBIdx ? (
                      <DihedralUnfold2D
                        faceA={faces[faceAIdx]}
                        faceB={faces[faceBIdx]}
                        faceAIndex={faceAIdx}
                        faceBIndex={faceBIdx}
                        angleDeg={dihedralDeg}
                      />
                    ) : (
                      <div style={{ fontSize: 12, color: T.textDim, textAlign: "center", padding: "24px 0" }}>
                        {lang === "zh" ? "請先選取兩個不同的平面" : "Please select two different faces first"}
                      </div>
                    )}
                  </TechCard>

                  {/* ── Inverse Dihedral Panel ── */}
                  <TechCard title={lang === "zh" ? "反向計算：已知二面角求高度" : "Inverse: Find Height from Dihedral Angle"} color={T.violet}>
                    <p style={{ fontSize: 10, color: T.textDim, marginBottom: 10 }}>
                      {lang === "zh"
                        ? "輸入目標二面角，自動求出立體的高度，並更新 3D 視圖"
                        : "Enter the target dihedral angle to find the required height and update the 3D solid."}
                    </p>

                    {faceAIdx === faceBIdx ? (
                      <p style={{ fontSize: 11, color: T.textDim, textAlign: "center" }}>
                        {lang === "zh" ? "請先在「交角矩陣」選取兩個不同的面" : "Select two different faces in the Dihedral Matrix tab first"}
                      </p>
                    ) : (
                      <>
                        {/* Current angle display */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
                          background: T.card, borderRadius: 6, padding: "6px 10px", marginBottom: 8 }}>
                          <span style={{ fontSize: 10, color: T.textMid }}>
                            {lang === "zh" ? "目前二面角" : "Current dihedral"}
                          </span>
                          <span style={{ fontSize: 14, fontWeight: 700, fontFamily: T.mono, color: T.amber }}>
                            {dihedralDeg.toFixed(2)}°
                          </span>
                        </div>

                        {/* Input row */}
                        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                          <div style={{ flex: 1, position: "relative" }}>
                            <Input
                              type="number"
                              min="1" max="179" step="0.1"
                              value={invTargetAngle}
                              onChange={(e) => {
                                setInvTargetAngle(e.target.value);
                                setInvResult(null);
                              }}
                              onKeyDown={(e) => e.key === "Enter" && handleInverseSolve()}
                              style={{
                                background: T.input, border: `1px solid ${T.borderMid}`,
                                color: T.textHi, fontSize: 13, fontFamily: T.mono,
                                paddingRight: 28,
                              }}
                              placeholder={lang === "zh" ? "目標角度" : "Target angle"}
                            />
                            <span style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                              fontSize: 12, color: T.textMid, pointerEvents: "none" }}>°</span>
                          </div>
                          <Button
                            onClick={handleInverseSolve}
                            disabled={invSolving || faceAIdx === faceBIdx}
                            style={{
                              background: T.violet, color: "#fff", fontSize: 12, fontWeight: 700,
                              padding: "0 14px", borderRadius: 6, minWidth: 64,
                              opacity: invSolving ? 0.7 : 1,
                            }}
                          >
                            {invSolving ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              lang === "zh" ? "求解" : "Solve"
                            )}
                          </Button>
                        </div>

                        {/* Result display */}
                        {invResult && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {/* Status banner */}
                            <div style={{
                              display: "flex", alignItems: "center", gap: 8,
                              padding: "8px 10px", borderRadius: 6,
                              background: invResult.found
                                ? "rgba(0,255,157,0.08)" : "rgba(255,68,102,0.08)",
                              border: `1px solid ${
                                invResult.found ? T.green + "44" : T.rose + "44"
                              }`,
                            }}>
                              {invResult.found ? (
                                <CheckCircle2 size={14} color={T.green} />
                              ) : (
                                <AlertCircle size={14} color={T.rose} />
                              )}
                              <span style={{ fontSize: 11, color: invResult.found ? T.green : T.rose, fontWeight: 600 }}>
                                {invResult.found
                                  ? (lang === "zh" ? "成功求解" : "Solution found")
                                  : (lang === "zh" ? "無解（角度超出範圍）" : "No solution (angle out of range)")}
                              </span>
                            </div>

                            {/* Result values */}
                            {invResult.found && invResult.height !== null && (
                              <>
                                <div style={{
                                  display: "flex", justifyContent: "space-between", alignItems: "center",
                                  background: T.card, borderRadius: 6, padding: "8px 12px",
                                  border: `1px solid ${T.violet}44`,
                                }}>
                                  <span style={{ fontSize: 11, color: T.textMid }}>
                                    {lang === "zh" ? "所需高度 h" : "Required height h"}
                                  </span>
                                  <span style={{ fontSize: 18, fontWeight: 900, fontFamily: T.mono, color: T.violet }}>
                                    {invResult.height.toFixed(4)}
                                  </span>
                                </div>
                                <div style={{ display: "flex", gap: 6 }}>
                                  <div style={{
                                    flex: 1, background: T.card, borderRadius: 6,
                                    padding: "6px 10px", textAlign: "center",
                                  }}>
                                    <div style={{ fontSize: 9, color: T.textDim, marginBottom: 2 }}>
                                      {lang === "zh" ? "目標角度" : "Target"}
                                    </div>
                                    <div style={{ fontSize: 13, fontFamily: T.mono, color: T.amber }}>
                                      {parseFloat(invTargetAngle).toFixed(2)}°
                                    </div>
                                  </div>
                                  <div style={{
                                    flex: 1, background: T.card, borderRadius: 6,
                                    padding: "6px 10px", textAlign: "center",
                                  }}>
                                    <div style={{ fontSize: 9, color: T.textDim, marginBottom: 2 }}>
                                      {lang === "zh" ? "實際角度" : "Actual"}
                                    </div>
                                    <div style={{ fontSize: 13, fontFamily: T.mono, color: T.green }}>
                                      {invResult.actualAngle.toFixed(4)}°
                                    </div>
                                  </div>
                                </div>
                                <p style={{ fontSize: 10, color: T.textDim, textAlign: "center" }}>
                                  {lang === "zh"
                                    ? "✓ 高度已自動更新至 3D 視圖"
                                    : "✓ Height applied to 3D solid"}
                                </p>
                              </>
                            )}

                            {/* Range info when out of range */}
                            {!invResult.inRange && (
                              <div style={{ fontSize: 10, color: T.textMid, padding: "6px 10px",
                                background: T.card, borderRadius: 6 }}>
                                {lang === "zh"
                                  ? `可達角度範圍：${invResult.minAngle.toFixed(1)}° – ${invResult.maxAngle.toFixed(1)}°`
                                  : `Achievable range: ${invResult.minAngle.toFixed(1)}° – ${invResult.maxAngle.toFixed(1)}°`}
                              </div>
                            )}

                            {/* Bisection steps toggle */}
                            {invResult.found && invResult.iterations.length > 0 && (
                              <>
                                <button
                                  onClick={() => setInvShowSteps(!invShowSteps)}
                                  style={{
                                    display: "flex", alignItems: "center", gap: 4,
                                    fontSize: 10, color: T.textMid, background: "none",
                                    border: "none", cursor: "pointer", padding: "2px 0",
                                  }}
                                >
                                  {invShowSteps ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                  {lang === "zh"
                                    ? `二分法計算步驟（${invResult.iterations.length} 步）`
                                    : `Bisection steps (${invResult.iterations.length} iterations)`}
                                </button>
                                {invShowSteps && (
                                  <div style={{
                                    maxHeight: 180, overflowY: "auto",
                                    background: T.card, borderRadius: 6,
                                    padding: "6px 8px",
                                    border: `1px solid ${T.borderDim}`,
                                  }}>
                                    <div style={{ display: "grid", gridTemplateColumns: "1.5rem 1fr 1fr",
                                      gap: "2px 8px", fontSize: 10, fontFamily: T.mono }}>
                                      <span style={{ color: T.textDim }}>#</span>
                                      <span style={{ color: T.textDim }}>h</span>
                                      <span style={{ color: T.textDim }}>角度</span>
                                      {invResult.iterations.map((it, i) => (
                                        <>
                                          <span key={`n${i}`} style={{ color: T.textDim }}>{i + 1}</span>
                                          <span key={`h${i}`} style={{ color: T.cyan }}>{it.h.toFixed(4)}</span>
                                          <span key={`a${i}`} style={{
                                            color: Math.abs(it.angle - parseFloat(invTargetAngle)) < 0.01
                                              ? T.green : T.amber
                                          }}>{it.angle.toFixed(2)}°</span>
                                        </>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </TechCard>
                </div>
              )}

              {/* ── Solid Net tab ── */}
              {step2Tab === "net" && (
                <div className="flex-1 overflow-y-auto p-3">
                  <TechCard title={lang === "zh" ? "展開圖" : "Net (Unfolded)"} color={T.green}>
                    <p style={{ fontSize: 10, color: T.textDim, marginBottom: 8 }}>
                      {lang === "zh" ? "立體展開後的平面圖，虚線為折疊線" : "Flat net of the solid; dashed lines are fold edges"}
                    </p>
                    <SolidNet2D faces={solidResult.faces} />
                  </TechCard>
                </div>
              )}

            </Tabs>
          ) : (
            <div className="flex items-center justify-center h-full" style={{ fontSize: 13, color: T.textDim }}>
              {t.viewerNeedPoints}
            </div>
                    )}
        </aside>
        )}
      </div>
    </div>
  );
}
// ── Sub-components ────────────────────────────────────────────────────────────

function TechCard({ title, children, color = "#00d4ff" }: { title: string; children: React.ReactNode; color?: string }) {
  return (
    <div style={{ background: "#141d35", border: "1px solid #1e2d4a", borderRadius: 10, padding: 12 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase",
        color, borderBottom: "1px solid #1e2d4a", paddingBottom: 6, marginBottom: 8,
      }}>{title}</div>
      {children}
    </div>
  );
}

function TechRow({
  label, value, state = "unknown", color, highlight = false,
}: {
  label: string; value: string; state?: "given" | "solved" | "unknown";
  color?: string; highlight?: boolean;
}) {
  const stateColor = state === "given" ? "#00d4ff" : state === "solved" ? "#00ff9d" : "#3d5070";
  return (
    <div className="flex items-center justify-between py-0.5">
      <span style={{ fontSize: 11, color: color ?? "#8899bb" }}>{label}</span>
      <div className="flex items-center gap-1.5">
        <span style={{
          fontSize: 11, fontFamily: "'JetBrains Mono', monospace",
          color: highlight ? "#ffb800" : state === "unknown" ? "#3d5070" : "#e8f0ff",
          fontWeight: highlight ? 700 : 400,
        }}>{value}</span>
        {state !== "unknown" && (
          <span style={{
            fontSize: 9, padding: "1px 5px", borderRadius: 3,
            background: state === "given" ? "rgba(0,212,255,0.1)" : "rgba(0,255,157,0.1)",
            border: `1px solid ${stateColor}44`, color: stateColor,
            fontFamily: "'JetBrains Mono', monospace",
          }}>{state === "given" ? "given" : "solved"}</span>
        )}
      </div>
    </div>
  );
}
