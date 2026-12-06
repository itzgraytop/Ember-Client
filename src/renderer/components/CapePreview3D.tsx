import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Camera, Footprints, RotateCcw, User } from 'lucide-react';
import type {
  CosmeticCategory,
  CosmeticJavaModelFile,
  CosmeticModelTransform,
} from '../../shared/types';
import {
  parseJavaModelGeometry,
  type ParsedJavaBone,
  type ParsedJavaModel,
} from '../utils/javaModelParser';

interface CapePreview3DProps {
  capeDataUrl: string | null;
  capeName?: string;
  skinUuid?: string | null;
  skinUsername?: string | null;
  skinUrl?: string | null;
  cosmeticCategory?: CosmeticCategory | null;
  cosmeticColor?: string | null;
  javaModels?: CosmeticJavaModelFile[] | null;
  modelTextureDataUrl?: string | null;
  modelTransform?: CosmeticModelTransform | null;
  showRigGizmo?: boolean;
  canvasHeight?: number;
  onCaptureSnapshot?: (dataUrl: string) => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

type FaceSide = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

interface UvRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface BoxSpec {
  id: string;
  size: [number, number, number];
  pivot: [number, number, number];
  offset: [number, number, number];
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  color: string;
  shadeColor: string;
  skinUvs?: Partial<Record<FaceSide, UvRect>>;
  isCape?: boolean;
  isOverlay?: boolean;
  alpha?: number;
}

function rotateLocal(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // X
  let y = p.y * Math.cos(rx) - p.z * Math.sin(rx);
  let z = p.y * Math.sin(rx) + p.z * Math.cos(rx);
  let x = p.x;
  // Y
  const x2 = x * Math.cos(ry) + z * Math.sin(ry);
  const z2 = -x * Math.sin(ry) + z * Math.cos(ry);
  x = x2;
  z = z2;
  // Z
  if (rz !== 0) {
    const x3 = x * Math.cos(rz) - y * Math.sin(rz);
    const y3 = x * Math.sin(rz) + y * Math.cos(rz);
    x = x3;
    y = y3;
  }
  return { x, y, z };
}

function rotateCamera(p: Vec3, rx: number, ry: number): Vec3 {
  const cx = Math.cos(ry);
  const sx = Math.sin(ry);
  const x1 = p.x * cx + p.z * sx;
  const z1 = -p.x * sx + p.z * cx;

  const cy = Math.cos(rx);
  const sy = Math.sin(rx);
  return {
    x: x1,
    y: p.y * cy - z1 * sy,
    z: p.y * sy + z1 * cy,
  };
}

function project(
  p: Vec3,
  width: number,
  height: number,
  camDist = 66
): { x: number; y: number; depth: number } {
  const fov = 425;
  const z = p.z + camDist;
  const scale = fov / Math.max(10, z);
  return {
    x: width / 2 + p.x * scale,
    y: height / 2 + p.y * scale,
    depth: z,
  };
}

/**
 * Draws an image UV rectangle onto an arbitrary screen-space quad using two affine-mapped
 * triangles with nearest-neighbor sampling (crisp Minecraft pixel art).
 */
function drawTexturedQuad(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number }
) {
  if (Math.abs(sw) < 1e-4 || Math.abs(sh) < 1e-4) return;
  const cx = (p0.x + p1.x + p2.x + p3.x) / 4;
  const cy = (p0.y + p1.y + p2.y + p3.y) / 4;
  const expand = (p: { x: number; y: number }) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * 0.35, y: p.y + (dy / len) * 0.35 };
  };
  const q0 = expand(p0);
  const q1 = expand(p1);
  const q2 = expand(p2);
  const q3 = expand(p3);

  const drawTri = (
    x0: number,
    y0: number,
    u0: number,
    v0: number,
    x1: number,
    y1: number,
    u1: number,
    v1: number,
    x2: number,
    y2: number,
    u2: number,
    v2: number
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.clip();

    const denom = u0 * (v1 - v2) - v0 * (u1 - u2) + (u1 * v2 - u2 * v1);
    if (Math.abs(denom) < 1e-6) {
      ctx.restore();
      return;
    }

    const m11 = (x0 * (v1 - v2) - v0 * (x1 - x2) + (x1 * v2 - x2 * v1)) / denom;
    const m12 = (y0 * (v1 - v2) - v0 * (y1 - y2) + (y1 * v2 - y2 * v1)) / denom;
    const m21 = (u0 * (x1 - x2) - x0 * (u1 - u2) + (u1 * x2 - u2 * x1)) / denom;
    const m22 = (u0 * (y1 - y2) - y0 * (u1 - u2) + (u1 * y2 - u2 * y1)) / denom;
    const dx = (u0 * (v1 * x2 - v2 * x1) - v0 * (u1 * x2 - u2 * x1) + x0 * (u1 * v2 - u2 * v1)) / denom;
    const dy = (u0 * (v1 * y2 - v2 * y1) - v0 * (u1 * y2 - u2 * y1) + y0 * (u1 * v2 - u2 * v1)) / denom;

    ctx.imageSmoothingEnabled = false;
    ctx.transform(m11, m12, m21, m22, dx, dy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  };

  drawTri(q0.x, q0.y, sx, sy, q1.x, q1.y, sx + sw, sy, q2.x, q2.y, sx + sw, sy + sh);
  drawTri(q0.x, q0.y, sx, sy, q2.x, q2.y, sx + sw, sy + sh, q3.x, q3.y, sx, sy + sh);
}

/**
 * Generates standard Minecraft box UV coordinates given the top-left origin (u, v)
 * and box dimensions (w, h, d). Matches Mojang's official 64x64 / 64x32 skin & EntityModel layout.
 */
function mcBoxUvs(
  u: number,
  v: number,
  w: number,
  h: number,
  d: number,
  mirror = false
): Record<FaceSide, UvRect> {
  if (!mirror) {
    return {
      top: { x: u + d, y: v, w, h: d },
      bottom: { x: u + d + w, y: v, w, h: d },
      left: { x: u, y: v + d, w: d, h },
      front: { x: u + d, y: v + d, w, h },
      right: { x: u + d + w, y: v + d, w: d, h },
      back: { x: u + d + w + d, y: v + d, w, h },
    };
  }
  return {
    top: { x: u + d + w, y: v, w: -w, h: d },
    bottom: { x: u + d + w + w, y: v, w: -w, h: d },
    right: { x: u + d, y: v + d, w: -d, h },
    front: { x: u + d + w, y: v + d, w: -w, h },
    left: { x: u + d + w + d, y: v + d, w: -d, h },
    back: { x: u + d + w + d + w, y: v + d, w: -w, h },
  };
}

/**
 * Evaluates a point through a bone and all of its ancestor bones up to the root.
 */
function transformPointThroughBoneChain(
  localPt: Vec3,
  bone: ParsedJavaBone,
  boneByVar: Map<string, ParsedJavaBone>
): Vec3 {
  let pt: Vec3 = { ...localPt };
  let cur: ParsedJavaBone | undefined = bone;
  const visited = new Set<string>();
  while (cur && !visited.has(cur.varName)) {
    visited.add(cur.varName);
    const [rx, ry, rz] = cur.rotation;
    pt = rotateLocal(pt, rx, ry, rz);
    pt = {
      x: pt.x + cur.pivot[0],
      y: pt.y + cur.pivot[1],
      z: pt.z + cur.pivot[2],
    };
    cur = cur.parentVar ? boneByVar.get(cur.parentVar) : undefined;
  }
  return pt;
}

export const CapePreview3D: React.FC<CapePreview3DProps> = ({
  capeDataUrl,
  capeName,
  skinUuid,
  skinUsername,
  skinUrl,
  cosmeticCategory,
  cosmeticColor,
  javaModels,
  modelTextureDataUrl,
  modelTransform,
  showRigGizmo = false,
  canvasHeight = 300,
  onCaptureSnapshot,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Parse the primary .java model file if provided
  const parsedJavaModel: ParsedJavaModel | null = useMemo(() => {
    if (!javaModels || javaModels.length === 0) return null;
    for (const jm of javaModels) {
      if (!jm?.content) continue;
      const parsed = parseJavaModelGeometry(jm.content);
      if (parsed.totalCubes > 0) return parsed;
    }
    return null;
  }, [javaModels]);

  const hasJava3dModel = Boolean(parsedJavaModel && parsedJavaModel.totalCubes > 0);

  const isBackItem =
    Boolean(capeDataUrl) ||
    cosmeticCategory === 'cape' ||
    cosmeticCategory === 'wings' ||
    cosmeticCategory === 'cloak';

  const [yaw, setYaw] = useState(isBackItem ? Math.PI * 0.85 : 0.35);
  const [pitch, setPitch] = useState(-0.14);
  const [zoomDist, setZoomDist] = useState(66);
  const [walking, setWalking] = useState(true);
  const [showPlayer, setShowPlayer] = useState(true);
  const [capeImg, setCapeImg] = useState<HTMLImageElement | null>(null);
  const [modelTexImg, setModelTexImg] = useState<HTMLImageElement | null>(null);
  const [skinImg, setSkinImg] = useState<HTMLImageElement | null>(null);
  const [skinSlim, setSkinSlim] = useState(false);
  const [loadedSkinName, setLoadedSkinName] = useState<string | null>(null);

  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    setYaw(isBackItem && !hasJava3dModel ? Math.PI * 0.85 : 0.42);
  }, [isBackItem, hasJava3dModel]);

  // Load cape texture
  useEffect(() => {
    if (!capeDataUrl) {
      setCapeImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setCapeImg(img);
    img.src = capeDataUrl;
  }, [capeDataUrl]);

  // Load .java model UV texture PNG
  useEffect(() => {
    if (!modelTextureDataUrl) {
      setModelTexImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setModelTexImg(img);
    img.src = modelTextureDataUrl;
  }, [modelTextureDataUrl]);

  // Fetch & load the player's official Minecraft skin via main process (zero CORS issues)
  useEffect(() => {
    const key = skinUuid || skinUsername;
    if (!key) {
      setSkinImg(null);
      setLoadedSkinName(null);
      return;
    }

    let cancelled = false;
    window.ember.accounts
      .getSkin(key, skinUrl ?? undefined)
      .then((res) => {
        if (cancelled) return;
        if (!res?.dataUrl) {
          setSkinImg(null);
          return;
        }
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          setSkinImg(img);
          setSkinSlim(res.slim);
          setLoadedSkinName(res.username || skinUsername || null);
        };
        img.src = res.dataUrl;
      })
      .catch(() => {
        if (!cancelled) setSkinImg(null);
      });

    return () => {
      cancelled = true;
    };
  }, [skinUuid, skinUsername, skinUrl]);

  // Precompute bounding box of parsed .java model so standalone "Model Only" view auto-centers cleanly
  const javaModelBounds = useMemo(() => {
    if (!parsedJavaModel || parsedJavaModel.totalCubes === 0) return null;
    const boneByVar = new Map<string, ParsedJavaBone>();
    for (const b of parsedJavaModel.bones) boneByVar.set(b.varName, b);

    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;

    for (const bone of parsedJavaModel.bones) {
      for (const cube of bone.cubes) {
        const [ox, oy, oz] = cube.origin;
        const [sw, sh, sd] = cube.size;
        const inf = cube.inflate;
        const xs = [ox - inf, ox + sw + inf];
        const ys = [oy - inf, oy + sh + inf];
        const zs = [oz - inf, oz + sd + inf];
        for (const x of xs) {
          for (const y of ys) {
            for (const z of zs) {
              const p = transformPointThroughBoneChain({ x, y, z }, bone, boneByVar);
              if (p.x < minX) minX = p.x;
              if (p.y < minY) minY = p.y;
              if (p.z < minZ) minZ = p.z;
              if (p.x > maxX) maxX = p.x;
              if (p.y > maxY) maxY = p.y;
              if (p.z > maxZ) maxZ = p.z;
            }
          }
        }
      }
    }
    if (!Number.isFinite(minX)) return null;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const maxSpan = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 8);
    return { cx, cy, cz, maxSpan, minY, maxY };
  }, [parsedJavaModel]);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const accent = cosmeticColor || '#dc2626';

      // Subtle floor spotlight
      const grad = ctx.createRadialGradient(w / 2, h * 0.78, 12, w / 2, h * 0.78, 130);
      grad.addColorStop(0, `${accent}36`);
      grad.addColorStop(1, 'rgba(9, 7, 8, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const t = walking ? (now - start) * 0.004 : 0;
      const limbSwing = walking ? Math.sin(t) * 0.45 : 0;
      const capeLift = walking ? 0.25 + Math.abs(Math.sin(t)) * 0.14 : 0.16;

      const isModern64 = skinImg ? skinImg.height >= skinImg.width : true;
      const armW = skinSlim ? 3 : 4;
      const armPivotX = 4 + armW / 2;

      const boxes: BoxSpec[] = [];

      if (showPlayer || !hasJava3dModel) {
        boxes.push(
          // Head (base)
          {
            id: 'head',
            size: [8, 8, 8],
            pivot: [0, -10, 0],
            offset: [0, -4, 0],
            color: '#d8b49c',
            shadeColor: '#3b241a',
            skinUvs: mcBoxUvs(0, 0, 8, 8, 8),
          },
          // Torso (base)
          {
            id: 'torso',
            size: [8, 12, 4],
            pivot: [0, -10, 0],
            offset: [0, 6, 0],
            color: '#2b1518',
            shadeColor: '#1d0e10',
            skinUvs: mcBoxUvs(16, 16, 8, 12, 4),
          },
          // Right Arm (-X side)
          {
            id: 'rarm',
            size: [armW, 12, 4],
            pivot: [-armPivotX, -8, 0],
            offset: [0, 4, 0],
            rotX: -limbSwing,
            color: '#3b181d',
            shadeColor: '#250f12',
            skinUvs: mcBoxUvs(40, 16, armW, 12, 4),
          },
          // Left Arm (+X side)
          {
            id: 'larm',
            size: [armW, 12, 4],
            pivot: [armPivotX, -8, 0],
            offset: [0, 4, 0],
            rotX: limbSwing,
            color: '#3b181d',
            shadeColor: '#250f12',
            skinUvs: isModern64 ? mcBoxUvs(32, 48, armW, 12, 4) : mcBoxUvs(40, 16, armW, 12, 4),
          },
          // Right Leg (-X side)
          {
            id: 'rleg',
            size: [4, 12, 4],
            pivot: [-2, 2, 0],
            offset: [0, 6, 0],
            rotX: limbSwing,
            color: '#1b1a20',
            shadeColor: '#121116',
            skinUvs: mcBoxUvs(0, 16, 4, 12, 4),
          },
          // Left Leg (+X side)
          {
            id: 'lleg',
            size: [4, 12, 4],
            pivot: [2, 2, 0],
            offset: [0, 6, 0],
            rotX: -limbSwing,
            color: '#1b1a20',
            shadeColor: '#121116',
            skinUvs: isModern64 ? mcBoxUvs(16, 48, 4, 12, 4) : mcBoxUvs(0, 16, 4, 12, 4),
          }
        );

        // 2nd-layer skin overlays (Hat/Hair + Jacket) when a real Minecraft skin is loaded
        if (skinImg) {
          boxes.push({
            id: 'head-hat',
            size: [8.7, 8.7, 8.7],
            pivot: [0, -10, 0],
            offset: [0, -4, 0],
            color: 'transparent',
            shadeColor: 'transparent',
            skinUvs: mcBoxUvs(32, 0, 8, 8, 8),
            isOverlay: true,
          });
          if (isModern64) {
            boxes.push({
              id: 'torso-jacket',
              size: [8.5, 12.5, 4.5],
              pivot: [0, -10, 0],
              offset: [0, 6, 0],
              color: 'transparent',
              shadeColor: 'transparent',
              skinUvs: mcBoxUvs(16, 32, 8, 12, 4),
              isOverlay: true,
            });
          }
        }
      }

      // Cape Mesh (when no custom .java 3D model is overriding it)
      if (!hasJava3dModel) {
        if (capeImg || cosmeticCategory === 'cape') {
          boxes.push({
            id: 'cape',
            size: [10, 16, 1],
            pivot: [0, -10, 2.25],
            offset: [0, 8, 0.5],
            rotX: capeLift,
            color: accent,
            shadeColor: '#3a0a0f',
            isCape: true,
          });
        }

        // Generic 3D Preview Meshes when no .java model is attached
        if (cosmeticCategory === 'wings') {
          const flap = walking ? Math.sin(t * 1.4) * 0.22 : 0.08;
          boxes.push(
            {
              id: 'wing-l',
              size: [11, 14, 1],
              pivot: [1.5, -7, 2.5],
              offset: [5.5, 1, 0],
              rotY: -0.45 - flap,
              rotZ: -0.18,
              color: accent,
              shadeColor: '#1f0b0e',
              alpha: 0.92,
            },
            {
              id: 'wing-r',
              size: [11, 14, 1],
              pivot: [-1.5, -7, 2.5],
              offset: [-5.5, 1, 0],
              rotY: 0.45 + flap,
              rotZ: 0.18,
              color: accent,
              shadeColor: '#1f0b0e',
              alpha: 0.92,
            }
          );
        } else if (cosmeticCategory === 'hat') {
          boxes.push(
            {
              id: 'crown-base',
              size: [9.4, 2.2, 9.4],
              pivot: [0, -18.5, 0],
              offset: [0, 0, 0],
              color: accent,
              shadeColor: '#451015',
            },
            {
              id: 'crown-top',
              size: [6.4, 2.2, 6.4],
              pivot: [0, -20.5, 0],
              offset: [0, 0, 0],
              color: accent,
              shadeColor: '#2a090c',
            }
          );
        } else if (cosmeticCategory === 'cloak') {
          boxes.push(
            {
              id: 'cloak-shoulders',
              size: [12.5, 3, 6],
              pivot: [0, -9.5, 0.4],
              offset: [0, 0, 0],
              color: accent,
              shadeColor: '#2a090c',
            },
            {
              id: 'cloak-back',
              size: [11, 17, 1.2],
              pivot: [0, -9, 2.4],
              offset: [0, 8.5, 0.5],
              rotX: capeLift * 0.85,
              color: accent,
              shadeColor: '#20070a',
            }
          );
        }
      }

      interface FaceToDraw {
        pts: Array<{ x: number; y: number; depth: number }>;
        avgDepth: number;
        fill: string;
        stroke: string;
        alpha: number;
        capeFace?: 'front' | 'back';
        skinUv?: UvRect;
        modelUv?: UvRect;
        isOverlay?: boolean;
      }

      const faces: FaceToDraw[] = [];

      const faceDefs: Array<{ indices: [number, number, number, number]; side: FaceSide }> = [
        { indices: [0, 1, 2, 3], side: 'front' }, // -Z
        { indices: [5, 4, 7, 6], side: 'back' }, // +Z
        { indices: [4, 0, 3, 7], side: 'left' }, // -X
        { indices: [1, 5, 6, 2], side: 'right' }, // +X
        { indices: [4, 5, 1, 0], side: 'top' }, // -Y
        { indices: [3, 2, 6, 7], side: 'bottom' }, // +Y
      ];

      // 1) Push player + cape/fallback faces
      for (const box of boxes) {
        const [bw, bh, bd] = box.size;
        const hw = bw / 2;
        const hh = bh / 2;
        const hd = bd / 2;
        const localVerts: Vec3[] = [
          { x: -hw, y: -hh, z: -hd },
          { x: hw, y: -hh, z: -hd },
          { x: hw, y: hh, z: -hd },
          { x: -hw, y: hh, z: -hd },
          { x: -hw, y: -hh, z: hd },
          { x: hw, y: -hh, z: hd },
          { x: hw, y: hh, z: hd },
          { x: -hw, y: hh, z: hd },
        ];

        const rxL = box.rotX ?? 0;
        const ryL = box.rotY ?? 0;
        const rzL = box.rotZ ?? 0;

        const worldVerts = localVerts.map((v) => {
          const offsetPt: Vec3 = {
            x: v.x + box.offset[0],
            y: v.y + box.offset[1],
            z: v.z + box.offset[2],
          };
          const rotated = rotateLocal(offsetPt, rxL, ryL, rzL);
          const world: Vec3 = {
            x: rotated.x + box.pivot[0],
            y: rotated.y + box.pivot[1],
            z: rotated.z + box.pivot[2],
          };
          return rotateCamera(world, pitch, yaw);
        });

        const projected = worldVerts.map((v) => project(v, w, h, zoomDist));

        for (const fd of faceDefs) {
          const [i0, i1, i2, i3] = fd.indices;
          const p0 = projected[i0];
          const p1 = projected[i1];
          const p2 = projected[i2];
          const p3 = projected[i3];

          const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
          if (cross <= 0) continue;

          const avgDepth =
            (p0.depth + p1.depth + p2.depth + p3.depth) / 4 - (box.isOverlay ? 0.35 : 0);
          const fill =
            fd.side === 'top' && box.id === 'head'
              ? '#2c1812'
              : fd.side === 'back' || fd.side === 'left' || fd.side === 'right'
                ? box.shadeColor
                : box.color;

          faces.push({
            pts: [p0, p1, p2, p3],
            avgDepth,
            fill,
            stroke: box.isOverlay ? 'transparent' : 'rgba(0,0,0,0.22)',
            alpha: box.alpha ?? 1,
            skinUv: box.skinUvs?.[fd.side],
            isOverlay: box.isOverlay,
            capeFace: box.isCape
              ? fd.side === 'back'
                ? 'front'
                : fd.side === 'front'
                  ? 'back'
                  : undefined
              : undefined,
          });
        }
      }

      // 2) Push REAL .java 3D model cuboids (evaluated through full bone hierarchy + live rig!)
      let rigGizmoWorld: Vec3 | null = null;
      if (parsedJavaModel && parsedJavaModel.totalCubes > 0) {
        const boneByVar = new Map<string, ParsedJavaBone>();
        for (const b of parsedJavaModel.bones) boneByVar.set(b.varName, b);

        const rigAnchor = modelTransform?.anchor ?? 'body';
        const rigOffsetX = modelTransform?.offsetX ?? 0;
        const rigOffsetY = modelTransform?.offsetY ?? 0;
        const rigOffsetZ = modelTransform?.offsetZ ?? 0;
        const deg2rad = Math.PI / 180;
        const rigRx = (modelTransform?.rotX ?? 0) * deg2rad;
        const rigRy = (modelTransform?.rotY ?? 0) * deg2rad;
        const rigRz = (modelTransform?.rotZ ?? 0) * deg2rad;
        const rigScale = Math.max(0.15, Math.min(3.5, modelTransform?.scale ?? 1));

        // Player limb pivot & walk swing inheritance for the selected rig anchor
        let anchorPivot: [number, number, number] = [0, -10, 0];
        let limbRotX = 0;
        if (rigAnchor === 'back') {
          anchorPivot = [0, -10, 2.25];
        } else if (rigAnchor === 'right_arm') {
          anchorPivot = [-armPivotX, -8, 0];
          limbRotX = -limbSwing;
        } else if (rigAnchor === 'left_arm') {
          anchorPivot = [armPivotX, -8, 0];
          limbRotX = limbSwing;
        } else if (rigAnchor === 'right_leg') {
          anchorPivot = [-2, 2, 0];
          limbRotX = limbSwing;
        } else if (rigAnchor === 'left_leg') {
          anchorPivot = [2, 2, 0];
          limbRotX = -limbSwing;
        } else if (rigAnchor === 'feet') {
          anchorPivot = [0, 14, 0];
        }

        const modelCx = javaModelBounds?.cx ?? 0;
        const modelCyPlayer = (javaModelBounds?.cy ?? 10) - 10;
        const modelCz = javaModelBounds?.cz ?? 0;

        // In standalone "Model Only" mode, auto-center and fit the model cleanly in the viewport.
        const fitScale =
          !showPlayer && javaModelBounds
            ? Math.min(2.2, Math.max(0.45, 24 / javaModelBounds.maxSpan))
            : 1;
        const idleBob = walking && !showPlayer ? Math.sin(t) * 0.6 : 0;

        const transformRiggedPoint = (p: Vec3): Vec3 => {
          if (!showPlayer) {
            const centered: Vec3 = {
              x: (p.x - modelCx) * fitScale,
              y: (p.y - 10 - modelCyPlayer) * fitScale,
              z: (p.z - modelCz) * fitScale,
            };
            const rot = rotateLocal(centered, rigRx, rigRy, rigRz);
            return { x: rot.x, y: rot.y + idleBob, z: rot.z };
          }

          const centered: Vec3 = {
            x: (p.x - modelCx) * rigScale,
            y: (p.y - 10 - modelCyPlayer) * rigScale,
            z: (p.z - modelCz) * rigScale,
          };
          const rot = rotateLocal(centered, rigRx, rigRy, rigRz);
          let placed: Vec3 = {
            x: rot.x + modelCx + rigOffsetX,
            y: rot.y + modelCyPlayer - rigOffsetY,
            z: rot.z + modelCz + rigOffsetZ,
          };

          if (limbRotX !== 0) {
            const rel: Vec3 = {
              x: placed.x - anchorPivot[0],
              y: placed.y - anchorPivot[1],
              z: placed.z - anchorPivot[2],
            };
            const swung = rotateLocal(rel, limbRotX, 0, 0);
            placed = {
              x: swung.x + anchorPivot[0],
              y: swung.y + anchorPivot[1],
              z: swung.z + anchorPivot[2],
            };
          }
          return placed;
        };

        if (showRigGizmo && showPlayer) {
          let gizmoPt: Vec3 = {
            x: modelCx + rigOffsetX,
            y: modelCyPlayer - rigOffsetY,
            z: modelCz + rigOffsetZ,
          };
          if (limbRotX !== 0) {
            const rel: Vec3 = {
              x: gizmoPt.x - anchorPivot[0],
              y: gizmoPt.y - anchorPivot[1],
              z: gizmoPt.z - anchorPivot[2],
            };
            const swung = rotateLocal(rel, limbRotX, 0, 0);
            gizmoPt = {
              x: swung.x + anchorPivot[0],
              y: swung.y + anchorPivot[1],
              z: swung.z + anchorPivot[2],
            };
          }
          rigGizmoWorld = rotateCamera(gizmoPt, pitch, yaw);
        }

        for (const bone of parsedJavaModel.bones) {
          for (const cube of bone.cubes) {
            const [ox, oy, oz] = cube.origin;
            const [sw, sh, sd] = cube.size;
            const inf = cube.inflate;
            const x0 = ox - inf;
            const x1 = ox + sw + inf;
            const y0 = oy - inf;
            const y1 = oy + sh + inf;
            const z0 = oz - inf;
            const z1 = oz + sd + inf;

            const localVerts: Vec3[] = [
              { x: x0, y: y0, z: z0 }, // 0: front-top-left
              { x: x1, y: y0, z: z0 }, // 1: front-top-right
              { x: x1, y: y1, z: z0 }, // 2: front-bottom-right
              { x: x0, y: y1, z: z0 }, // 3: front-bottom-left
              { x: x0, y: y0, z: z1 }, // 4: back-top-left
              { x: x1, y: y0, z: z1 }, // 5: back-top-right
              { x: x1, y: y1, z: z1 }, // 6: back-bottom-right
              { x: x0, y: y1, z: z1 }, // 7: back-bottom-left
            ];

            const worldVerts = localVerts.map((lv) => {
              const p = transformPointThroughBoneChain(lv, bone, boneByVar);
              return rotateCamera(transformRiggedPoint(p), pitch, yaw);
            });

            const projected = worldVerts.map((v) => project(v, w, h, zoomDist));
            const uvs = mcBoxUvs(cube.uv[0], cube.uv[1], sw, sh, sd, cube.mirror);

            for (const fd of faceDefs) {
              const [i0, i1, i2, i3] = fd.indices;
              const p0 = projected[i0];
              const p1 = projected[i1];
              const p2 = projected[i2];
              const p3 = projected[i3];

              const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
              // Render flat 0-thickness planes (like thin wings/feathers) from both sides
              const isFlat = sw === 0 || sh === 0 || sd === 0;
              if (!isFlat && cross <= 0) continue;

              const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4 - 0.1;
              const fill =
                fd.side === 'top'
                  ? accent
                  : fd.side === 'bottom'
                    ? '#230a0e'
                    : fd.side === 'back' || fd.side === 'left' || fd.side === 'right'
                      ? '#52151d'
                      : accent;

              faces.push({
                pts: [p0, p1, p2, p3],
                avgDepth,
                fill,
                stroke: modelTexImg ? 'transparent' : 'rgba(0,0,0,0.3)',
                alpha: 1,
                modelUv: uvs[fd.side],
              });
            }
          }
        }
      }

      faces.sort((a, b) => b.avgDepth - a.avgDepth);

      const skinScaleX = skinImg ? skinImg.width / 64 : 1;
      const skinScaleY = skinImg
        ? skinImg.height >= skinImg.width
          ? skinImg.height / 64
          : skinImg.height / 32
        : 1;

      const modelTexW = parsedJavaModel?.textureWidth || modelTexImg?.width || 64;
      const modelTexH = parsedJavaModel?.textureHeight || modelTexImg?.height || 64;
      const modelScaleX = modelTexImg ? modelTexImg.width / modelTexW : 1;
      const modelScaleY = modelTexImg ? modelTexImg.height / modelTexH : 1;

      for (const f of faces) {
        ctx.save();
        ctx.globalAlpha = f.alpha;

        if (f.modelUv && modelTexImg) {
          drawTexturedQuad(
            ctx,
            modelTexImg,
            f.modelUv.x * modelScaleX,
            f.modelUv.y * modelScaleY,
            f.modelUv.w * modelScaleX,
            f.modelUv.h * modelScaleY,
            f.pts[0],
            f.pts[1],
            f.pts[2],
            f.pts[3]
          );
        } else if (f.capeFace && capeImg) {
          const scaleX = capeImg.width / 64;
          const scaleY = capeImg.height / 32;
          const sx = (f.capeFace === 'front' ? 1 : 12) * scaleX;
          const sy = 1 * scaleY;
          const sw = 10 * scaleX;
          const sh = 16 * scaleY;
          drawTexturedQuad(ctx, capeImg, sx, sy, sw, sh, f.pts[0], f.pts[1], f.pts[2], f.pts[3]);
        } else if (f.skinUv && skinImg) {
          drawTexturedQuad(
            ctx,
            skinImg,
            f.skinUv.x * skinScaleX,
            f.skinUv.y * skinScaleY,
            f.skinUv.w * skinScaleX,
            f.skinUv.h * skinScaleY,
            f.pts[0],
            f.pts[1],
            f.pts[2],
            f.pts[3]
          );
        } else if (!f.isOverlay) {
          ctx.fillStyle = f.fill;
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(f.pts[0].x, f.pts[0].y);
          ctx.lineTo(f.pts[1].x, f.pts[1].y);
          ctx.lineTo(f.pts[2].x, f.pts[2].y);
          ctx.lineTo(f.pts[3].x, f.pts[3].y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Orbiting Ember Aura Particles when previewing an Aura cosmetic (without a custom .java override)
      if (!hasJava3dModel && cosmeticCategory === 'aura') {
        const pt = (now - start) * 0.0025;
        for (let i = 0; i < 14; i++) {
          const angle = pt + (i * Math.PI * 2) / 14;
          const radius = 11 + Math.sin(pt * 2 + i) * 2.5;
          const py = -12 + ((i * 2.4 + pt * 5) % 26);
          const world = rotateCamera(
            { x: Math.cos(angle) * radius, y: py, z: Math.sin(angle) * radius },
            pitch,
            yaw
          );
          const proj = project(world, w, h, zoomDist);
          const size = Math.max(2, 160 / proj.depth);
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(proj.x - size / 2, proj.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
      }

      // Subtle Rig Pivot Gizmo in Owner Studio so you can see where the model is anchored
      if (rigGizmoWorld) {
        const gp = project(rigGizmoWorld, w, h, zoomDist);
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.fillStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(gp.x - 8, gp.y);
        ctx.lineTo(gp.x + 8, gp.y);
        ctx.moveTo(gp.x, gp.y - 8);
        ctx.lineTo(gp.x, gp.y + 8);
        ctx.stroke();
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    yaw,
    pitch,
    zoomDist,
    walking,
    showPlayer,
    capeImg,
    modelTexImg,
    skinImg,
    skinSlim,
    cosmeticCategory,
    cosmeticColor,
    capeDataUrl,
    parsedJavaModel,
    hasJava3dModel,
    javaModelBounds,
    modelTransform,
    showRigGizmo,
  ]);

  return (
    <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
            {hasJava3dModel ? '3D Java Model Preview' : '3D Model Preview'}{' '}
            {showPlayer && loadedSkinName ? `• ${loadedSkinName}` : ''}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            {capeName ? `Previewing: ${capeName}` : 'Drag to rotate 360° • Scroll to zoom'}
          </div>
        </div>
        <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
          {hasJava3dModel && (
            <button
              type="button"
              className={`btn btn-sm ${!showPlayer ? 'btn-primary' : ''}`}
              onClick={() => setShowPlayer((v) => !v)}
              title={showPlayer ? 'Switch to standalone .java 3D model view' : 'Show on Minecraft player skin'}
            >
              {showPlayer ? <Box size={13} /> : <User size={13} />}
              {showPlayer ? 'Model Only' : 'On Player'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setYaw(Math.PI * 0.85);
              setPitch(-0.14);
            }}
          >
            Back
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setYaw(Math.PI * 0.5);
              setPitch(-0.08);
            }}
          >
            Side
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setYaw(0.28);
              setPitch(-0.12);
            }}
          >
            Front
          </button>
          <button
            type="button"
            className={`btn btn-sm ${walking ? 'btn-primary' : ''}`}
            onClick={() => setWalking((v) => !v)}
            title="Toggle animation"
          >
            <Footprints size={13} />
          </button>
          {onCaptureSnapshot && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const canvas = canvasRef.current;
                if (!canvas) return;
                try {
                  onCaptureSnapshot(canvas.toDataURL('image/png'));
                } catch {
                  // ignore tainted canvas edge cases
                }
              }}
              title="Use current 3D view as the Store Catalog Photo"
            >
              <Camera size={13} /> Snap
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setYaw(isBackItem && !hasJava3dModel ? Math.PI * 0.85 : 0.42);
              setPitch(-0.14);
              setZoomDist(66);
            }}
            title="Reset camera"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={Math.round(canvasHeight * 1.12)}
        height={canvasHeight}
        style={{
          width: '100%',
          height: canvasHeight,
          background: 'radial-gradient(circle at 50% 35%, #1d1013 0%, #090607 100%)',
          borderRadius: 8,
          border: '1px solid var(--border-color)',
          cursor: 'grab',
          display: 'block',
        }}
        onWheel={(e) => {
          e.preventDefault();
          setZoomDist((prev) => Math.max(34, Math.min(120, prev + (e.deltaY > 0 ? 5 : -5))));
        }}
        onMouseDown={(e) => {
          draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onMouseMove={(e) => {
          if (!draggingRef.current.active) return;
          const dx = e.clientX - draggingRef.current.lastX;
          const dy = e.clientY - draggingRef.current.lastY;
          draggingRef.current.lastX = e.clientX;
          draggingRef.current.lastY = e.clientY;
          setYaw((prev) => prev - dx * 0.012);
          setPitch((prev) => Math.max(-1.1, Math.min(0.9, prev + dy * 0.01)));
        }}
        onMouseUp={() => {
          draggingRef.current.active = false;
        }}
        onMouseLeave={() => {
          draggingRef.current.active = false;
        }}
      />

      {hasJava3dModel && parsedJavaModel && (
        <div className="row-between" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
          <span>
            <code>{parsedJavaModel.className}.java</code> • {parsedJavaModel.bones.length} bones •{' '}
            {parsedJavaModel.totalCubes} cuboids
          </span>
          <span>
            UV {parsedJavaModel.textureWidth}×{parsedJavaModel.textureHeight}
            {modelTexImg ? ' • Textured' : ' • No PNG'}
          </span>
        </div>
      )}
    </div>
  );
};
