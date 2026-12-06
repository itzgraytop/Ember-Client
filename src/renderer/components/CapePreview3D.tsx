import React, { useEffect, useRef, useState } from 'react';
import { Footprints, RotateCcw } from 'lucide-react';
import type { CosmeticCategory } from '../../shared/types';

interface CapePreview3DProps {
  capeDataUrl: string | null;
  capeName?: string;
  skinUuid?: string | null;
  skinUsername?: string | null;
  skinUrl?: string | null;
  cosmeticCategory?: CosmeticCategory | null;
  cosmeticColor?: string | null;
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

function project(p: Vec3, width: number, height: number): { x: number; y: number; depth: number } {
  const camDist = 66;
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
  // Slight sub-pixel expansion removes hairline seams between the two triangles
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
    x0: number, y0: number, u0: number, v0: number,
    x1: number, y1: number, u1: number, v1: number,
    x2: number, y2: number, u2: number, v2: number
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
 * and box dimensions (w, h, d). Matches Mojang's official 64x64 / 64x32 skin layout.
 */
function mcBoxUvs(u: number, v: number, w: number, h: number, d: number): Record<FaceSide, UvRect> {
  return {
    top: { x: u + d, y: v, w, h: d },
    bottom: { x: u + d + w, y: v, w, h: d },
    // Note: in our camera space, -X is viewer-left when looking at front (-Z),
    // which corresponds to the player's RIGHT side; +X is the player's LEFT side.
    left: { x: u, y: v + d, w: d, h },           // -X face (player's right)
    front: { x: u + d, y: v + d, w, h },          // -Z face (player's front)
    right: { x: u + d + w, y: v + d, w: d, h },   // +X face (player's left)
    back: { x: u + d + w + d, y: v + d, w, h },   // +Z face (player's back)
  };
}

export const CapePreview3D: React.FC<CapePreview3DProps> = ({
  capeDataUrl,
  capeName,
  skinUuid,
  skinUsername,
  skinUrl,
  cosmeticCategory,
  cosmeticColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Default to front 3/4 view when previewing non-cape cosmetics, back 3/4 view for capes/wings/cloaks
  const isBackItem =
    Boolean(capeDataUrl) ||
    cosmeticCategory === 'cape' ||
    cosmeticCategory === 'wings' ||
    cosmeticCategory === 'cloak';

  const [yaw, setYaw] = useState(isBackItem ? Math.PI * 0.85 : 0.35);
  const [pitch, setPitch] = useState(-0.14);
  const [walking, setWalking] = useState(true);
  const [capeImg, setCapeImg] = useState<HTMLImageElement | null>(null);
  const [skinImg, setSkinImg] = useState<HTMLImageElement | null>(null);
  const [skinSlim, setSkinSlim] = useState(false);
  const [loadedSkinName, setLoadedSkinName] = useState<string | null>(null);

  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Switch camera angle gently when user switches between a cape/wings and a front cosmetic (hat/aura)
  useEffect(() => {
    setYaw(isBackItem ? Math.PI * 0.85 : 0.35);
  }, [isBackItem]);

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

      const boxes: BoxSpec[] = [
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
        },
      ];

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

      // Cape Mesh (shown when a cape PNG is provided, or when previewing the Cape category)
      if (capeImg || cosmeticCategory === 'cape' || (!cosmeticCategory && capeDataUrl !== undefined)) {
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
      }

      // 3D Preview Meshes for Non-Cape Cosmetics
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

      interface FaceToDraw {
        pts: Array<{ x: number; y: number; depth: number }>;
        avgDepth: number;
        fill: string;
        stroke: string;
        alpha: number;
        capeFace?: 'front' | 'back';
        skinUv?: UvRect;
        isOverlay?: boolean;
      }

      const faces: FaceToDraw[] = [];

      const faceDefs: Array<{ indices: [number, number, number, number]; side: FaceSide }> = [
        { indices: [0, 1, 2, 3], side: 'front' },  // -Z
        { indices: [5, 4, 7, 6], side: 'back' },   // +Z
        { indices: [4, 0, 3, 7], side: 'left' },   // -X
        { indices: [1, 5, 6, 2], side: 'right' },  // +X
        { indices: [4, 5, 1, 0], side: 'top' },    // -Y
        { indices: [3, 2, 6, 7], side: 'bottom' }, // +Y
      ];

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

        const projected = worldVerts.map((v) => project(v, w, h));

        for (const fd of faceDefs) {
          const [i0, i1, i2, i3] = fd.indices;
          const p0 = projected[i0];
          const p1 = projected[i1];
          const p2 = projected[i2];
          const p3 = projected[i3];

          const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
          if (cross <= 0) continue;

          // Bias overlay slightly closer so hat/jacket always draws cleanly over base skin
          const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4 - (box.isOverlay ? 0.35 : 0);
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

      faces.sort((a, b) => b.avgDepth - a.avgDepth);

      const skinScaleX = skinImg ? skinImg.width / 64 : 1;
      const skinScaleY = skinImg ? (skinImg.height >= skinImg.width ? skinImg.height / 64 : skinImg.height / 32) : 1;

      for (const f of faces) {
        ctx.save();
        ctx.globalAlpha = f.alpha;

        if (f.capeFace && capeImg) {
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

      // Orbiting Ember Aura Particles when previewing an Aura cosmetic
      if (cosmeticCategory === 'aura') {
        const pt = (now - start) * 0.0025;
        for (let i = 0; i < 14; i++) {
          const angle = pt + (i * Math.PI * 2) / 14;
          const radius = 11 + Math.sin(pt * 2 + i) * 2.5;
          const py = -12 + ((i * 2.4 + pt * 5) % 26);
          const world = rotateCamera({ x: Math.cos(angle) * radius, y: py, z: Math.sin(angle) * radius }, pitch, yaw);
          const proj = project(world, w, h);
          const size = Math.max(2, 160 / proj.depth);
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(proj.x - size / 2, proj.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [yaw, pitch, walking, capeImg, skinImg, skinSlim, cosmeticCategory, cosmeticColor, capeDataUrl]);

  return (
    <div className="card-elevated" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
            3D Model Preview {loadedSkinName ? `• ${loadedSkinName}` : ''}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            {capeName ? `Previewing: ${capeName}` : 'Drag to rotate 360°'}
          </div>
        </div>
        <div className="row" style={{ gap: 5 }}>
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
            title="Toggle walking animation"
          >
            <Footprints size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setYaw(isBackItem ? Math.PI * 0.85 : 0.35);
              setPitch(-0.14);
            }}
            title="Reset camera"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={340}
        height={320}
        style={{
          width: '100%',
          height: 300,
          background: 'radial-gradient(circle at 50% 35%, #1d1013 0%, #090607 100%)',
          borderRadius: 8,
          border: '1px solid var(--border-color)',
          cursor: 'grab',
          display: 'block',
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
          setPitch((prev) => Math.max(-0.9, Math.min(0.6, prev + dy * 0.01)));
        }}
        onMouseUp={() => {
          draggingRef.current.active = false;
        }}
        onMouseLeave={() => {
          draggingRef.current.active = false;
        }}
      />
    </div>
  );
};
