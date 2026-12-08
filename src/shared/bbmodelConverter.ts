import type {
  CosmeticAnimationKeyframe,
  CosmeticBoneAnimation,
  CosmeticModelAnimation,
  CosmeticModelTexture,
} from './types';

export interface BbmodelConversionResult {
  name: string;
  className: string;
  javaFileName: string;
  javaSource: string;
  sourceFormatId: string;
  sourceFormatLabel: string;
  boxUv: boolean;
  textureWidth: number;
  textureHeight: number;
  textureDataUrl: string | null;
  textureFileName: string | null;
  textures: CosmeticModelTexture[];
  animations: CosmeticModelAnimation[];
  boneCount: number;
  cubeCount: number;
  convertedMeshCount: number;
  warnings: string[];
}

interface RawBbFace {
  uv?: [number, number, number, number];
  rotation?: number;
  texture?: number | string | null;
}

interface RawBbElement {
  uuid?: string;
  name?: string;
  type?: string;
  export?: boolean;
  visibility?: boolean;
  from?: [number, number, number];
  to?: [number, number, number];
  origin?: [number, number, number];
  rotation?:
    | [number, number, number]
    | { origin?: [number, number, number]; axis?: string; angle?: number };
  inflate?: number;
  box_uv?: boolean;
  uv_offset?: [number, number];
  mirror_uv?: boolean;
  faces?: Record<string, RawBbFace>;
  // Generic Model mesh fields
  vertices?: Record<string, [number, number, number]>;
}

interface RawBbGroup {
  uuid?: string;
  name?: string;
  origin?: [number, number, number];
  rotation?: [number, number, number];
  export?: boolean;
  visibility?: boolean;
  children?: Array<string | RawBbGroup>;
}

interface RawBbTexture {
  id?: string | number;
  uuid?: string;
  name?: string;
  width?: number;
  height?: number;
  uv_width?: number;
  uv_height?: number;
  source?: string;
}

interface RawBbKeyframe {
  channel?: string;
  time?: number | string;
  interpolation?: string;
  data_points?: Array<{ x?: number | string; y?: number | string; z?: number | string }>;
}

interface RawBbAnimator {
  name?: string;
  type?: string;
  keyframes?: RawBbKeyframe[];
}

interface RawBbAnimation {
  name?: string;
  loop?: string;
  length?: number | string;
  animators?: Record<string, RawBbAnimator>;
}

interface RawBbProject {
  meta?: {
    format_version?: string;
    model_format?: string;
    box_uv?: boolean;
  };
  name?: string;
  model_identifier?: string;
  resolution?: {
    width?: number;
    height?: number;
  };
  elements?: RawBbElement[];
  groups?: RawBbGroup[];
  outliner?: Array<string | RawBbGroup>;
  textures?: RawBbTexture[] | Record<string, string>;
  animations?: RawBbAnimation[];
}

interface NormalizedFaceUv {
  uv: [number, number, number, number];
  rotation?: number;
  textureIndex: number;
}

type FaceDir = 'north' | 'south' | 'east' | 'west' | 'up' | 'down';

interface NormalizedCube {
  name: string;
  from: [number, number, number];
  to: [number, number, number];
  origin: [number, number, number];
  rotation: [number, number, number]; // degrees
  inflate: number;
  mirror: boolean;
  uvOffset: [number, number];
  faceUvs?: Partial<Record<FaceDir, NormalizedFaceUv>>;
}

interface NormalizedGroup {
  name: string;
  origin: [number, number, number];
  rotation: [number, number, number]; // degrees
  cubes: NormalizedCube[];
  children: NormalizedGroup[];
}

export function getBlockbenchFormatLabel(formatId: string): string {
  const id = String(formatId || '').trim().toLowerCase();
  switch (id) {
    case 'free':
      return 'Generic Model';
    case 'modded_entity':
      return 'Modded Entity';
    case 'java_block':
      return 'Java Block/Item';
    case 'bedrock':
    case 'bedrock_old':
      return 'Bedrock Entity';
    case 'optifine_entity':
    case 'optifine_part':
      return 'OptiFine Entity';
    case 'skin':
      return 'Minecraft Skin';
    default:
      return id
        ? id.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Generic Model';
  }
}

function sanitizeJavaIdentifier(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/^_+/, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function toPascalCase(raw: string | undefined, fallback: string): string {
  const parts = String(raw || '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  const joined = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  return /^[0-9]/.test(joined) ? `Ember${joined}` : joined;
}

function fmtFloat(n: number): string {
  const v = Number.isFinite(n) ? Number(n) : 0;
  const rounded = Math.abs(v) < 1e-5 ? 0 : Number(v.toFixed(4));
  return `${rounded}F`;
}

function degToRad(deg: number): number {
  return (Number(deg) || 0) * (Math.PI / 180);
}

function num3(
  v: unknown,
  fallback: [number, number, number] = [0, 0, 0]
): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [...fallback];
  return [
    Number.isFinite(Number(v[0])) ? Number(v[0]) : fallback[0],
    Number.isFinite(Number(v[1])) ? Number(v[1]) : fallback[1],
    Number.isFinite(Number(v[2])) ? Number(v[2]) : fallback[2],
  ];
}

function parseKeyframeNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (!s) return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

function resolveFaceTextureIndex(
  rawTex: unknown,
  texLookupByKey: Map<string, number>,
  totalTextures: number
): number {
  if (rawTex === null || rawTex === undefined) return 0;
  if (typeof rawTex === 'number' && Number.isFinite(rawTex)) {
    const idx = Math.max(0, Math.floor(rawTex));
    return totalTextures > 0 ? Math.min(idx, totalTextures - 1) : idx;
  }
  if (typeof rawTex === 'string') {
    const clean = rawTex.trim().replace(/^#/, '');
    if (texLookupByKey.has(clean)) return texLookupByKey.get(clean)!;
    const parsedNum = Number(clean);
    if (Number.isFinite(parsedNum) && parsedNum >= 0) {
      const idx = Math.floor(parsedNum);
      return totalTextures > 0 ? Math.min(idx, totalTextures - 1) : idx;
    }
  }
  return 0;
}

function extractFaceUvs(
  faces: Record<string, RawBbFace> | undefined,
  texLookupByKey: Map<string, number>,
  totalTextures: number
): Partial<Record<FaceDir, NormalizedFaceUv>> | undefined {
  if (!faces || typeof faces !== 'object') return undefined;
  const dirs: FaceDir[] = ['north', 'south', 'east', 'west', 'up', 'down'];
  const out: Partial<Record<FaceDir, NormalizedFaceUv>> = {};
  let count = 0;
  for (const dir of dirs) {
    const f = faces[dir];
    if (!f || !Array.isArray(f.uv) || f.uv.length < 4) continue;
    const u0 = Number(f.uv[0]);
    const v0 = Number(f.uv[1]);
    const u1 = Number(f.uv[2]);
    const v1 = Number(f.uv[3]);
    if (Number.isFinite(u0) && Number.isFinite(v0) && Number.isFinite(u1) && Number.isFinite(v1)) {
      const rotRaw = Number(f.rotation) || 0;
      const rotNorm = (((Math.round(rotRaw / 90) * 90) % 360) + 360) % 360;
      out[dir] = {
        uv: [
          Number(u0.toFixed(3)),
          Number(v0.toFixed(3)),
          Number(u1.toFixed(3)),
          Number(v1.toFixed(3)),
        ],
        rotation: rotNorm !== 0 ? rotNorm : undefined,
        textureIndex: resolveFaceTextureIndex(f.texture, texLookupByKey, totalTextures),
      };
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

function deriveFallbackUvOffset(
  faceUvs: Partial<Record<FaceDir, NormalizedFaceUv>> | undefined
): [number, number] {
  if (!faceUvs) return [0, 0];
  const preferred =
    faceUvs.north ?? faceUvs.south ?? faceUvs.east ?? faceUvs.west ?? faceUvs.up ?? faceUvs.down;
  if (!preferred) return [0, 0];
  return [
    Math.max(0, Math.round(Math.min(preferred.uv[0], preferred.uv[2]))),
    Math.max(0, Math.round(Math.min(preferred.uv[1], preferred.uv[3]))),
  ];
}

function normalizeCubeElement(
  el: RawBbElement,
  projectBoxUv: boolean,
  centerBlockSpace: boolean,
  texLookupByKey: Map<string, number>,
  totalTextures: number
): NormalizedCube | null {
  if (el.export === false) return null;
  if (!Array.isArray(el.from) || !Array.isArray(el.to)) return null;

  const rawFrom = num3(el.from);
  const rawTo = num3(el.to);

  const shiftX = centerBlockSpace ? -8 : 0;
  const shiftZ = centerBlockSpace ? -8 : 0;

  const f0: [number, number, number] = [
    Math.min(rawFrom[0], rawTo[0]) + shiftX,
    Math.min(rawFrom[1], rawTo[1]),
    Math.min(rawFrom[2], rawTo[2]) + shiftZ,
  ];
  const t0: [number, number, number] = [
    Math.max(rawFrom[0], rawTo[0]) + shiftX,
    Math.max(rawFrom[1], rawTo[1]),
    Math.max(rawFrom[2], rawTo[2]) + shiftZ,
  ];

  const sx = t0[0] - f0[0];
  const sy = t0[1] - f0[1];
  const sz = t0[2] - f0[2];
  if (sx === 0 && sy === 0 && sz === 0) return null;

  let origin: [number, number, number] = [0, 0, 0];
  let rotation: [number, number, number] = [0, 0, 0];

  if (Array.isArray(el.rotation)) {
    rotation = num3(el.rotation);
    origin = num3(el.origin);
    origin[0] += shiftX;
    origin[2] += shiftZ;
  } else if (el.rotation && typeof el.rotation === 'object') {
    origin = num3(el.rotation.origin, [8, 8, 8]);
    origin[0] += shiftX;
    origin[2] += shiftZ;
    const ang = Number(el.rotation.angle) || 0;
    const axis = String(el.rotation.axis || 'y').toLowerCase();
    rotation = [axis === 'x' ? ang : 0, axis === 'y' ? ang : 0, axis === 'z' ? ang : 0];
  } else if (Array.isArray(el.origin)) {
    origin = num3(el.origin);
    origin[0] += shiftX;
    origin[2] += shiftZ;
  }

  const useBoxUv = typeof el.box_uv === 'boolean' ? el.box_uv : projectBoxUv;
  const extractedFaces = extractFaceUvs(el.faces, texLookupByKey, totalTextures);
  const hasMultiTex =
    extractedFaces && Object.values(extractedFaces).some((f) => (f?.textureIndex ?? 0) > 0);
  const faceUvs = !useBoxUv || hasMultiTex ? extractedFaces : undefined;

  const uvOffset: [number, number] =
    useBoxUv && Array.isArray(el.uv_offset)
      ? [Number(el.uv_offset[0]) || 0, Number(el.uv_offset[1]) || 0]
      : deriveFallbackUvOffset(extractedFaces);

  return {
    name: String(el.name || 'cube'),
    from: f0,
    to: t0,
    origin,
    rotation,
    inflate: Number.isFinite(Number(el.inflate)) ? Number(el.inflate) : 0,
    mirror: Boolean(el.mirror_uv),
    uvOffset,
    faceUvs,
  };
}

/**
 * Approximates a Blockbench Generic Model Mesh (`type: "mesh"`) into a clean cuboid
 * matching its local vertex bounds, pivot origin, rotation, and primary face UVs/texture.
 */
function normalizeMeshElement(
  el: RawBbElement,
  texLookupByKey: Map<string, number>,
  totalTextures: number
): NormalizedCube | null {
  if (el.export === false) return null;
  if (!el.vertices || typeof el.vertices !== 'object') return null;

  const verts = Object.values(el.vertices).filter(
    (v): v is [number, number, number] => Array.isArray(v) && v.length >= 3
  );
  if (verts.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const v of verts) {
    const x = Number(v[0]) || 0;
    const y = Number(v[1]) || 0;
    const z = Number(v[2]) || 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const origin = num3(el.origin);
  const rotation: [number, number, number] = Array.isArray(el.rotation)
    ? num3(el.rotation)
    : [0, 0, 0];

  const minThickness = 0.1;
  if (maxX - minX < minThickness) {
    const mid = (minX + maxX) / 2;
    minX = mid - minThickness / 2;
    maxX = mid + minThickness / 2;
  }
  if (maxY - minY < minThickness) {
    const mid = (minY + maxY) / 2;
    minY = mid - minThickness / 2;
    maxY = mid + minThickness / 2;
  }
  if (maxZ - minZ < minThickness) {
    const mid = (minZ + maxZ) / 2;
    minZ = mid - minThickness / 2;
    maxZ = mid + minThickness / 2;
  }

  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  let meshTexIndex = 0;
  let foundTex = false;

  if (el.faces && typeof el.faces === 'object') {
    for (const face of Object.values(el.faces)) {
      const fObj = face as unknown as {
        uv?: Record<string, [number, number]>;
        texture?: number | string | null;
      };
      if (!foundTex && fObj?.texture !== undefined && fObj?.texture !== null) {
        meshTexIndex = resolveFaceTextureIndex(fObj.texture, texLookupByKey, totalTextures);
        foundTex = true;
      }
      const uvMap = fObj?.uv;
      if (!uvMap || typeof uvMap !== 'object' || Array.isArray(uvMap)) continue;
      for (const pair of Object.values(uvMap)) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const u = Number(pair[0]);
        const v = Number(pair[1]);
        if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
        if (u < minU) minU = u;
        if (v < minV) minV = v;
        if (u > maxU) maxU = u;
        if (v > maxV) maxV = v;
      }
    }
  }

  let faceUvs: NormalizedCube['faceUvs'];
  let uvOffset: [number, number] = [0, 0];
  if (
    Number.isFinite(minU) &&
    Number.isFinite(minV) &&
    Number.isFinite(maxU) &&
    Number.isFinite(maxV)
  ) {
    const rect: NormalizedFaceUv = {
      uv: [
        Number(minU.toFixed(3)),
        Number(minV.toFixed(3)),
        Number(maxU.toFixed(3)),
        Number(maxV.toFixed(3)),
      ],
      textureIndex: meshTexIndex,
    };
    faceUvs = { north: rect, south: rect, east: rect, west: rect, up: rect, down: rect };
    uvOffset = [Math.max(0, Math.round(minU)), Math.max(0, Math.round(minV))];
  }

  return {
    name: String(el.name || 'mesh'),
    from: [origin[0] + minX, origin[1] + minY, origin[2] + minZ],
    to: [origin[0] + maxX, origin[1] + maxY, origin[2] + maxZ],
    origin,
    rotation,
    inflate: 0,
    mirror: false,
    uvOffset,
    faceUvs,
  };
}

function formatFaceUvsComment(faceUvs: Partial<Record<FaceDir, NormalizedFaceUv>>): string {
  const keyMap: Array<[FaceDir, string]> = [
    ['north', 'n'],
    ['south', 's'],
    ['east', 'e'],
    ['west', 'w'],
    ['up', 'u'],
    ['down', 'd'],
  ];
  const entries: Array<{ shortKey: string; face: NormalizedFaceUv }> = [];
  for (const [dir, shortKey] of keyMap) {
    const f = faceUvs[dir];
    if (f) entries.push({ shortKey, face: f });
  }
  if (entries.length === 0) return '';

  // Find dominant texture index across faces so we can emit compact `t=<idx>` once
  const firstTex = entries[0].face.textureIndex;
  const allSameTex = entries.every((e) => e.face.textureIndex === firstTex);
  const parts: string[] = [];
  if (allSameTex && firstTex > 0) {
    parts.push(`t=${firstTex}`);
  }
  for (const { shortKey, face } of entries) {
    let tok = `${shortKey}=${face.uv[0]}:${face.uv[1]}:${face.uv[2]}:${face.uv[3]}`;
    if (face.rotation && face.rotation !== 0) tok += `^${face.rotation}`;
    if (!allSameTex && face.textureIndex > 0) tok += `@${face.textureIndex}`;
    parts.push(tok);
  }
  return parts.length > 0 ? `/*@ember_fuv ${parts.join(' ')}*/` : '';
}

function extractAnimations(
  rawAnimations: RawBbAnimation[] | undefined,
  groupNameByUuid: Map<string, string>
): CosmeticModelAnimation[] {
  if (!Array.isArray(rawAnimations) || rawAnimations.length === 0) return [];
  const out: CosmeticModelAnimation[] = [];

  for (const rawAnim of rawAnimations) {
    if (!rawAnim || typeof rawAnim !== 'object') continue;
    const animators = rawAnim.animators;
    if (!animators || typeof animators !== 'object') continue;

    const bones: CosmeticBoneAnimation[] = [];
    let maxKfTime = 0;

    for (const [uuid, animator] of Object.entries(animators)) {
      if (!animator || typeof animator !== 'object') continue;
      if (animator.type && animator.type !== 'bone') continue;
      const rawKfs = Array.isArray(animator.keyframes) ? animator.keyframes : [];
      if (rawKfs.length === 0) continue;

      const boneName = String(animator.name || groupNameByUuid.get(uuid) || '').trim();
      if (!boneName) continue;

      const rotation: CosmeticAnimationKeyframe[] = [];
      const position: CosmeticAnimationKeyframe[] = [];
      const scale: CosmeticAnimationKeyframe[] = [];

      for (const kf of rawKfs) {
        if (!kf || typeof kf !== 'object') continue;
        const ch = String(kf.channel || '').toLowerCase();
        const dp = Array.isArray(kf.data_points) && kf.data_points[0] ? kf.data_points[0] : null;
        if (!dp) continue;
        const t = Math.max(0, parseKeyframeNumber(kf.time, 0));
        if (t > maxKfTime) maxKfTime = t;
        const defVal = ch === 'scale' ? 1 : 0;
        const val: [number, number, number] = [
          parseKeyframeNumber(dp.x, defVal),
          parseKeyframeNumber(dp.y, defVal),
          parseKeyframeNumber(dp.z, defVal),
        ];
        const rawInterp = String(kf.interpolation || 'linear').toLowerCase();
        const interpolation: CosmeticAnimationKeyframe['interpolation'] =
          rawInterp === 'catmullrom' || rawInterp === 'smooth'
            ? 'catmullrom'
            : rawInterp === 'bezier'
              ? 'bezier'
              : rawInterp === 'step'
                ? 'step'
                : 'linear';

        const entry: CosmeticAnimationKeyframe = { time: t, value: val, interpolation };
        if (ch === 'rotation') rotation.push(entry);
        else if (ch === 'position') position.push(entry);
        else if (ch === 'scale') scale.push(entry);
      }

      rotation.sort((a, b) => a.time - b.time);
      position.sort((a, b) => a.time - b.time);
      scale.sort((a, b) => a.time - b.time);

      if (rotation.length > 0 || position.length > 0 || scale.length > 0) {
        bones.push({
          boneName,
          rotation: rotation.length > 0 ? rotation : undefined,
          position: position.length > 0 ? position : undefined,
          scale: scale.length > 0 ? scale : undefined,
        });
      }
    }

    if (bones.length === 0) continue;

    const declaredLen = parseKeyframeNumber(rawAnim.length, 0);
    const length = Math.max(0.05, declaredLen > 0 ? declaredLen : maxKfTime || 1);
    const rawLoop = String(rawAnim.loop || 'loop').toLowerCase();
    const loop: CosmeticModelAnimation['loop'] =
      rawLoop === 'once' ? 'once' : rawLoop === 'hold' ? 'hold' : 'loop';

    out.push({
      name: String(rawAnim.name || `Animation ${out.length + 1}`).trim(),
      length,
      loop,
      bones,
    });
  }

  return out;
}

function generateJavaModelSource(
  className: string,
  texW: number,
  texH: number,
  rootCubes: NormalizedCube[],
  rootGroups: NormalizedGroup[],
  formatLabel: string
): { javaSource: string; boneCount: number; cubeCount: number } {
  const lines: string[] = [];
  const usedVars = new Set(['modelData', 'modelPartData', 'root']);
  let boneCount = 0;
  let cubeCount = 0;

  const uniqueVar = (raw: string | undefined, fallback: string): string => {
    const base = sanitizeJavaIdentifier(raw, fallback);
    let candidate = base;
    let i = 2;
    while (usedVars.has(candidate)) {
      candidate = `${base}_${i++}`;
    }
    usedVars.add(candidate);
    return candidate;
  };

  const emitCubeChain = (
    cubes: NormalizedCube[],
    parentOrigin: [number, number, number]
  ): string => {
    if (cubes.length === 0) return 'ModelPartBuilder.create()';
    const segs = ['ModelPartBuilder.create()'];
    for (const cube of cubes) {
      const sx = Math.abs(cube.to[0] - cube.from[0]);
      const sy = Math.abs(cube.to[1] - cube.from[1]);
      const sz = Math.abs(cube.to[2] - cube.from[2]);
      if (sx === 0 && sy === 0 && sz === 0) continue;

      const ox = cube.from[0] - parentOrigin[0];
      const oy = -(cube.to[1] - parentOrigin[1]);
      const oz = cube.from[2] - parentOrigin[2];

      let chain = `.uv(${Math.round(cube.uvOffset[0])}, ${Math.round(cube.uvOffset[1])})`;
      if (cube.mirror) chain += '.mirrored()';
      if (cube.faceUvs) {
        chain += formatFaceUvsComment(cube.faceUvs);
      }
      chain += `.cuboid(${fmtFloat(ox)}, ${fmtFloat(oy)}, ${fmtFloat(oz)}, ${fmtFloat(sx)}, ${fmtFloat(sy)}, ${fmtFloat(sz)}, new Dilation(${fmtFloat(cube.inflate)}))`;
      if (cube.mirror) chain += '.mirrored(false)';
      segs.push(chain);
      cubeCount++;
    }
    return segs.join('');
  };

  const hasRotation = (rot: [number, number, number]): boolean =>
    Math.abs(rot[0]) > 1e-4 || Math.abs(rot[1]) > 1e-4 || Math.abs(rot[2]) > 1e-4;

  const emitCubesOnParent = (
    cubes: NormalizedCube[],
    parentVar: string,
    parentOrigin: [number, number, number],
    isRootLevel: boolean
  ) => {
    const plain: NormalizedCube[] = [];
    const rotated: NormalizedCube[] = [];
    for (const c of cubes) {
      if (hasRotation(c.rotation)) rotated.push(c);
      else plain.push(c);
    }

    if (plain.length > 0 && isRootLevel) {
      const varName = uniqueVar('bb_main', 'bb_main');
      const builderExpr = emitCubeChain(plain, [0, 0, 0]);
      lines.push(
        `        ModelPartData ${varName} = ${parentVar}.addChild("${varName}", ${builderExpr}, ModelTransform.pivot(0.0F, 24.0F, 0.0F));`
      );
      boneCount++;
    }

    for (const c of rotated) {
      const rVar = uniqueVar(isRootLevel ? c.name || 'cube_r' : `${parentVar}_r`, 'cube_r');
      const px = c.origin[0] - parentOrigin[0];
      const py = isRootLevel ? 24 - c.origin[1] : -(c.origin[1] - parentOrigin[1]);
      const pz = c.origin[2] - parentOrigin[2];
      const builderExpr = emitCubeChain([c], c.origin);
      lines.push(
        `        ModelPartData ${rVar} = ${parentVar}.addChild("${rVar}", ${builderExpr}, ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(-degToRad(c.rotation[0]))}, ${fmtFloat(degToRad(c.rotation[1]))}, ${fmtFloat(-degToRad(c.rotation[2]))}));`
      );
      boneCount++;
    }
  };

  const emitGroup = (
    group: NormalizedGroup,
    parentVar: string,
    parentOrigin: [number, number, number]
  ) => {
    const varName = uniqueVar(group.name, 'bone');
    const boneLabel = String(group.name || varName).replace(/"/g, '');
    const px = group.origin[0] - parentOrigin[0];
    const py =
      parentVar === 'modelPartData' ? 24 - group.origin[1] : -(group.origin[1] - parentOrigin[1]);
    const pz = group.origin[2] - parentOrigin[2];

    const rx = -degToRad(group.rotation[0]);
    const ry = degToRad(group.rotation[1]);
    const rz = -degToRad(group.rotation[2]);

    const plain = group.cubes.filter((c) => !hasRotation(c.rotation));
    const rotated = group.cubes.filter((c) => hasRotation(c.rotation));

    const builderExpr = emitCubeChain(plain, group.origin);
    const rotatedGroup = Math.abs(rx) > 1e-5 || Math.abs(ry) > 1e-5 || Math.abs(rz) > 1e-5;
    const transformExpr = rotatedGroup
      ? `ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(rx)}, ${fmtFloat(ry)}, ${fmtFloat(rz)})`
      : `ModelTransform.pivot(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)})`;

    lines.push(
      `        ModelPartData ${varName} = ${parentVar}.addChild("${boneLabel}", ${builderExpr}, ${transformExpr});`
    );
    boneCount++;

    emitCubesOnParent(rotated, varName, group.origin, false);
    for (const child of group.children) {
      emitGroup(child, varName, group.origin);
    }
  };

  emitCubesOnParent(rootCubes, 'modelPartData', [0, 0, 0], true);
  for (const grp of rootGroups) {
    emitGroup(grp, 'modelPartData', [0, 0, 0]);
  }

  const javaSource = [
    `// Converted from Blockbench ${formatLabel} by Ember Client`,
    `public class ${className} {`,
    `    public static TexturedModelData getTexturedModelData() {`,
    `        ModelData modelData = new ModelData();`,
    `        ModelPartData modelPartData = modelData.getRoot();`,
    ...lines,
    `        return TexturedModelData.of(modelData, ${texW}, ${texH});`,
    `    }`,
    `}`,
    '',
  ].join('\n');

  return { javaSource, boneCount, cubeCount };
}

/**
 * Converts a Blockbench `.bbmodel` (Generic Model `free`, Modded Entity `modded_entity`,
 * Java Block/Item `java_block`, Bedrock, etc.) OR Minecraft Block/Item `.json` into an
 * Ember-compatible Java EntityModel (`.java`) plus ALL embedded textures and keyframe animations.
 */
export function convertBbmodelToJavaModel(
  rawJsonText: string,
  sourceFileName = 'model.bbmodel'
): BbmodelConversionResult {
  let parsed: RawBbProject;
  try {
    parsed = JSON.parse(rawJsonText) as RawBbProject;
  } catch (err) {
    throw new Error(
      `Invalid Blockbench JSON (${err instanceof Error ? err.message : 'parse error'}).`
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Blockbench file does not contain a valid JSON object.');
  }

  const warnings: string[] = [];
  const isJavaBlockJson =
    !parsed.meta && Array.isArray(parsed.elements) && !Array.isArray(parsed.outliner);
  const sourceFormatId = isJavaBlockJson
    ? 'java_block'
    : String(parsed.meta?.model_format || 'free')
        .trim()
        .toLowerCase();
  const sourceFormatLabel = getBlockbenchFormatLabel(sourceFormatId);

  const projectBoxUv =
    typeof parsed.meta?.box_uv === 'boolean'
      ? parsed.meta.box_uv
      : sourceFormatId === 'modded_entity' ||
        sourceFormatId === 'bedrock' ||
        sourceFormatId === 'bedrock_old';

  const centerBlockSpace = sourceFormatId === 'java_block';

  // Extract ALL embedded PNG textures (supports multi-texture Generic Models!)
  const textures: CosmeticModelTexture[] = [];
  const texLookupByKey = new Map<string, number>();
  let primaryTexMeta: RawBbTexture | null = null;

  if (Array.isArray(parsed.textures) && parsed.textures.length > 0) {
    for (let rawIdx = 0; rawIdx < parsed.textures.length; rawIdx++) {
      const t = parsed.textures[rawIdx];
      if (!t || typeof t !== 'object') continue;
      if (typeof t.source !== 'string' || !/^data:image\/png;base64,/i.test(t.source)) continue;

      const outIdx = textures.length;
      const rawName = String(t.name || `texture_${outIdx}.png`).trim();
      const fileName = rawName.toLowerCase().endsWith('.png') ? rawName : `${rawName}.png`;
      const w = Number(t.width) || undefined;
      const h = Number(t.height) || undefined;
      const uvW =
        sourceFormatId === 'free'
          ? Number(t.uv_width) || w || Number(parsed.resolution?.width) || 64
          : Number(t.uv_width) || Number(parsed.resolution?.width) || w || 64;
      const uvH =
        sourceFormatId === 'free'
          ? Number(t.uv_height) || h || Number(parsed.resolution?.height) || 64
          : Number(t.uv_height) || Number(parsed.resolution?.height) || h || 64;

      textures.push({
        index: outIdx,
        name: fileName,
        dataUrl: t.source,
        width: w,
        height: h,
        uvWidth: Math.max(1, Math.min(2048, Math.round(uvW))),
        uvHeight: Math.max(1, Math.min(2048, Math.round(uvH))),
      });

      texLookupByKey.set(String(rawIdx), outIdx);
      if (t.id !== undefined && t.id !== null) texLookupByKey.set(String(t.id), outIdx);
      if (t.uuid) texLookupByKey.set(String(t.uuid), outIdx);
      if (!primaryTexMeta) primaryTexMeta = t;
    }
  }

  const textureDataUrl = textures[0]?.dataUrl ?? null;
  const textureFileName = textures[0]?.name ?? null;

  // Determine primary UV dimensions accurately for Generic Model (per-texture UV) & Modded Entity
  let textureWidth = textures[0]?.uvWidth ?? (Number(parsed.resolution?.width) || 0);
  let textureHeight = textures[0]?.uvHeight ?? (Number(parsed.resolution?.height) || 0);
  const texUvW = Number(primaryTexMeta?.uv_width) || Number(primaryTexMeta?.width) || 0;
  const texUvH = Number(primaryTexMeta?.uv_height) || Number(primaryTexMeta?.height) || 0;

  if (textureWidth <= 0) textureWidth = texUvW || (isJavaBlockJson ? 16 : 64);
  if (textureHeight <= 0) textureHeight = texUvH || (isJavaBlockJson ? 16 : 64);
  textureWidth = Math.max(1, Math.min(2048, Math.round(textureWidth)));
  textureHeight = Math.max(1, Math.min(2048, Math.round(textureHeight)));

  // Index all elements (cubes + Generic Model meshes) by UUID
  const elements = Array.isArray(parsed.elements) ? parsed.elements : [];
  const normalizedByUuid = new Map<string, NormalizedCube>();
  const allNormalized: NormalizedCube[] = [];
  let convertedMeshCount = 0;

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!el || typeof el !== 'object' || el.export === false) continue;

    let norm: NormalizedCube | null = null;
    if (el.type === 'mesh' || (!Array.isArray(el.from) && el.vertices)) {
      norm = normalizeMeshElement(el, texLookupByKey, textures.length);
      if (norm) convertedMeshCount++;
    } else {
      norm = normalizeCubeElement(
        el,
        projectBoxUv,
        centerBlockSpace,
        texLookupByKey,
        textures.length
      );
    }

    if (norm) {
      allNormalized.push(norm);
      if (typeof el.uuid === 'string' && el.uuid) {
        normalizedByUuid.set(el.uuid, norm);
      }
    }
  }

  if (convertedMeshCount > 0) {
    warnings.push(
      `${convertedMeshCount} Generic Model mesh${convertedMeshCount === 1 ? '' : 'es'} converted to cuboid bounds for Minecraft Java rendering.`
    );
  }

  // Index Blockbench 5.0+ top-level `groups` array by UUID
  const groupMetaByUuid = new Map<string, RawBbGroup>();
  const groupNameByUuid = new Map<string, string>();
  if (Array.isArray(parsed.groups)) {
    for (const g of parsed.groups) {
      if (g && typeof g === 'object' && typeof g.uuid === 'string') {
        groupMetaByUuid.set(g.uuid, g);
        if (g.name) groupNameByUuid.set(g.uuid, String(g.name));
      }
    }
  }

  const rootCubes: NormalizedCube[] = [];
  const rootGroups: NormalizedGroup[] = [];
  const placedUuids = new Set<string>();

  const buildGroup = (node: RawBbGroup): NormalizedGroup | null => {
    const meta = (node.uuid ? groupMetaByUuid.get(node.uuid) : undefined) ?? node;
    if (node.export === false || meta.export === false) return null;

    const grpName = String(meta.name || node.name || 'bone');
    if (node.uuid && !groupNameByUuid.has(node.uuid)) {
      groupNameByUuid.set(node.uuid, grpName);
    }

    const grp: NormalizedGroup = {
      name: grpName,
      origin: num3(meta.origin ?? node.origin),
      rotation: num3(meta.rotation ?? node.rotation),
      cubes: [],
      children: [],
    };

    for (const child of node.children ?? []) {
      if (typeof child === 'string') {
        const c = normalizedByUuid.get(child);
        if (c && !placedUuids.has(child)) {
          grp.cubes.push(c);
          placedUuids.add(child);
        }
      } else if (child && typeof child === 'object') {
        const childGrp = buildGroup(child);
        if (childGrp) grp.children.push(childGrp);
      }
    }
    return grp;
  };

  if (Array.isArray(parsed.outliner) && parsed.outliner.length > 0) {
    for (const entry of parsed.outliner) {
      if (typeof entry === 'string') {
        const c = normalizedByUuid.get(entry);
        if (c && !placedUuids.has(entry)) {
          rootCubes.push(c);
          placedUuids.add(entry);
        }
      } else if (entry && typeof entry === 'object') {
        const grp = buildGroup(entry);
        if (grp) rootGroups.push(grp);
      }
    }
  }

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!el || typeof el !== 'object') continue;
    if (typeof el.uuid === 'string' && el.uuid && !placedUuids.has(el.uuid)) {
      const c = normalizedByUuid.get(el.uuid);
      if (c) {
        rootCubes.push(c);
        placedUuids.add(el.uuid);
      }
    }
  }
  if (rootCubes.length === 0 && rootGroups.length === 0 && allNormalized.length > 0) {
    rootCubes.push(...allNormalized);
  }

  const animations = extractAnimations(parsed.animations, groupNameByUuid);

  const baseFileTitle = sourceFileName.replace(/\.(bbmodel|json)$/i, '');
  const isUuidLike = (s: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.trim());
  const rawName =
    (typeof parsed.name === 'string' && parsed.name.trim() && !isUuidLike(parsed.name)
      ? parsed.name.trim()
      : '') ||
    (typeof parsed.model_identifier === 'string' && parsed.model_identifier.trim()
      ? parsed.model_identifier.trim()
      : '') ||
    baseFileTitle ||
    'Ember Model';

  const className = toPascalCase(rawName, 'EmberGenericModel');
  const javaFileName = `${className}.java`;
  const { javaSource, boneCount, cubeCount } = generateJavaModelSource(
    className,
    textureWidth,
    textureHeight,
    rootCubes,
    rootGroups,
    sourceFormatLabel
  );

  return {
    name: rawName,
    className,
    javaFileName,
    javaSource,
    sourceFormatId,
    sourceFormatLabel,
    boxUv: projectBoxUv,
    textureWidth,
    textureHeight,
    textureDataUrl,
    textureFileName,
    textures,
    animations,
    boneCount,
    cubeCount,
    convertedMeshCount,
    warnings,
  };
}
