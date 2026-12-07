/**
 * BaseCanvas2D — Interactive 2D canvas for the base polygon
 * Deep tech dark theme: navy bg, cyan grid, coloured vertices
 */
import { useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from "react";
import type { NamedPoint, Point2D, CentersResult } from "@/lib/geometry";
import { getFaceColor, CENTER_COLORS } from "@/lib/geometry";

export interface CenterVisibility {
  centroid: boolean;
  circumcenter: boolean;
  incenter: boolean;
  orthocenter: boolean;
  circumcircle: boolean;
  incircle: boolean;
  eulerLine: boolean;
}

interface BaseCanvas2DProps {
  points: NamedPoint[];
  onPointMove?: (index: number, x: number, y: number) => void;
  showGrid?: boolean;
  showCoordinates?: boolean;
  centers?: CentersResult | null;
  centerVisibility?: CenterVisibility;
}

export interface BaseCanvas2DHandle {
  getCanvas: () => HTMLCanvasElement | null;
}

const VERTEX_RADIUS = 7;
const DRAG_HIT = 16;

const BaseCanvas2D = forwardRef<BaseCanvas2DHandle, BaseCanvas2DProps>(function BaseCanvas2D({
  points,
  onPointMove,
  showGrid = true,
  showCoordinates = true,
  centers,
  centerVisibility,
}, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useImperativeHandle(ref, () => ({
    getCanvas: () => canvasRef.current,
  }));
  const dragIdx = useRef<number>(-1);
  const scaleRef = useRef<number>(50);
  const originRef = useRef<[number, number]>([300, 240]);

  const computeTransform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0) return;
    const W = canvas.width, H = canvas.height;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs, 0) - 1;
    const maxX = Math.max(...xs, 0) + 1;
    const minY = Math.min(...ys, 0) - 1;
    const maxY = Math.max(...ys, 0) + 1;
    const rangeX = maxX - minX || 4;
    const rangeY = maxY - minY || 4;
    const pad = 72;
    const scale = Math.min((W - pad * 2) / rangeX, (H - pad * 2) / rangeY, 100);
    scaleRef.current = scale;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    originRef.current = [W / 2 - cx * scale, H / 2 + cy * scale];
  }, [points]);

  const w2c = (x: number, y: number): [number, number] => {
    const [ox, oy] = originRef.current;
    const s = scaleRef.current;
    return [ox + x * s, oy - y * s];
  };
  const c2w = (cx: number, cy: number): [number, number] => {
    const [ox, oy] = originRef.current;
    const s = scaleRef.current;
    return [(cx - ox) / s, (oy - cy) / s];
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    const n = points.length;

    // Background — white
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Grid
    if (showGrid) {
      const s = scaleRef.current;
      const [ox, oy] = originRef.current;
      ctx.strokeStyle = "#e8edf5";
      ctx.lineWidth = 1;
      for (let x = ox % s; x < W; x += s) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = oy % s; y < H; y += s) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      // Axes
      ctx.strokeStyle = "#b0bdd0";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(W, oy); ctx.stroke();
      // Axis labels
      ctx.fillStyle = "#8899bb";
      ctx.font = "11px 'Space Grotesk', sans-serif";
      ctx.textAlign = "right"; ctx.textBaseline = "bottom";
      ctx.fillText("x", W - 4, oy - 4);
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText("y", ox + 4, 4);
      // Tick values
      ctx.font = "9px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#8899bb";
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (let x = ox % s; x < W; x += s) {
        const wx = Math.round((x - ox) / s);
        if (wx !== 0) ctx.fillText(String(wx), x, oy + 3);
      }
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      for (let y = oy % s; y < H; y += s) {
        const wy = Math.round((oy - y) / s);
        if (wy !== 0) ctx.fillText(String(wy), ox - 3, y);
      }
    }

    if (n < 2) return;

    // Circumcircle
    if (centerVisibility?.circumcircle && centers?.circumcenter && centers.circumradius) {
      const [ccx, ccy] = w2c(centers.circumcenter.x, centers.circumcenter.y);
      const r = centers.circumradius * scaleRef.current;
      ctx.beginPath(); ctx.arc(ccx, ccy, r, 0, Math.PI * 2);
      ctx.strokeStyle = CENTER_COLORS.circumcenter + "55";
      ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }

    // Incircle
    if (centerVisibility?.incircle && centers?.incenter && centers.inradius) {
      const [icx, icy] = w2c(centers.incenter.x, centers.incenter.y);
      const r = centers.inradius * scaleRef.current;
      ctx.beginPath(); ctx.arc(icx, icy, r, 0, Math.PI * 2);
      ctx.strokeStyle = CENTER_COLORS.incenter + "55";
      ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
    }

    // Polygon fill
    ctx.beginPath();
    const [fx, fy] = w2c(points[0].x, points[0].y);
    ctx.moveTo(fx, fy);
    for (let i = 1; i < n; i++) {
      const [px, py] = w2c(points[i].x, points[i].y);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(0,120,200,0.06)";
    ctx.fill();

    // Edges + labels
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay] = w2c(points[i].x, points[i].y);
      const [bx, by] = w2c(points[j].x, points[j].y);
      ctx.strokeStyle = "#0077cc";
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const dx = bx - ax, dy = by - ay;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = (-dy / len) * 15, ny = (dx / len) * 15;
      ctx.font = "bold 11px 'Space Grotesk', sans-serif";
      ctx.fillStyle = "#0055aa";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(`${points[i].label}${points[j].label}`, mx + nx, my + ny);
    }

    // Angle arcs
    for (let i = 0; i < n; i++) {
      const prev = points[(i - 1 + n) % n];
      const curr = points[i];
      const next = points[(i + 1) % n];
      const [cx2, cy2] = w2c(curr.x, curr.y);
      const [px2, py2] = w2c(prev.x, prev.y);
      const [nx2, ny2] = w2c(next.x, next.y);
      const a1 = Math.atan2(py2 - cy2, px2 - cx2);
      const a2 = Math.atan2(ny2 - cy2, nx2 - cx2);
      ctx.strokeStyle = "#0077cc66";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx2, cy2, 14, a1, a2, false); ctx.stroke();
    }

    // Euler line: for any non-equilateral triangle, O, G, H are collinear
    // and OG:GH = 1:2.  The nine-point centre N is the midpoint of OH.
    const showEuler = centerVisibility?.eulerLine && centers?.eulerLine;
    if (showEuler && centers?.circumcenter && centers.orthocenter && centers.eulerLine?.ninePointCenter) {
      const O = centers.circumcenter;
      const H = centers.orthocenter;
      const N = centers.eulerLine.ninePointCenter;
      const [ox, oy] = w2c(O.x, O.y);
      const [hx, hy] = w2c(H.x, H.y);
      const lineLength = Math.hypot(hx - ox, hy - oy);
      if (!centers.eulerLine.isEquilateral && lineLength > 1e-4) {
        const dx = (hx - ox) / lineLength;
        const dy = (hy - oy) / lineLength;
        const extension = Math.min(32, lineLength * 0.25);
        ctx.save();
        ctx.strokeStyle = "#0f766e";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(ox - dx * extension, oy - dy * extension);
        ctx.lineTo(hx + dx * extension, hy + dy * extension);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = "bold 10px 'Space Grotesk', sans-serif";
        ctx.fillStyle = "#0f766e";
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        const labelX = (ox + hx) / 2 + dy * 13;
        const labelY = (oy + hy) / 2 - dx * 13;
        ctx.strokeStyle = "rgba(255,255,255,0.94)"; ctx.lineWidth = 3;
        ctx.strokeText("Euler line", labelX, labelY);
        ctx.fillText("Euler line", labelX, labelY);
        ctx.restore();
      }
      const [nx, ny] = w2c(N.x, N.y);
      ctx.beginPath(); ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#b45309"; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = "bold 11px 'Space Grotesk', sans-serif";
      ctx.fillStyle = "#b45309"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.strokeStyle = "rgba(255,255,255,0.94)"; ctx.lineWidth = 3;
      const nLabel = centers.eulerLine.isEquilateral ? "O=G=H=N" : "N";
      ctx.strokeText(nLabel, nx + 8, ny - 2);
      ctx.fillText(nLabel, nx + 8, ny - 2);
    }

    // Centers
    const drawCenter = (pt: Point2D | null | undefined, label: string, color: string, visible: boolean) => {
      if (!visible || !pt) return;
      const [cx2, cy2] = w2c(pt.x, pt.y);
      // Glow
      const grad = ctx.createRadialGradient(cx2, cy2, 2, cx2, cy2, 14);
      grad.addColorStop(0, color + "aa"); grad.addColorStop(1, "transparent");
      ctx.beginPath(); ctx.arc(cx2, cy2, 14, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();
      // Cross
      ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx2 - 7, cy2); ctx.lineTo(cx2 + 7, cy2);
      ctx.moveTo(cx2, cy2 - 7); ctx.lineTo(cx2, cy2 + 7); ctx.stroke();
      // Dot
      ctx.beginPath(); ctx.arc(cx2, cy2, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      // Label
      ctx.font = "bold 11px 'Space Grotesk', sans-serif";
      ctx.fillStyle = color; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(label, cx2 + 8, cy2 - 2);
      if (showCoordinates) {
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = color + "99"; ctx.textBaseline = "top";
        ctx.fillText(`(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`, cx2 + 8, cy2 + 2);
      }
    };

    if (centers) {
      drawCenter(centers.centroid, "G", CENTER_COLORS.centroid, (centerVisibility?.centroid ?? false) || !!showEuler);
      drawCenter(centers.circumcenter, "O", CENTER_COLORS.circumcenter, (centerVisibility?.circumcenter ?? false) || !!showEuler);
      drawCenter(centers.incenter, "I", CENTER_COLORS.incenter, centerVisibility?.incenter ?? false);
      drawCenter(centers.orthocenter, "H", CENTER_COLORS.orthocenter, (centerVisibility?.orthocenter ?? false) || !!showEuler);
    }

    // Vertices
    for (let i = 0; i < n; i++) {
      const [vx, vy] = w2c(points[i].x, points[i].y);
      const color = getFaceColor(i + 2);
      // Glow
      const grd = ctx.createRadialGradient(vx, vy, 0, vx, vy, 16);
      grd.addColorStop(0, color + "55"); grd.addColorStop(1, "transparent");
      ctx.beginPath(); ctx.arc(vx, vy, 16, 0, Math.PI * 2);
      ctx.fillStyle = grd; ctx.fill();
      // Dot
      ctx.beginPath(); ctx.arc(vx, vy, VERTEX_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
      // Put names and coordinates on the outside of the polygon, rather than
      // always above/below a point. This reduces collisions for compact shapes.
      const polyCenterX = points.reduce((sum, point) => sum + w2c(point.x, point.y)[0], 0) / n;
      const polyCenterY = points.reduce((sum, point) => sum + w2c(point.x, point.y)[1], 0) / n;
      let outX = vx - polyCenterX;
      let outY = vy - polyCenterY;
      const outLen = Math.hypot(outX, outY) || 1;
      outX /= outLen; outY /= outLen;
      const nameX = vx + outX * (VERTEX_RADIUS + 13);
      const nameY = vy + outY * (VERTEX_RADIUS + 13);
      ctx.font = "bold 13px 'Space Grotesk', sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(255,255,255,0.94)"; ctx.lineWidth = 4;
      ctx.strokeText(points[i].label, nameX, nameY);
      ctx.fillStyle = color;
      ctx.fillText(points[i].label, nameX, nameY);
      if (showCoordinates) {
        // Coordinates follow the label farther outside and use a smaller halo.
        const coordX = vx + outX * (VERTEX_RADIUS + 31);
        const coordY = vy + outY * (VERTEX_RADIUS + 31);
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 3;
        ctx.strokeText(`(${points[i].x.toFixed(1)}, ${points[i].y.toFixed(1)})`, coordX, coordY);
        ctx.fillStyle = "#62748a";
        ctx.fillText(`(${points[i].x.toFixed(1)}, ${points[i].y.toFixed(1)})`, coordX, coordY);
      }
    }
  }, [points, showGrid, showCoordinates, centers, centerVisibility]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      if (dragIdx.current < 0) computeTransform();
      draw();
    });
    ro.observe(canvas);
    canvas.width = canvas.offsetWidth || 600;
    canvas.height = canvas.offsetHeight || 480;
    if (dragIdx.current < 0) computeTransform();
    draw();
    return () => ro.disconnect();
  }, [computeTransform, draw]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    return [(e.clientX - rect.left) * sx, (e.clientY - rect.top) * sy];
  };

  const hitTest = (cx: number, cy: number): number => {
    for (let i = 0; i < points.length; i++) {
      const [vx, vy] = w2c(points[i].x, points[i].y);
      if (Math.hypot(cx - vx, cy - vy) <= DRAG_HIT) return i;
    }
    return -1;
  };

  // Tenth-unit snapping feels precise while still making each drag visibly update.
  const snap = (v: number) => Math.round(v * 10) / 10;

  return (
    <canvas
      ref={canvasRef}
      style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair", touchAction: "none" }}
      onPointerDown={(e) => {
        const idx = hitTest(...getPos(e));
        dragIdx.current = idx;
        if (idx >= 0) {
          e.currentTarget.setPointerCapture(e.pointerId);
          e.preventDefault();
        }
      }}
      onPointerMove={(e) => {
        if (dragIdx.current < 0 || !onPointMove) return;
        const [cx, cy] = getPos(e);
        const [wx, wy] = c2w(cx, cy);
        onPointMove(dragIdx.current, snap(wx), snap(wy));
        e.preventDefault();
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        dragIdx.current = -1;
        computeTransform();
        draw();
      }}
      onPointerCancel={() => { dragIdx.current = -1; }}
      onPointerLeave={(e) => {
        // Pointer capture keeps a legitimate drag alive outside the canvas.
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) dragIdx.current = -1;
      }}
    />
  );
});

export default BaseCanvas2D;
