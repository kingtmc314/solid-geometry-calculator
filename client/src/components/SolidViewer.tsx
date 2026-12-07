/**
 * SolidViewer — Three.js 3D rendering
 *
 * Features:
 * - High-contrast face colours (vivid, easily distinguishable)
 * - Click a face to select it (first click = face A, second = face B)
 * - Dihedral helper: shared edge + arc + arms drawn INSIDE the faces
 * - Draggable 3D vertices (drag to adjust height/position)
 * - Line-plane angle: select an edge + a face
 * - White background
 */
import { useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Face3D, NamedPoint, SolidType } from "@/lib/geometry";
import { getFaceColor, dihedralArcInfo } from "@/lib/geometry";
import { getDisplayNormals, type analyzePlanePair, type VectorAngleChoice } from "@/lib/vectorGeometry";

export interface SolidViewerProps {
  points: NamedPoint[];
  solidType: SolidType;
  height: number;
  apexLabel: string;
  topLabels?: string[];
  /** Fit a new/imported solid into narrow viewports without refitting during drag. */
  fitToModel?: boolean;
  fitKey?: string;
  faces: Face3D[];
  highlightFaceIndices: number[];
  onFaceClick?: (faceIndex: number) => void;
  // Vertex drag: called with vertex label + delta x/y/z
  onVertexDrag?: (label: string, newX: number, newY: number, newZ: number) => void;
  // Line-plane angle: highlighted edge (two vertex labels)
  highlightEdge?: [string, string] | null;
  // Line-plane angle result
  linePlaneAngle?: number | null;
  // Line-plane angle: the face (plane) for correct projection
  linePlaneFace?: Face3D | null;
  // Optional free position for a pyramid apex; preserves the selected height in the calculator.
  apexPosition?: { x: number; y: number; z: number } | null;
  showGeometricHelpers?: boolean;
  vectorAnalysis?: ReturnType<typeof analyzePlanePair>;
  vectorAngleChoice?: VectorAngleChoice;
  showNormalVectors?: boolean;
}

export interface SolidViewerHandle {
  getCanvas: () => HTMLCanvasElement | null;
  zoom: (factor: number) => void;
  resetView: () => void;
}

// Our coord system → Three.js: (x, y, z) → (x, z, -y)
function toThree(p: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(p.x, p.z, -p.y);
}

function buildFaceGeometry(
  verts: { x: number; y: number; z: number }[]
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  verts.forEach((v) => {
    const t = toThree(v);
    positions.push(t.x, t.y, t.z);
  });
  for (let i = 1; i < verts.length - 1; i++) {
    indices.push(0, i, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeTextSprite(
  text: string,
  color: string,
  fontSize = 24,
  _bgAlpha = 0 // kept for API compatibility; labels remain transparent
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = `bold ${fontSize}px 'Space Grotesk', sans-serif`;
  // Longer custom labels need a canvas sized to their actual measured width.
  const textWidth = Math.ceil(ctx.measureText(text).width);
  canvas.width = Math.max(112, textWidth + 36);
  canvas.height = Math.max(56, fontSize + 30);
  const draw = canvas.getContext("2d")!;
  draw.font = `bold ${fontSize}px 'Space Grotesk', sans-serif`;
  draw.textAlign = "center";
  draw.textBaseline = "middle";
  const x = canvas.width / 2;
  const y = canvas.height / 2;
  // Transparent label with a restrained white halo: readable without a boxed background.
  draw.strokeStyle = "rgba(255,255,255,0.94)";
  draw.lineWidth = Math.max(3, fontSize * 0.18);
  draw.lineJoin = "round";
  draw.strokeText(text, x, y);
  draw.fillStyle = color;
  draw.fillText(text, x, y);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  sprite.userData.textMetrics = { width: canvas.width, height: canvas.height, fontSize };
  return sprite;
}

/** Clamp a point to be inside a face polygon (project onto face plane and clamp) */
function faceCentroid(verts: { x: number; y: number; z: number }[]): THREE.Vector3 {
  const n = verts.length;
  const cx = verts.reduce((s, v) => s + v.x, 0) / n;
  const cy = verts.reduce((s, v) => s + v.y, 0) / n;
  const cz = verts.reduce((s, v) => s + v.z, 0) / n;
  return toThree({ x: cx, y: cy, z: cz });
}

/** Lerp a point toward face centroid to keep it inside the face */
function insideFacePoint(
  pt: THREE.Vector3,
  faceVerts: { x: number; y: number; z: number }[],
  t = 0.35
): THREE.Vector3 {
  const c = faceCentroid(faceVerts);
  return pt.clone().lerp(c, t);
}
/**
 * Find how far a ray from `origin` in direction `dir` travels before hitting
 * the boundary of a convex polygon (face). Returns the distance, or fallback
 * if no intersection is found within maxDist.
 */
function rayFaceBoundaryDist(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  faceVerts: { x: number; y: number; z: number }[],
  fallback: number
): number {
  const n = faceVerts.length;
  let minT = Infinity;
  for (let i = 0; i < n; i++) {
    const a = toThree(faceVerts[i]);
    const b = toThree(faceVerts[(i + 1) % n]);
    // Segment a→b, ray: origin + t*dir
    // Solve in 2D using the two most-varying axes
    const ab = b.clone().sub(a);
    const ao = origin.clone().sub(a);
    // Cross products to find t (ray param) and s (segment param)
    const denom = dir.x * ab.z - dir.z * ab.x;
    if (Math.abs(denom) > 1e-8) {
      const t = (ao.x * ab.z - ao.z * ab.x) / denom;
      const s = (ao.x * dir.z - ao.z * dir.x) / denom;
      if (t > 0.01 && s >= -0.01 && s <= 1.01 && t < minT) minT = t;
    }
    const denom2 = dir.x * ab.y - dir.y * ab.x;
    if (Math.abs(denom2) > 1e-8) {
      const t2 = (ao.x * ab.y - ao.y * ab.x) / denom2;
      const s2 = (ao.x * dir.y - ao.y * dir.x) / denom2;
      if (t2 > 0.01 && s2 >= -0.01 && s2 <= 1.01 && t2 < minT) minT = t2;
    }
    const denom3 = dir.y * ab.z - dir.z * ab.y;
    if (Math.abs(denom3) > 1e-8) {
      const t3 = (ao.y * ab.z - ao.z * ab.y) / denom3;
      const s3 = (ao.y * dir.z - ao.z * dir.y) / denom3;
      if (t3 > 0.01 && s3 >= -0.01 && s3 <= 1.01 && t3 < minT) minT = t3;
    }
  }
  return isFinite(minT) ? minT : fallback;
}

/**
 * Draw a right-angle square marker at `corner` using TubeGeometry for thick lines.
 * dirA and dirB are the two arm directions (unit vectors), size controls the square size.
 */
function makeRightAngleMarker(
  corner: THREE.Vector3,
  dirA: THREE.Vector3,
  dirB: THREE.Vector3,
  size: number,
  color: number | string
): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color });
  const tubeR = size * 0.045; // tube radius relative to size
  const segs = 4;
  const pA = corner.clone().add(dirA.clone().multiplyScalar(size));
  const pCorner = corner.clone().add(dirA.clone().multiplyScalar(size)).add(dirB.clone().multiplyScalar(size));
  const pB = corner.clone().add(dirB.clone().multiplyScalar(size));
  // Segment 1: corner → pA
  const seg1 = new THREE.CatmullRomCurve3([corner.clone(), pA]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(seg1, segs, tubeR, 4, false), mat));
  // Segment 2: pA → pCorner
  const seg2 = new THREE.CatmullRomCurve3([pA, pCorner]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(seg2, segs, tubeR, 4, false), mat));
  // Segment 3: pCorner → pB
  const seg3 = new THREE.CatmullRomCurve3([pCorner, pB]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(seg3, segs, tubeR, 4, false), mat));
  // Segment 4: pB → corner
  const seg4 = new THREE.CatmullRomCurve3([pB, corner.clone()]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(seg4, segs, tubeR, 4, false), mat));
  return g;
}

/**
 * Draw a thick arc using TubeGeometry for cross-browser compatibility.
 */
function makeThickArc(
  center: THREE.Vector3,
  startDir: THREE.Vector3,
  rotAxis: THREE.Vector3,
  angleRad: number,
  radius: number,
  tubeRadius: number,
  color: number | string,
  steps = 32
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const v = startDir.clone().applyAxisAngle(rotAxis, t * angleRad);
    pts.push(center.clone().add(v.multiplyScalar(radius)));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, steps, tubeRadius, 4, false);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
}

/**
 * Draw a thick line segment using TubeGeometry.
 */
function makeThickLine(
  from: THREE.Vector3,
  to: THREE.Vector3,
  tubeRadius: number,
  color: number | string
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([from, to]);
  const geo = new THREE.TubeGeometry(curve, 2, tubeRadius, 4, false);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
}

/** Cross-browser dashed helper made from short TubeGeometry segments. */
function makeDashedThickLine(
  from: THREE.Vector3,
  to: THREE.Vector3,
  tubeRadius: number,
  color: number | string,
  dash = 0.20,
  gap = 0.12,
): THREE.Group {
  const group = new THREE.Group();
  const vector = to.clone().sub(from);
  const length = vector.length();
  if (length < 1e-5) return group;
  const direction = vector.normalize();
  for (let travelled = 0; travelled < length; travelled += dash + gap) {
    const end = Math.min(length, travelled + dash);
    if (end - travelled > 0.015) {
      group.add(makeThickLine(
        from.clone().add(direction.clone().multiplyScalar(travelled)),
        from.clone().add(direction.clone().multiplyScalar(end)),
        tubeRadius,
        color,
      ));
    }
  }
  return group;
}

/** Dispose removed dynamic helpers, including their label textures. */
function disposeGroup(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((object) => {
    const drawable = object as THREE.Mesh;
    if (drawable.geometry) geometries.add(drawable.geometry);
    if (drawable.material) (Array.isArray(drawable.material) ? drawable.material : [drawable.material]).forEach(material => {
      materials.add(material);
      const map = (material as THREE.SpriteMaterial).map;
      if (map) textures.add(map);
    });
  });
  geometries.forEach(value => value.dispose());
  materials.forEach(value => value.dispose());
  textures.forEach(value => value.dispose());
}

function fitSolidCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, faces: Face3D[], normalPadding = 0) {
  const vertices = faces.flatMap(face => face.vertices.map(toThree));
  if (!vertices.length) return;
  const sphere = new THREE.Box3().setFromPoints(vertices).getBoundingSphere(new THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) return;
  const vertical = THREE.MathUtils.degToRad(camera.fov);
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
  const distance = (sphere.radius * (1 + normalPadding) + 0.5) / Math.sin(Math.min(vertical, horizontal) / 2) * 1.15;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).add(new THREE.Vector3(12, 9, 12).normalize().multiplyScalar(distance));
  camera.lookAt(sphere.center);
  controls.update();
}

const SolidViewer = forwardRef<SolidViewerHandle, SolidViewerProps>(function SolidViewer({
  points,
  solidType,
  height,
  apexLabel,
  topLabels,
  fitToModel = false,
  fitKey,
  faces,
  highlightFaceIndices,
  onFaceClick,
  onVertexDrag,
  highlightEdge,
  linePlaneAngle,
  linePlaneFace,
  apexPosition,
  showGeometricHelpers = true,
  vectorAnalysis,
  vectorAngleChoice = "acute",
  showNormalVectors = false,
}, ref) {
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const frameRef = useRef<number>(0);
  const meshMapRef = useRef<Map<string, number>>(new Map());

  // Vertex drag state
  const isDraggingRef = useRef(false);
  const dragVertexRef = useRef<{ label: string; startX: number; startY: number; startZ: number; startPosX: number; startPosY: number } | null>(null);
  const vertexMeshMapRef = useRef<Map<string, { mesh: THREE.Mesh; label: string; z: number }>>(new Map());
  const fitData = useRef({ enabled: fitToModel, faces, normalPadding: showNormalVectors ? 0.35 : 0 });
  fitData.current = { enabled: fitToModel, faces, normalPadding: showNormalVectors ? 0.35 : 0 };

  useImperativeHandle(ref, () => ({
    getCanvas: () => rendererRef.current?.domElement ?? null,
    zoom: (factor: number) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      // Keep a broad, practical safety range rather than fixing the view distance.
      const dir = camera.position.clone().sub(controls.target).normalize();
      const dist = camera.position.distanceTo(controls.target);
      const newDist = Math.max(0.35, Math.min(500, dist * factor));
      camera.position.copy(controls.target.clone().add(dir.multiplyScalar(newDist)));
      controls.update();
    },
    resetView: () => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      if (fitData.current.enabled) { fitSolidCamera(camera, controls, fitData.current.faces, fitData.current.normalPadding); return; }
      controls.target.set(0, 0, 0);
      camera.position.set(12, 9, 12);
      camera.lookAt(controls.target);
      controls.update();
    },
  }));

  // ── Init scene once ──────────────────────────────────────────────────────
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    sceneRef.current = scene;

    // No grid — clean gmath-style white background

    const w = mount.clientWidth || 600;
    const h = mount.clientHeight || 450;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 1000);
    camera.position.set(12, 9, 12);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);
    // Set touch-action:none on the WebGL canvas so OrbitControls
    // can handle touch events without blocking the rest of the page
    renderer.domElement.style.touchAction = "none";
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.35;
    controls.maxDistance = 500;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const dir1 = new THREE.DirectionalLight(0xffffff, 0.9);
    dir1.position.set(15, 20, 10);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0xddeeff, 0.5);
    dir2.position.set(-10, 5, -8);
    scene.add(dir2);

    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);
      controls.update();
      // Vertex labels follow their anchor with a camera-facing offset. This keeps
      // text from sitting directly on a point as the user rotates the solid.
      scene.traverse((obj) => {
        if (fitData.current.enabled && obj instanceof THREE.Sprite && obj.userData.textMetrics) {
          const metrics = obj.userData.textMetrics;
          const direction = camera.getWorldDirection(new THREE.Vector3());
          const depth = Math.max(0.1, obj.position.clone().sub(camera.position).dot(direction));
          const unitsPerPixel = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, mount.clientHeight);
          const labelHeight = unitsPerPixel * (obj.userData.followAnchor ? 12 : 10) * metrics.height / metrics.fontSize;
          obj.scale.set(labelHeight * metrics.width / metrics.height, labelHeight, 1);
        }
        if (obj instanceof THREE.Sprite && obj.userData.followAnchor) {
          const anchor = obj.userData.followAnchor as THREE.Vector3;
          const toCamera = camera.position.clone().sub(anchor).normalize();
          const up = camera.up.clone().normalize();
          const side = new THREE.Vector3().crossVectors(toCamera, up);
          if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
          side.normalize();
          obj.position.copy(anchor)
            .add(toCamera.multiplyScalar(0.12))
            .add(up.multiplyScalar(fitData.current.enabled ? 0.45 : (obj.userData.labelLift ?? 0.26)))
            .add(side.multiplyScalar(obj.userData.labelSide ?? 0.10));
        }
      });
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!mount) return;
      const nw = mount.clientWidth;
      const nh = mount.clientHeight;
      if (nw === 0 || nh === 0) return;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      if (fitData.current.enabled && !isDraggingRef.current) fitSolidCamera(camera, controls, fitData.current.faces, fitData.current.normalPadding);
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(frameRef.current);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const camera = cameraRef.current, controls = controlsRef.current;
    if (fitToModel && camera && controls) fitSolidCamera(camera, controls, fitData.current.faces, fitData.current.normalPadding);
  }, [fitToModel, fitKey, showNormalVectors]);

  // ── Click handler ────────────────────────────────────────────────────────
  const handleClick = useCallback(
    (e: MouseEvent) => {
      if (!onFaceClick || isDraggingRef.current) return;
      const mount = mountRef.current;
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      const scene = sceneRef.current;
      if (!mount || !renderer || !camera || !scene) return;

      const rect = mount.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(x, y), camera);

      const meshes: THREE.Mesh[] = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && meshMapRef.current.has(obj.uuid)) {
          meshes.push(obj);
        }
      });

      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const faceIdx = meshMapRef.current.get(hits[0].object.uuid);
        if (faceIdx !== undefined) onFaceClick(faceIdx);
      }
    },
    [onFaceClick]
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    mount.addEventListener("click", handleClick);
    return () => mount.removeEventListener("click", handleClick);
  }, [handleClick]);

  // ── Vertex drag handlers ─────────────────────────────────────────────────
  useEffect(() => {
    if (!onVertexDrag) return;
    const mount = mountRef.current;
    const renderer = rendererRef.current;
    if (!mount || !renderer) return;

    const getVertexAt = (e: PointerEvent) => {
      const camera = cameraRef.current;
      const scene = sceneRef.current;
      if (!camera || !scene) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
      const spheres: THREE.Mesh[] = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData.label) spheres.push(obj);
      });
      const hits = raycaster.intersectObjects(spheres, false);
      if (!hits.length) return null;
      const obj = hits[0].object as THREE.Mesh;
      return {
        label: obj.userData.label as string,
        startZ: obj.userData.z as number,
        startPosX: obj.userData.posX as number,
        startPosY: obj.userData.posY as number,
      };
    };

    const rayToPointOnElevation = (e: PointerEvent, elevation: number, fallbackX: number, fallbackY: number) => {
      const camera = cameraRef.current;
      if (!camera) return { x: fallbackX, y: fallbackY };
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      // Our geometry elevation z maps to Three.js y, so this is a horizontal
      // editing plane at the selected vertex's current height.
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -elevation);
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      return hit ? { x: hit.x, y: -hit.z } : { x: fallbackX, y: fallbackY };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const vertex = getVertexAt(e);
      if (!vertex) return;
      dragVertexRef.current = {
        label: vertex.label,
        startX: e.clientX,
        startY: e.clientY,
        startZ: vertex.startZ,
        startPosX: vertex.startPosX,
        startPosY: vertex.startPosY,
      };
      isDraggingRef.current = false;
      const controls = controlsRef.current;
      if (controls) controls.enabled = false;
      renderer.domElement.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    };

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragVertexRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = drag.startY - e.clientY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) isDraggingRef.current = true;
      if (!isDraggingRef.current) return;
      if (e.shiftKey) {
        // Shift controls elevation; the normal gesture edits x/y shape directly.
        const newZ = drag.startZ + dy * 0.035;
        onVertexDrag(drag.label, drag.startPosX, drag.startPosY, newZ);
      } else {
        const next = rayToPointOnElevation(e, drag.startZ, drag.startPosX, drag.startPosY);
        onVertexDrag(drag.label, next.x, next.y, drag.startZ);
      }
      e.preventDefault();
    };

    const finishDrag = (e: PointerEvent) => {
      if (!dragVertexRef.current) return;
      renderer.domElement.releasePointerCapture?.(e.pointerId);
      dragVertexRef.current = null;
      if (controlsRef.current) controlsRef.current.enabled = true;
      window.setTimeout(() => { isDraggingRef.current = false; }, 40);
    };

    // Capture phase gets vertex intent before OrbitControls receives the event.
    renderer.domElement.addEventListener("pointerdown", onPointerDown, true);
    renderer.domElement.addEventListener("pointermove", onPointerMove, true);
    renderer.domElement.addEventListener("pointerup", finishDrag, true);
    renderer.domElement.addEventListener("pointercancel", finishDrag, true);
    return () => {
      renderer.domElement.removeEventListener("pointerdown", onPointerDown, true);
      renderer.domElement.removeEventListener("pointermove", onPointerMove, true);
      renderer.domElement.removeEventListener("pointerup", finishDrag, true);
      renderer.domElement.removeEventListener("pointercancel", finishDrag, true);
    };
  }, [onVertexDrag]);

  // ── Rebuild solid mesh ───────────────────────────────────────────────────
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || faces.length === 0 || points.length < 3) return;

    const old = scene.getObjectByName("solidGroup");
    if (old) scene.remove(old);
    meshMapRef.current.clear();
    vertexMeshMapRef.current.clear();

    const group = new THREE.Group();
    group.name = "solidGroup";

    const isHL = (i: number) => highlightFaceIndices.includes(i);
    const anyHL = highlightFaceIndices.length > 0;

    // ── Face meshes — gmath style ────────────────────────────────────────────
    // gmath: faceA=light blue, faceB=light orange, others=very faint
    const gmathHL = ["#b8c8f0", "#f5ddb8", "#c8e8c0", "#f0e0b8", "#d8c8f0", "#b8e8f0"];
    const gmathAll = ["#d0dcf4", "#faebd0", "#d8f0d4", "#f8ecd4", "#e8d8f4", "#d0ecf8"];
    faces.forEach((face, fi) => {
      const highlighted = isHL(fi);
      const hlIdx = highlightFaceIndices.indexOf(fi);
      let fillColor: string;
      let fillOpacity: number;
      if (highlighted) {
        fillColor = gmathHL[hlIdx % gmathHL.length];
        fillOpacity = 0.60;
      } else if (!anyHL) {
        fillColor = gmathAll[fi % gmathAll.length];
        fillOpacity = 0.45;
      } else {
        fillColor = "#eeeeee";
        fillOpacity = 0.08;
      }
      const geo = buildFaceGeometry(face.vertices);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(fillColor),
        transparent: true,
        opacity: fillOpacity,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      meshMapRef.current.set(mesh.uuid, fi);
      group.add(mesh);
      // Black edges — gmath style
      const edges = new THREE.EdgesGeometry(geo);
      const edgeOpacity = anyHL ? (highlighted ? 1.0 : 0.15) : 0.80;
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x111111,
        linewidth: 1,
        transparent: true,
        opacity: edgeOpacity,
      });
      group.add(new THREE.LineSegments(edges, lineMat));
    });
    // ── Vertex spheres + labels — gmath style ────────────────────────────────────────────
    const allVerts: Array<{ pos: { x: number; y: number; z: number }; label: string }> = [];
    const n = points.length;
    points.forEach((p) => allVerts.push({ pos: { x: p.x, y: p.y, z: p.z ?? 0 }, label: p.label }));
    if (solidType === "prism") {
      points.forEach((p, i) =>
        allVerts.push({ pos: { x: p.x, y: p.y, z: (p.z ?? 0) + height }, label: topLabels?.[i] || `${p.label}'` })
      );
    } else {
      const cx = points.reduce((s, p) => s + p.x, 0) / n;
      const cy = points.reduce((s, p) => s + p.y, 0) / n;
      const baseZ = points.reduce((s, p) => s + (p.z ?? 0), 0) / n;
      allVerts.push({ pos: apexPosition ?? { x: cx, y: cy, z: baseZ + height }, label: apexLabel });
    }
    allVerts.forEach(({ pos, label }) => {
      const tp = toThree(pos);
      // gmath style: black solid dot for vertex
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 14, 14),
        new THREE.MeshBasicMaterial({ color: 0x111111 })
      );
      sphere.position.copy(tp);
      sphere.userData = { label, z: pos.z, posX: pos.x, posY: pos.y };
      group.add(sphere);
      vertexMeshMapRef.current.set(sphere.uuid, { mesh: sphere, label, z: pos.z });
      // Black label with white halo
      const sprite = makeTextSprite(label, "#111111", 18);
      sprite.userData.followAnchor = tp.clone();
      sprite.userData.labelLift = 0.26;
      sprite.userData.labelSide = 0.10;
      sprite.position.copy(tp).add(new THREE.Vector3(0.12, 0.34, 0.10));
      sprite.scale.set(1.0, 0.62, 1);
      group.add(sprite);
    });
    // ── Highlighted edge for line-plane angle ────────────────────────────
    if (highlightEdge && highlightEdge.length === 2) {
      const [labelA, labelB] = highlightEdge;
      const vA = allVerts.find((v) => v.label === labelA);
      const vB = allVerts.find((v) => v.label === labelB);
      if (vA && vB) {
        const pA3 = toThree(vA.pos); // one endpoint
        const pB3 = toThree(vB.pos); // other endpoint
        const edgeLen = pA3.distanceTo(pB3);

        // Draw the highlighted edge PA in black (thick)
        group.add(makeThickLine(pA3, pB3, 0.045, 0x111111));

        if (linePlaneAngle !== null && linePlaneAngle !== undefined && linePlaneFace) {
          // Determine which endpoint is NOT on the face (the "P" — the elevated point)
          // and which is on the face (the "A")
          const faceNorm = linePlaneFace.normal; // {x,y,z}
          const faceVert0 = linePlaneFace.vertices[0]; // a point on the plane
          // Convert face normal to Three.js coords: (x,y,z) → (x,z,-y)
          const faceN = new THREE.Vector3(faceNorm.x, faceNorm.z, -faceNorm.y).normalize();
          const faceP0 = toThree(faceVert0);

          // Project both endpoints onto the face plane
          const distA = pA3.clone().sub(faceP0).dot(faceN);
          const distB = pB3.clone().sub(faceP0).dot(faceN);

          // P = the endpoint further from the plane, A = closer to plane
          let ptP: THREE.Vector3, ptA: THREE.Vector3;
          let labelP: string, labelA_str: string;
          if (Math.abs(distA) >= Math.abs(distB)) {
            ptP = pA3; ptA = pB3;
            labelP = labelA; labelA_str = labelB;
          } else {
            ptP = pB3; ptA = pA3;
            labelP = labelB; labelA_str = labelA;
          }

          // O = projection of P onto the face plane
          const ptO = ptP.clone().sub(faceN.clone().multiplyScalar(ptP.clone().sub(faceP0).dot(faceN)));

          // PA = slant line (already drawn above)
          // OA = projection line in the plane (dashed dark blue)
          const oaLen = ptO.distanceTo(ptA);
          if (oaLen > 0.05) {
            group.add(makeDashedThickLine(ptO, ptA, 0.022, 0x1d4ed8));
          }

          // PO = perpendicular from P to plane (dashed dark red)
          const poLen = ptP.distanceTo(ptO);
          if (poLen > 0.05) {
            group.add(makeDashedThickLine(ptP, ptO, 0.022, 0xdc2626));
          }

          // Right-angle marker at O (PO ⊥ OA)
          if (oaLen > 0.05 && poLen > 0.05) {
            const dirOA = ptA.clone().sub(ptO).normalize();
            const dirOP = ptP.clone().sub(ptO).normalize();
            const sqSize = Math.min(oaLen, poLen) * 0.18;
            group.add(makeRightAngleMarker(ptO, dirOA, dirOP, sqSize, 0x111111));
          }

          // O dot (black)
          const oDot = new THREE.Mesh(
            new THREE.SphereGeometry(0.08, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0x111111 })
          );
          oDot.position.copy(ptO);
          group.add(oDot);

          // Labels: P, O, A
          const oLbl = makeTextSprite("O", "#dc2626", 18, 0);
          oLbl.position.set(ptO.x - 0.22, ptO.y + 0.28, ptO.z - 0.1);
          oLbl.scale.set(1.0, 1.0, 1);
          group.add(oLbl);

          // Angle arc at A between OA and PA
          const angleRad = linePlaneAngle * Math.PI / 180;
          const arcR = Math.min(edgeLen * 0.35, 0.8);
          const dirAO = ptO.clone().sub(ptA).normalize();
          const dirAP = ptP.clone().sub(ptA).normalize();
          const rotAxisArc = new THREE.Vector3().crossVectors(dirAO, dirAP).normalize();
          if (rotAxisArc.length() > 0.01 && angleRad > 0.01) {
            group.add(makeThickArc(ptA, dirAO, rotAxisArc, angleRad, arcR, 0.030, 0xb45309));
          }

          // Angle label near A
          const arcMidDir = dirAO.clone().applyAxisAngle(rotAxisArc, angleRad * 0.5);
          const lblPos = ptA.clone().add(arcMidDir.multiplyScalar(arcR + 0.35));
          const lbl = makeTextSprite(`θ=${linePlaneAngle.toFixed(1)}°`, "#b45309", 18, 0);
          lbl.position.copy(lblPos);
          lbl.scale.set(1.6, 0.8, 1);
          group.add(lbl);

          // Suppress unused variable warnings
          void labelP; void labelA_str;
        } else if (linePlaneAngle !== null && linePlaneAngle !== undefined) {
          // Fallback: no face data, just show angle label
          const edgeMid = pA3.clone().add(pB3).multiplyScalar(0.5);
          const lbl = makeTextSprite(`θ=${linePlaneAngle.toFixed(1)}°`, "#b45309", 18, 0);
          lbl.position.set(edgeMid.x + 0.1, edgeMid.y + 0.32, edgeMid.z + 0.1);
          lbl.scale.set(1.6, 0.8, 1);
          group.add(lbl);
        }
      }
    }

    // ── Dihedral helper — drawn INSIDE the faces ─────────────────────────
    if (
      showGeometricHelpers &&
      highlightFaceIndices.length === 2 &&
      highlightFaceIndices[0] !== highlightFaceIndices[1]
    ) {
      const fA = faces[highlightFaceIndices[0]];
      const fB = faces[highlightFaceIndices[1]];
      const arcInfo = dihedralArcInfo(fA, fB);

      if (arcInfo) {
        const { arcCenter, armA, armB, sharedVerts, angleDeg } = arcInfo;

        // Shared edge (thick amber line) with vertex labels and edge length
        if (sharedVerts.length >= 2) {
          const sv0 = toThree(sharedVerts[0]);
          const sv1 = toThree(sharedVerts[1]);
          const edgeGeo = new THREE.BufferGeometry().setFromPoints([sv0, sv1]);
          group.add(makeThickLine(sv0, sv1, 0.04, 0x111111));
          // Edge length label at midpoint of shared edge
          const edgeLen = sv0.distanceTo(sv1);
          const edgeMid = sv0.clone().add(sv1).multiplyScalar(0.5);
          const edgeLenLbl = makeTextSprite(`${edgeLen.toFixed(2)}`, "#b45309", 14, 0);
          edgeLenLbl.position.set(edgeMid.x + 0.04, edgeMid.y + 0.28, edgeMid.z + 0.04);
          edgeLenLbl.scale.set(1.2, 0.6, 1);
          group.add(edgeLenLbl);
          // Vertex labels at shared edge endpoints
          const sv0Labels = fA.vertices
            .filter(v => Math.abs(v.x - sharedVerts[0].x) < 1e-6 && Math.abs(v.y - sharedVerts[0].y) < 1e-6 && Math.abs(v.z - sharedVerts[0].z) < 1e-6);
          const sv1Labels = fA.vertices
            .filter(v => Math.abs(v.x - sharedVerts[1].x) < 1e-6 && Math.abs(v.y - sharedVerts[1].y) < 1e-6 && Math.abs(v.z - sharedVerts[1].z) < 1e-6);
          // Find matching vertex labels from allVerts
          const findLabel = (pt: { x: number; y: number; z: number }) => {
            const allV = [...points.map(p => ({ pos: { x: p.x, y: p.y, z: p.z ?? 0 }, label: p.label })),
              ...(solidType === "prism"
                ? points.map((p, i) => ({ pos: { x: p.x, y: p.y, z: (p.z ?? 0) + height }, label: topLabels?.[i] || `${p.label}'` }))
                : [{ pos: { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length, z: points.reduce((s, p) => s + (p.z ?? 0), 0) / points.length + height }, label: apexLabel }])
            ];
            return allV.find(v => Math.abs(v.pos.x - pt.x) < 0.01 && Math.abs(v.pos.y - pt.y) < 0.01 && Math.abs(v.pos.z - pt.z) < 0.01)?.label ?? "";
          };
          const lbl0 = findLabel(sharedVerts[0]);
          const lbl1 = findLabel(sharedVerts[1]);
          if (lbl0) {
            const s0 = makeTextSprite(lbl0, "#92400e", 16, 0);
            s0.position.set(sv0.x - 0.3, sv0.y + 0.4, sv0.z);
            s0.scale.set(0.9, 0.9, 1);
            group.add(s0);
          }
          if (lbl1) {
            const s1 = makeTextSprite(lbl1, "#92400e", 16, 0);
            s1.position.set(sv1.x + 0.08, sv1.y + 0.25, sv1.z);
            s1.scale.set(0.7, 0.7, 1);
            group.add(s1);
          }
        }

        const arcCenterV3 = toThree(arcCenter);
        // ── Correct dihedral angle arm directions ─────────────────────────────────
        // By definition, the dihedral angle is measured by two rays that:
        //   1. Start from the SAME point on the shared edge (arcCenter)
        //   2. Are PERPENDICULAR to the shared edge
        //   3. Each lies in its respective face plane
        // Method: project (centroid - arcCenter) onto the plane perpendicular to edgeDir
        const fACentroid = faceCentroid(fA.vertices);
        const fBCentroid = faceCentroid(fB.vertices);
        const colorA = getFaceColor(highlightFaceIndices[0]);
        const colorB = getFaceColor(highlightFaceIndices[1]);

        // Shared edge direction (unit vector in Three.js space)
        let edgeDirV3 = new THREE.Vector3(1, 0, 0); // fallback
        if (sharedVerts.length >= 2) {
          const sv0t = toThree(sharedVerts[0]);
          const sv1t = toThree(sharedVerts[1]);
          edgeDirV3 = sv1t.clone().sub(sv0t).normalize();
        }

        // armADir: component of (centroidA - arcCenter) perpendicular to shared edge
        // This is the "line of greatest slope" in face A
        const toCentA = fACentroid.clone().sub(arcCenterV3);
        const armADir = toCentA.clone().sub(edgeDirV3.clone().multiplyScalar(toCentA.dot(edgeDirV3))).normalize();

        // armBDir: same for face B
        const toCentB = fBCentroid.clone().sub(arcCenterV3);
        const armBDir = toCentB.clone().sub(edgeDirV3.clone().multiplyScalar(toCentB.dot(edgeDirV3))).normalize();

        // ── Right-angle markers: h₁⊥edge and h₂⊥edge at arcCenter ─────────────────
        // Per the dihedral angle definition (see reference image):
        //   - One right-angle square shows h₁ ⊥ shared edge (edgeDirV3)
        //   - Another shows h₂ ⊥ shared edge (edgeDirV3)
        //   Both are at arcCenter (the foot point on the shared edge)
        const squareSize = 0.20;
        // Right-angle for h₁ ⊥ shared edge: square in the plane of (armADir, edgeDirV3)
        group.add(makeRightAngleMarker(arcCenterV3, armADir, edgeDirV3, squareSize, 0x1e40af));
        // Right-angle for h₂ ⊥ shared edge: square in the plane of (armBDir, edgeDirV3)
        group.add(makeRightAngleMarker(arcCenterV3, armBDir, edgeDirV3, squareSize, 0x92400e));

        // ── h₁ arm: extend to face boundary ────────────────────────────────────────────
        const fallbackA = Math.max(1.2, arcCenterV3.distanceTo(fACentroid) * 1.8);
        const armLenAFull = rayFaceBoundaryDist(arcCenterV3, armADir, fA.vertices, fallbackA);
        const armAEnd = arcCenterV3.clone().add(armADir.clone().multiplyScalar(armLenAFull));
        const armAGeo = new THREE.BufferGeometry().setFromPoints([arcCenterV3, armAEnd]);
        group.add(makeThickLine(arcCenterV3, armAEnd, 0.035, 0x1e40af));
        // h₁ label — smaller, at 55% along arm
        const armAMid = arcCenterV3.clone().add(armADir.clone().multiplyScalar(armLenAFull * 0.55));
        const armALenLbl = makeTextSprite(`h₁=${armLenAFull.toFixed(2)}`, "#1e40af", 18, 0);
        armALenLbl.position.set(armAMid.x + 0.12, armAMid.y + 0.22, armAMid.z + 0.1);
        armALenLbl.scale.set(1.5, 0.75, 1);
        group.add(armALenLbl);
        // ── h₂ arm: extend to face boundary ────────────────────────────────────────────
        const fallbackB = Math.max(1.2, arcCenterV3.distanceTo(fBCentroid) * 1.8);
        const armLenBFull = rayFaceBoundaryDist(arcCenterV3, armBDir, fB.vertices, fallbackB);
        const armBEnd = arcCenterV3.clone().add(armBDir.clone().multiplyScalar(armLenBFull));
        const armBGeo = new THREE.BufferGeometry().setFromPoints([arcCenterV3, armBEnd]);
        group.add(makeThickLine(arcCenterV3, armBEnd, 0.035, 0x92400e));
        // h₂ label — smaller, at 55% along arm
        const armBMid = arcCenterV3.clone().add(armBDir.clone().multiplyScalar(armLenBFull * 0.55));
        const armBLenLbl = makeTextSprite(`h₂=${armLenBFull.toFixed(2)}`, "#92400e", 18, 0);
        armBLenLbl.position.set(armBMid.x - 0.12, armBMid.y + 0.22, armBMid.z + 0.1);
        armBLenLbl.scale.set(1.5, 0.75, 1);
        group.add(armBLenLbl);

        // ── Angle arc: thick TubeGeometry (gmath style) ────────────────────────────────────────────
        const actualAngleRad = Math.acos(Math.max(-1, Math.min(1, armADir.dot(armBDir))));
        const arcRadius = Math.min(armLenAFull, armLenBFull) * 0.55;
        const rotAxis = new THREE.Vector3().crossVectors(armADir, armBDir).normalize();
        if (rotAxis.length() > 0.01) {
          group.add(makeThickArc(arcCenterV3, armADir, rotAxis, actualAngleRad, arcRadius, arcRadius * 0.055, 0xb45309, 48));
          // Angle label — dark amber, at arc midpoint
          const midDir = armADir.clone().applyAxisAngle(rotAxis, actualAngleRad * 0.5);
          const midArc = arcCenterV3.clone().add(midDir.multiplyScalar(arcRadius * 1.35));
          const lbl = makeTextSprite(`θ=${angleDeg.toFixed(1)}°`, "#92400e", 20, 0);
          lbl.position.set(midArc.x + 0.08, midArc.y + 0.15, midArc.z + 0.08);
          lbl.scale.set(1.8, 0.9, 1);
          group.add(lbl);
        }
      }
    }

    scene.add(group);
    return () => { scene.remove(group); disposeGroup(group); };
  }, [points, solidType, height, apexLabel, topLabels, apexPosition, faces, highlightFaceIndices, highlightEdge, linePlaneAngle, linePlaneFace, showGeometricHelpers]);

  // Normal directions are translated to one origin, with equal display length.
  // They are not measured edges, and flipping n₂ never changes its plane.
  useEffect(() => {
    const scene = sceneRef.current, mount = mountRef.current;
    if (!scene || !mount) return;
    mount.dataset.vectorNormalCount = "0";
    delete mount.dataset.vectorNormalAngle;
    if (!showNormalVectors || !vectorAnalysis?.ok) return;
    const display = getDisplayNormals(vectorAnalysis, vectorAngleChoice);
    const first = toThree(display.first).normalize(), second = toThree(display.second).normalize();
    const fA = faces[highlightFaceIndices[0]], fB = faces[highlightFaceIndices[1]];
    const shared = fA && fB ? fA.vertices.filter(a => fB.vertices.some(b => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z) < 1e-7)) : [];
    const origin = shared.length >= 2 ? toThree({ x: (shared[0].x+shared[1].x)/2, y: (shared[0].y+shared[1].y)/2, z: (shared[0].z+shared[1].z)/2 }) : toThree(vectorAnalysis.planeA.origin);
    const bounds = new THREE.Box3().setFromPoints(faces.flatMap(face => face.vertices.map(toThree)));
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
    const length = Math.max(0.4, radius * 0.38);
    const group = new THREE.Group(); group.name = "vectorNormals";
    const drawArrow = (direction: THREE.Vector3, color: string, label: string, name: string) => {
      const tip = origin.clone().addScaledVector(direction, length);
      const headLength = length * 0.14;
      const shaftEnd = tip.clone().addScaledVector(direction, -headLength * 0.8);
      const shaft = makeThickLine(origin, shaftEnd, length * 0.012, color); shaft.name = name;
      group.add(shaft);
      const head = new THREE.Mesh(new THREE.ConeGeometry(headLength * 0.35, headLength, 16), new THREE.MeshBasicMaterial({ color }));
      head.position.copy(tip).addScaledVector(direction, -headLength/2);
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), direction); group.add(head);
      const sprite = makeTextSprite(label, color, 18);
      sprite.position.copy(tip).addScaledVector(direction, length * 0.12);
      sprite.scale.set(1, 0.5, 1); group.add(sprite);
    };
    drawArrow(first, "#1e40af", "n̂₁", "vector-normal-1");
    drawArrow(second, "#92400e", display.secondSign === -1 ? "−n̂₂" : "n̂₂", "vector-normal-2");
    const axis = new THREE.Vector3().crossVectors(first, second);
    if (axis.lengthSq() < 1e-12) axis.crossVectors(first, Math.abs(first.x) < 0.8 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0));
    axis.normalize();
    const angle = THREE.MathUtils.degToRad(display.angleDeg), arcRadius = length * 0.38;
    if (angle > 1e-7) group.add(makeThickArc(origin, first, axis, angle, arcRadius, length * 0.012, "#7c3aed"));
    const midDirection = first.clone().applyAxisAngle(axis, angle/2);
    const label = makeTextSprite(`${vectorAngleChoice === "acute" ? "α" : "β"}=${display.angleDeg.toFixed(1)}°`, "#6d28d9", 18);
    label.position.copy(origin).addScaledVector(midDirection, arcRadius * 1.5); label.scale.set(1.3, 0.6, 1); group.add(label);
    scene.add(group);
    mount.dataset.vectorNormalCount = "2"; mount.dataset.vectorNormalAngle = String(display.angleDeg);
    return () => { scene.remove(group); disposeGroup(group); mount.dataset.vectorNormalCount = "0"; delete mount.dataset.vectorNormalAngle; };
  }, [showNormalVectors, vectorAnalysis, vectorAngleChoice, faces, highlightFaceIndices]);

  return (
    <div
      ref={mountRef}
      data-testid="solid-viewer"
      className="w-full h-full"
      style={{
        minHeight: 280,
        cursor: onFaceClick ? "pointer" : "grab",
        // Required for Three.js OrbitControls on mobile:
        // Confines touch handling to this element so it doesn't
        // block taps on header/tab bar outside this div
        touchAction: "none",
      }}
    />
  );
});

export default SolidViewer;
