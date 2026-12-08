import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Camera, Footprints, RotateCcw, User } from 'lucide-react';
import type {
  CosmeticAnimationKeyframe,
  CosmeticCategory,
  CosmeticJavaModelFile,
  CosmeticModelAnimation,
  CosmeticModelTexture,
  CosmeticModelTransform,
} from '../../shared/types';
import {
  parseJavaModelGeometry,
  type ParsedJavaBone,
  type ParsedJavaModel,
} from '../utils/javaModelParser';

export interface EquippedCosmeticLayer {
  id: string;
  name: string;
  category: CosmeticCategory;
  previewColor?: string | null;
  textureDataUrl?: string | null;
  modelTextures?: CosmeticModelTexture[] | null;
  modelAnimations?: CosmeticModelAnimation[] | null;
  javaModels?: CosmeticJavaModelFile[] | null;
  modelTransform?: CosmeticModelTransform | null;
}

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
  modelTextures?: CosmeticModelTexture[] | null;
  modelAnimations?: CosmeticModelAnimation[] | null;
  modelTransform?: CosmeticModelTransform | null;
  equippedCosmetics?: EquippedCosmeticLayer[];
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
  p3: { x: number; y: number },
  uvRotDeg = 0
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

  const corners: Array<[number, number]> = [
    [sx, sy],
    [sx + sw, sy],
    [sx + sw, sy + sh],
    [sx, sy + sh],
  ];
  const steps = (((Math.round(uvRotDeg / 90) % 4) + 4) % 4);
  const c0 = corners[(0 + steps) % 4];
  const c1 = corners[(1 + steps) % 4];
  const c2 = corners[(2 + steps) % 4];
  const c3 = corners[(3 + steps) % 4];

  drawTri(q0.x, q0.y, c0[0], c0[1], q1.x, q1.y, c1[0], c1[1], q2.x, q2.y, c2[0], c2[1]);
  drawTri(q0.x, q0.y, c0[0], c0[1], q2.x, q2.y, c2[0], c2[1], q3.x, q3.y, c3[0], c3[1]);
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

interface BoneAnimDelta {
  rotRad: [number, number, number];
  posMc: [number, number, number];
  scale: [number, number, number];
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleAnimChannel(
  keyframes: CosmeticAnimationKeyframe[] | undefined,
  timeSec: number,
  defaultVal: [number, number, number]
): [number, number, number] {
  if (!keyframes || keyframes.length === 0) return defaultVal;
  if (keyframes.length === 1 || timeSec <= keyframes[0].time) return keyframes[0].value;
  const last = keyframes[keyframes.length - 1];
  if (timeSec >= last.time) return last.value;

  let idx = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (timeSec >= keyframes[i].time && timeSec <= keyframes[i + 1].time) {
      idx = i;
      break;
    }
  }
  const k1 = keyframes[idx];
  const k2 = keyframes[idx + 1];
  const dt = Math.max(1e-6, k2.time - k1.time);
  const rawT = Math.max(0, Math.min(1, (timeSec - k1.time) / dt));

  if (k1.interpolation === 'step') {
    return k1.value;
  }

  if (k1.interpolation === 'catmullrom' && keyframes.length >= 3) {
    const k0 = keyframes[Math.max(0, idx - 1)];
    const k3 = keyframes[Math.min(keyframes.length - 1, idx + 2)];
    return [
      catmullRom1D(k0.value[0], k1.value[0], k2.value[0], k3.value[0], rawT),
      catmullRom1D(k0.value[1], k1.value[1], k2.value[1], k3.value[1], rawT),
      catmullRom1D(k0.value[2], k1.value[2], k2.value[2], k3.value[2], rawT),
    ];
  }

  const t = k1.interpolation === 'bezier' ? rawT * rawT * (3 - 2 * rawT) : rawT;
  return [
    k1.value[0] + (k2.value[0] - k1.value[0]) * t,
    k1.value[1] + (k2.value[1] - k1.value[1]) * t,
    k1.value[2] + (k2.value[2] - k1.value[2]) * t,
  ];
}

function evaluateAnimationBoneDeltas(
  anim: CosmeticModelAnimation | null | undefined,
  elapsedSec: number
): Map<string, BoneAnimDelta> | null {
  if (!anim || !Array.isArray(anim.bones) || anim.bones.length === 0) return null;
  const len = Math.max(0.05, anim.length || 1);
  const t =
    anim.loop === 'loop'
      ? ((elapsedSec % len) + len) % len
      : Math.min(len, Math.max(0, elapsedSec));
  const d2r = Math.PI / 180;
  const map = new Map<string, BoneAnimDelta>();
  for (const b of anim.bones) {
    const rotDeg = sampleAnimChannel(b.rotation, t, [0, 0, 0]);
    const posBb = sampleAnimChannel(b.position, t, [0, 0, 0]);
    const scale = sampleAnimChannel(b.scale, t, [1, 1, 1]);
    // Convert Blockbench (+Y up) animation deltas into Minecraft ModelPart (+Y down) space
    const delta: BoneAnimDelta = {
      rotRad: [-rotDeg[0] * d2r, rotDeg[1] * d2r, -rotDeg[2] * d2r],
      posMc: [posBb[0], -posBb[1], posBb[2]],
      scale,
    };
    const key = b.boneName.trim().toLowerCase();
    map.set(key, delta);
    map.set(key.replace(/[^a-z0-9_]/g, '_'), delta);
  }
  return map;
}

/**
 * Evaluates a point through a bone and all of its ancestor bones up to the root,
 * optionally applying active Blockbench keyframe animation deltas per bone.
 */
function transformPointThroughBoneChain(
  localPt: Vec3,
  bone: ParsedJavaBone,
  boneByVar: Map<string, ParsedJavaBone>,
  boneAnimMap?: Map<string, BoneAnimDelta> | null
): Vec3 {
  let pt: Vec3 = { ...localPt };
  let cur: ParsedJavaBone | undefined = bone;
  const visited = new Set<string>();
  while (cur && !visited.has(cur.varName)) {
    visited.add(cur.varName);
    const animDelta =
      boneAnimMap?.get(cur.id.trim().toLowerCase()) ??
      boneAnimMap?.get(cur.varName.trim().toLowerCase());
    if (animDelta) {
      pt = {
        x: pt.x * animDelta.scale[0],
        y: pt.y * animDelta.scale[1],
        z: pt.z * animDelta.scale[2],
      };
    }
    const rx = cur.rotation[0] + (animDelta?.rotRad[0] ?? 0);
    const ry = cur.rotation[1] + (animDelta?.rotRad[1] ?? 0);
    const rz = cur.rotation[2] + (animDelta?.rotRad[2] ?? 0);
    pt = rotateLocal(pt, rx, ry, rz);
    pt = {
      x: pt.x + cur.pivot[0] + (animDelta?.posMc[0] ?? 0),
      y: pt.y + cur.pivot[1] + (animDelta?.posMc[1] ?? 0),
      z: pt.z + cur.pivot[2] + (animDelta?.posMc[2] ?? 0),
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
  modelTextures,
  modelAnimations,
  modelTransform,
  equippedCosmetics,
  showRigGizmo = false,
  canvasHeight = 300,
  onCaptureSnapshot,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isMultiMode = Array.isArray(equippedCosmetics);

  // Build unified parsed list of cosmetic layers (supports 1 item in Builder/Store or N items simultaneously in Locker)
  const parsedLayers = useMemo(() => {
    const computeBounds = (parsed: ParsedJavaModel) => {
      const boneByVar = new Map<string, ParsedJavaBone>();
      for (const b of parsed.bones) boneByVar.set(b.varName, b);

      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity;
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;

      for (const bone of parsed.bones) {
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
    };

    const parseFirstJava = (models?: CosmeticJavaModelFile[] | null): ParsedJavaModel | null => {
      if (!models || models.length === 0) return null;
      for (const jm of models) {
        if (!jm?.content) continue;
        const parsed = parseJavaModelGeometry(jm.content);
        if (parsed.totalCubes > 0) return parsed;
      }
      return null;
    };

    if (isMultiMode) {
      return (equippedCosmetics ?? []).map((item) => {
        const parsed = parseFirstJava(item.javaModels);
        const textures: CosmeticModelTexture[] =
          item.modelTextures && item.modelTextures.length > 0
            ? item.modelTextures
            : item.textureDataUrl
              ? [{ index: 0, name: 'texture.png', dataUrl: item.textureDataUrl }]
              : [];
        return {
          id: item.id,
          name: item.name,
          category: item.category,
          color: item.previewColor || '#dc2626',
          textureDataUrl: item.textureDataUrl ?? textures[0]?.dataUrl ?? null,
          textures,
          animations: item.modelAnimations ?? [],
          capeDataUrl: item.category === 'cape' && !parsed ? item.textureDataUrl ?? null : null,
          parsedJava: parsed,
          bounds: parsed ? computeBounds(parsed) : null,
          transform: item.modelTransform ?? null,
        };
      });
    }

    const parsed = parseFirstJava(javaModels);
    if (!parsed && !capeDataUrl && !cosmeticCategory) return [];
    const singleTextures: CosmeticModelTexture[] =
      modelTextures && modelTextures.length > 0
        ? modelTextures
        : modelTextureDataUrl
          ? [{ index: 0, name: 'texture.png', dataUrl: modelTextureDataUrl }]
          : [];
    return [
      {
        id: 'single-preview',
        name: capeName || 'Preview',
        category: cosmeticCategory ?? (capeDataUrl ? 'cape' : ('custom' as CosmeticCategory)),
        color: cosmeticColor || '#dc2626',
        textureDataUrl: modelTextureDataUrl ?? singleTextures[0]?.dataUrl ?? null,
        textures: singleTextures,
        animations: modelAnimations ?? [],
        capeDataUrl: capeDataUrl ?? null,
        parsedJava: parsed,
        bounds: parsed ? computeBounds(parsed) : null,
        transform: modelTransform ?? null,
      },
    ];
  }, [
    isMultiMode,
    equippedCosmetics,
    javaModels,
    capeDataUrl,
    cosmeticCategory,
    cosmeticColor,
    modelTextureDataUrl,
    modelTextures,
    modelAnimations,
    modelTransform,
    capeName,
  ]);

  const parsedJavaModel = parsedLayers.find((l) => l.parsedJava)?.parsedJava ?? null;
  const hasJava3dModel = parsedLayers.some((l) => Boolean(l.parsedJava && l.parsedJava.totalCubes > 0));
  const singleAnims = !isMultiMode ? parsedLayers[0]?.animations ?? [] : [];
  const [selectedAnimIdx, setSelectedAnimIdx] = useState(0);

  useEffect(() => {
    setSelectedAnimIdx(0);
  }, [singleAnims.length, capeName]);

  const isBackItem =
    !isMultiMode &&
    (Boolean(capeDataUrl) ||
      cosmeticCategory === 'cape' ||
      cosmeticCategory === 'wings' ||
      cosmeticCategory === 'cloak');

  const [yaw, setYaw] = useState(isBackItem ? Math.PI * 0.85 : 0.35);
  const [pitch, setPitch] = useState(-0.14);
  const [zoomDist, setZoomDist] = useState(66);
  const [walking, setWalking] = useState(true);
  const [showPlayer, setShowPlayer] = useState(true);
  const [layerImages, setLayerImages] = useState<Record<string, HTMLImageElement>>({});
  const [layerTexSlots, setLayerTexSlots] = useState<
    Record<string, Array<{ img: HTMLImageElement; uvWidth?: number; uvHeight?: number }>>
  >({});
  const [skinImg, setSkinImg] = useState<HTMLImageElement | null>(null);
  const [skinSlim, setSkinSlim] = useState(false);
  const [loadedSkinName, setLoadedSkinName] = useState<string | null>(null);

  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (!isMultiMode) {
      setYaw(isBackItem && !hasJava3dModel ? Math.PI * 0.85 : 0.42);
    }
  }, [isMultiMode, isBackItem, hasJava3dModel]);

  // Load ALL textures (cape PNGs & multi-texture Blockbench PNGs) for all active cosmetic layers
  const textureKeySignature = useMemo(
    () =>
      parsedLayers
        .map(
          (l) =>
            `${l.id}:${l.capeDataUrl || ''}:${l.textures
              .map(
                (t) =>
                  `${t.index}:${t.uvWidth || 0}x${t.uvHeight || 0}:${t.dataUrl.length}:${t.dataUrl.slice(-24)}`
              )
              .join(',')}`
        )
        .join('|'),
    [parsedLayers]
  );

  useEffect(() => {
    let cancelled = false;
    const targets: Array<{
      layerId: string;
      texIdx: number;
      url: string;
      uvWidth?: number;
      uvHeight?: number;
    }> = [];

    for (const l of parsedLayers) {
      if (l.capeDataUrl) {
        targets.push({ layerId: l.id, texIdx: 0, url: l.capeDataUrl });
      } else if (l.textures.length > 0) {
        for (let i = 0; i < l.textures.length; i++) {
          const t = l.textures[i];
          if (t?.dataUrl) {
            targets.push({
              layerId: l.id,
              texIdx: i,
              url: t.dataUrl,
              uvWidth: t.uvWidth,
              uvHeight: t.uvHeight,
            });
          }
        }
      } else if (l.textureDataUrl) {
        targets.push({ layerId: l.id, texIdx: 0, url: l.textureDataUrl });
      }
    }

    if (targets.length === 0) {
      setLayerImages({});
      setLayerTexSlots({});
      return;
    }

    const loadedPrimary: Record<string, HTMLImageElement> = {};
    const loadedSlots: Record<
      string,
      Array<{ img: HTMLImageElement; uvWidth?: number; uvHeight?: number }>
    > = {};

    const publish = () => {
      if (cancelled) return;
      setLayerImages({ ...loadedPrimary });
      const copy: Record<
        string,
        Array<{ img: HTMLImageElement; uvWidth?: number; uvHeight?: number }>
      > = {};
      for (const [k, arr] of Object.entries(loadedSlots)) {
        copy[k] = [...arr];
      }
      setLayerTexSlots(copy);
    };

    for (const t of targets) {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        if (t.texIdx === 0) loadedPrimary[t.layerId] = img;
        if (!loadedSlots[t.layerId]) loadedSlots[t.layerId] = [];
        loadedSlots[t.layerId][t.texIdx] = {
          img,
          uvWidth: t.uvWidth,
          uvHeight: t.uvHeight,
        };
        publish();
      };
      img.onerror = () => {
        if (cancelled) return;
        publish();
      };
      img.src = t.url;
    }

    return () => {
      cancelled = true;
    };
  }, [textureKeySignature]);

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

      const accent = cosmeticColor || parsedLayers[0]?.color || '#dc2626';

      // Subtle floor spotlight
      const grad = ctx.createRadialGradient(w / 2, h * 0.78, 12, w / 2, h * 0.78, 130);
      grad.addColorStop(0, `${accent}36`);
      grad.addColorStop(1, 'rgba(9, 7, 8, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const elapsedSec = walking ? (now - start) * 0.001 : 0;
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

      // Non-.java cosmetic layers (Capes + fallback Wings/Hat/Cloak meshes — ALL rendered simultaneously!)
      const activeCapeLayer = parsedLayers.find(
        (l) => !l.parsedJava && (Boolean(l.capeDataUrl) || l.category === 'cape')
      );
      const activeCapeImg = activeCapeLayer ? layerImages[activeCapeLayer.id] ?? null : null;

      if (showPlayer || !hasJava3dModel) {
        if (activeCapeLayer) {
          boxes.push({
            id: `cape-${activeCapeLayer.id}`,
            size: [10, 16, 1],
            pivot: [0, -10, 2.25],
            offset: [0, 8, 0.5],
            rotX: capeLift,
            color: activeCapeLayer.color,
            shadeColor: '#3a0a0f',
            isCape: true,
          });
        }

        for (const layer of parsedLayers) {
          if (layer.parsedJava) continue;
          const layerAccent = layer.color;
          if (layer.category === 'wings') {
            const flap = walking ? Math.sin(t * 1.4) * 0.22 : 0.08;
            boxes.push(
              {
                id: `wing-l-${layer.id}`,
                size: [11, 14, 1],
                pivot: [1.5, -7, 2.5],
                offset: [5.5, 1, 0],
                rotY: -0.45 - flap,
                rotZ: -0.18,
                color: layerAccent,
                shadeColor: '#1f0b0e',
                alpha: 0.92,
              },
              {
                id: `wing-r-${layer.id}`,
                size: [11, 14, 1],
                pivot: [-1.5, -7, 2.5],
                offset: [-5.5, 1, 0],
                rotY: 0.45 + flap,
                rotZ: 0.18,
                color: layerAccent,
                shadeColor: '#1f0b0e',
                alpha: 0.92,
              }
            );
          } else if (layer.category === 'hat') {
            boxes.push(
              {
                id: `crown-base-${layer.id}`,
                size: [9.4, 2.2, 9.4],
                pivot: [0, -18.5, 0],
                offset: [0, 0, 0],
                color: layerAccent,
                shadeColor: '#451015',
              },
              {
                id: `crown-top-${layer.id}`,
                size: [6.4, 2.2, 6.4],
                pivot: [0, -20.5, 0],
                offset: [0, 0, 0],
                color: layerAccent,
                shadeColor: '#2a090c',
              }
            );
          } else if (layer.category === 'cloak') {
            boxes.push(
              {
                id: `cloak-shoulders-${layer.id}`,
                size: [12.5, 3, 6],
                pivot: [0, -9.5, 0.4],
                offset: [0, 0, 0],
                color: layerAccent,
                shadeColor: '#2a090c',
              },
              {
                id: `cloak-back-${layer.id}`,
                size: [11, 17, 1.2],
                pivot: [0, -9, 2.4],
                offset: [0, 8.5, 0.5],
                rotX: capeLift * 0.85,
                color: layerAccent,
                shadeColor: '#20070a',
              }
            );
          }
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
        modelUvRot?: number;
        modelImg?: HTMLImageElement | null;
        modelScaleX?: number;
        modelScaleY?: number;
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

      // 2) Push ALL equipped .java 3D model layers (evaluated through full bone hierarchy + per-item rig!)
      let rigGizmoWorld: Vec3 | null = null;
      const deg2rad = Math.PI / 180;
      for (const layer of parsedLayers) {
        const layerJava = layer.parsedJava;
        if (!layerJava || layerJava.totalCubes === 0) continue;

        const boneByVar = new Map<string, ParsedJavaBone>();
        for (const b of layerJava.bones) boneByVar.set(b.varName, b);

        const tr = layer.transform;
        const rigAnchor = tr?.anchor ?? 'body';
        const rigOffsetX = tr?.offsetX ?? 0;
        const rigOffsetY = tr?.offsetY ?? 0;
        const rigOffsetZ = tr?.offsetZ ?? 0;
        const rigRx = (tr?.rotX ?? 0) * deg2rad;
        const rigRy = (tr?.rotY ?? 0) * deg2rad;
        const rigRz = (tr?.rotZ ?? 0) * deg2rad;
        const rigScale = Math.max(0.15, Math.min(3.5, tr?.scale ?? 1));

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

        const bounds = layer.bounds;
        const modelCx = bounds?.cx ?? 0;
        const modelCyPlayer = (bounds?.cy ?? 10) - 10;
        const modelCz = bounds?.cz ?? 0;

        const fitScale =
          !showPlayer && bounds ? Math.min(2.2, Math.max(0.45, 24 / bounds.maxSpan)) : 1;
        const idleBob = walking && !showPlayer ? Math.sin(t) * 0.6 : 0;

        const transformRiggedPoint = (p: Vec3): Vec3 => {
          if (!showPlayer && !isMultiMode) {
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

        if (showRigGizmo && showPlayer && !rigGizmoWorld) {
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

        const activeAnim =
          walking && layer.animations.length > 0
            ? layer.animations[
                !isMultiMode ? Math.min(selectedAnimIdx, layer.animations.length - 1) : 0
              ]
            : null;
        const boneAnimMap = evaluateAnimationBoneDeltas(activeAnim, elapsedSec);

        const texSlots = layerTexSlots[layer.id] ?? [];
        const fallbackImg = texSlots[0]?.img ?? layerImages[layer.id] ?? null;

        for (const bone of layerJava.bones) {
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
              { x: x0, y: y0, z: z0 },
              { x: x1, y: y0, z: z0 },
              { x: x1, y: y1, z: z0 },
              { x: x0, y: y1, z: z0 },
              { x: x0, y: y0, z: z1 },
              { x: x1, y: y0, z: z1 },
              { x: x1, y: y1, z: z1 },
              { x: x0, y: y1, z: z1 },
            ];

            const worldVerts = localVerts.map((lv) => {
              const p = transformPointThroughBoneChain(lv, bone, boneByVar, boneAnimMap);
              return rotateCamera(transformRiggedPoint(p), pitch, yaw);
            });

            const projected = worldVerts.map((v) => project(v, w, h, zoomDist));
            const boxUvs = mcBoxUvs(cube.uv[0], cube.uv[1], sw, sh, sd, cube.mirror);
            const uvs = cube.faceUvs ? { ...boxUvs, ...cube.faceUvs } : boxUvs;

            const isFlatX = sw === 0;
            const isFlatY = sh === 0;
            const isFlatZ = sd === 0;
            const isFlat = isFlatX || isFlatY || isFlatZ;

            for (const fd of faceDefs) {
              // Skip zero-area edge faces on flat planes
              if (isFlatZ && fd.side !== 'front' && fd.side !== 'back') continue;
              if (isFlatX && fd.side !== 'left' && fd.side !== 'right') continue;
              if (isFlatY && fd.side !== 'top' && fd.side !== 'bottom') continue;

              const [i0, i1, i2, i3] = fd.indices;
              const p0 = projected[i0];
              const p1 = projected[i1];
              const p2 = projected[i2];
              const p3 = projected[i3];

              const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
              if (isFlat) {
                // Render flat planes double-sided (matching Blockbench & Minecraft EntityCutoutNoCull)
                // while sorting the camera-facing side in front of the reverse side
                if (Math.abs(cross) < 1e-4) continue;
              } else if (cross <= 0) {
                continue;
              }

              const faceUv = uvs[fd.side];
              const faceUvRot = cube.faceUvs?.[fd.side]?.rotation ?? 0;
              const texIdx = cube.faceUvs?.[fd.side]?.textureIndex ?? 0;
              const slot = texSlots[texIdx] ?? texSlots[0];
              const faceImg = slot?.img ?? fallbackImg;
              const uvW =
                slot?.uvWidth ||
                (texIdx === 0 ? layerJava.textureWidth : faceImg?.width) ||
                faceImg?.width ||
                64;
              const uvH =
                slot?.uvHeight ||
                (texIdx === 0 ? layerJava.textureHeight : faceImg?.height) ||
                faceImg?.height ||
                64;
              const faceScaleX = faceImg ? faceImg.width / uvW : 1;
              const faceScaleY = faceImg ? faceImg.height / uvH : 1;

              const fill =
                fd.side === 'top'
                  ? layer.color
                  : fd.side === 'bottom'
                    ? '#230a0e'
                    : fd.side === 'back' || fd.side === 'left' || fd.side === 'right'
                      ? '#52151d'
                      : layer.color;

              const c0 = worldVerts[i0];
              const c1 = worldVerts[i1];
              const c2 = worldVerts[i2];
              const c3 = worldVerts[i3];
              const lenU = Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z);
              const lenV = Math.hypot(c3.x - c0.x, c3.y - c0.y, c3.z - c0.z);

              // Subdivide large quads in 3D before projecting so 2D affine texture mapping
              // stays perspective-accurate (no drifting off adjacent bones/holders) and depth-sorts cleanly
              const segU = lenU > 12 ? Math.min(4, Math.ceil(lenU / 10)) : 1;
              const segV = lenV > 12 ? Math.min(8, Math.ceil(lenV / 10)) : 1;

              if (segU === 1 && segV === 1) {
                const flatBias = isFlat ? (cross > 0 ? -0.02 : 0.02) : 0;
                const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4 - 0.1 + flatBias;
                faces.push({
                  pts: [p0, p1, p2, p3],
                  avgDepth,
                  fill,
                  stroke: faceImg ? 'transparent' : 'rgba(0,0,0,0.3)',
                  alpha: 1,
                  modelUv: faceUv,
                  modelUvRot: faceUvRot,
                  modelImg: faceImg,
                  modelScaleX: faceScaleX,
                  modelScaleY: faceScaleY,
                });
              } else {
                const grid: Array<Array<{ x: number; y: number; depth: number; rawZ: number }>> = [];
                for (let iv = 0; iv <= segV; iv++) {
                  const fv = iv / segV;
                  const row: Array<{ x: number; y: number; depth: number; rawZ: number }> = [];
                  for (let iu = 0; iu <= segU; iu++) {
                    const fu = iu / segU;
                    const w00 = (1 - fu) * (1 - fv);
                    const w10 = fu * (1 - fv);
                    const w11 = fu * fv;
                    const w01 = (1 - fu) * fv;
                    const pt3: Vec3 = {
                      x: c0.x * w00 + c1.x * w10 + c2.x * w11 + c3.x * w01,
                      y: c0.y * w00 + c1.y * w10 + c2.y * w11 + c3.y * w01,
                      z: c0.z * w00 + c1.z * w10 + c2.z * w11 + c3.z * w01,
                    };
                    const pr = project(pt3, w, h, zoomDist);
                    row.push({ ...pr, rawZ: pt3.z + zoomDist });
                  }
                  grid.push(row);
                }

                const rotSteps = (((Math.round(faceUvRot / 90) % 4) + 4) % 4);
                const mapSubUv = (u0: number, v0: number, u1: number, v1: number): UvRect | undefined => {
                  if (!faceUv) return undefined;
                  if (rotSteps === 0) {
                    return {
                      x: faceUv.x + u0 * faceUv.w,
                      y: faceUv.y + v0 * faceUv.h,
                      w: (u1 - u0) * faceUv.w,
                      h: (v1 - v0) * faceUv.h,
                    };
                  }
                  if (rotSteps === 2) {
                    return {
                      x: faceUv.x + (1 - u0) * faceUv.w,
                      y: faceUv.y + (1 - v0) * faceUv.h,
                      w: -(u1 - u0) * faceUv.w,
                      h: -(v1 - v0) * faceUv.h,
                    };
                  }
                  if (rotSteps === 1) {
                    return {
                      x: faceUv.x + (1 - v1) * faceUv.w,
                      y: faceUv.y + u0 * faceUv.h,
                      w: (v1 - v0) * faceUv.w,
                      h: (u1 - u0) * faceUv.h,
                    };
                  }
                  return {
                    x: faceUv.x + v0 * faceUv.w,
                    y: faceUv.y + (1 - u1) * faceUv.h,
                    w: (v1 - v0) * faceUv.w,
                    h: (u1 - u0) * faceUv.h,
                  };
                };

                for (let iv = 0; iv < segV; iv++) {
                  const fv0 = iv / segV;
                  const fv1 = (iv + 1) / segV;
                  for (let iu = 0; iu < segU; iu++) {
                    const fu0 = iu / segU;
                    const fu1 = (iu + 1) / segU;
                    const sp0 = grid[iv][iu];
                    const sp1 = grid[iv][iu + 1];
                    const sp2 = grid[iv + 1][iu + 1];
                    const sp3 = grid[iv + 1][iu];
                    if (sp0.rawZ < 6 || sp1.rawZ < 6 || sp2.rawZ < 6 || sp3.rawZ < 6) continue;

                    const subCross =
                      (sp1.x - sp0.x) * (sp2.y - sp0.y) - (sp1.y - sp0.y) * (sp2.x - sp0.x);
                    if (isFlat ? Math.abs(subCross) < 1e-4 : subCross <= 0) continue;

                    const flatBias = isFlat ? (subCross > 0 ? -0.02 : 0.02) : 0;
                    const avgDepth =
                      (sp0.depth + sp1.depth + sp2.depth + sp3.depth) / 4 - 0.1 + flatBias;

                    faces.push({
                      pts: [sp0, sp1, sp2, sp3],
                      avgDepth,
                      fill,
                      stroke: faceImg ? 'transparent' : 'rgba(0,0,0,0.3)',
                      alpha: 1,
                      modelUv: mapSubUv(fu0, fv0, fu1, fv1),
                      modelUvRot: rotSteps === 1 || rotSteps === 3 ? faceUvRot : 0,
                      modelImg: faceImg,
                      modelScaleX: faceScaleX,
                      modelScaleY: faceScaleY,
                    });
                  }
                }
              }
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

      for (const f of faces) {
        ctx.save();
        ctx.globalAlpha = f.alpha;

        if (f.modelUv && f.modelImg) {
          const sx = f.modelScaleX ?? 1;
          const sy = f.modelScaleY ?? 1;
          drawTexturedQuad(
            ctx,
            f.modelImg,
            f.modelUv.x * sx,
            f.modelUv.y * sy,
            f.modelUv.w * sx,
            f.modelUv.h * sy,
            f.pts[0],
            f.pts[1],
            f.pts[2],
            f.pts[3],
            f.modelUvRot ?? 0
          );
        } else if (f.capeFace && activeCapeImg) {
          const scaleX = activeCapeImg.width / 64;
          const scaleY = activeCapeImg.height / 32;
          const sx = (f.capeFace === 'front' ? 1 : 12) * scaleX;
          const sy = 1 * scaleY;
          const sw = 10 * scaleX;
          const sh = 16 * scaleY;
          drawTexturedQuad(ctx, activeCapeImg, sx, sy, sw, sh, f.pts[0], f.pts[1], f.pts[2], f.pts[3]);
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

      // Orbiting Ember Aura Particles for every equipped Aura cosmetic (without a custom .java override)
      const auraLayers = parsedLayers.filter((l) => !l.parsedJava && l.category === 'aura');
      if (auraLayers.length > 0) {
        const pt = (now - start) * 0.0025;
        for (let lIdx = 0; lIdx < auraLayers.length; lIdx++) {
          const auraColor = auraLayers[lIdx].color;
          for (let i = 0; i < 14; i++) {
            const angle = pt + (i * Math.PI * 2) / 14 + lIdx * 0.4;
            const radius = 11 + Math.sin(pt * 2 + i) * 2.5;
            const py = -12 + ((i * 2.4 + pt * 5) % 26);
            const world = rotateCamera(
              { x: Math.cos(angle) * radius, y: py, z: Math.sin(angle) * radius },
              pitch,
              yaw
            );
            const proj = project(world, w, h, zoomDist);
            const size = Math.max(2, 160 / proj.depth);
            ctx.fillStyle = auraColor;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(proj.x - size / 2, proj.y - size / 2, size, size);
          }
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
    isMultiMode,
    parsedLayers,
    layerImages,
    layerTexSlots,
    selectedAnimIdx,
    skinImg,
    skinSlim,
    cosmeticColor,
    hasJava3dModel,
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
          {hasJava3dModel && !isMultiMode && (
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
          {singleAnims.length > 1 && (
            <select
              className="select"
              aria-label="Select Blockbench animation"
              style={{ width: 'auto', padding: '3px 7px', fontSize: 11.5, height: 26 }}
              value={selectedAnimIdx}
              onChange={(e) => setSelectedAnimIdx(Number(e.target.value) || 0)}
            >
              {singleAnims.map((a, idx) => (
                <option key={`${a.name}-${idx}`} value={idx}>
                  Anim: {a.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className={`btn btn-sm ${walking ? 'btn-primary' : ''}`}
            onClick={() => setWalking((v) => !v)}
            title={
              singleAnims.length > 0
                ? `Toggle Blockbench animation (${singleAnims[selectedAnimIdx]?.name ?? 'animation'})`
                : 'Toggle animation'
            }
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

      {!isMultiMode && hasJava3dModel && parsedJavaModel && (
        <div
          className="row-between"
          style={{ fontSize: 11, color: 'var(--text-secondary)', flexWrap: 'wrap', gap: 4 }}
        >
          <span>
            <code>{parsedJavaModel.className}.java</code> • {parsedJavaModel.bones.length} bones •{' '}
            {parsedJavaModel.totalCubes} cuboids
            {singleAnims.length > 0
              ? ` • ${singleAnims.length} anim (${singleAnims[selectedAnimIdx]?.name})`
              : ''}
          </span>
          <span>
            UV {parsedJavaModel.textureWidth}×{parsedJavaModel.textureHeight}
            {parsedLayers[0]?.textures.length
              ? ` • ${parsedLayers[0].textures.length} ${parsedLayers[0].textures.length === 1 ? 'texture' : 'textures'}`
              : layerImages['single-preview']
                ? ' • Textured'
                : ' • No PNG'}
          </span>
        </div>
      )}
    </div>
  );
};
