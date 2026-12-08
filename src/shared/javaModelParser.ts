export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ParsedFaceUvRect {
  x: number;
  y: number;
  w: number;
  h: number;
  textureIndex?: number;
  rotation?: number; // 0 | 90 | 180 | 270
}

export type ParsedFaceSide = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface ParsedJavaCube {
  origin: [number, number, number];
  size: [number, number, number];
  uv: [number, number];
  inflate: number;
  mirror: boolean;
  faceUvs?: Partial<Record<ParsedFaceSide, ParsedFaceUvRect>>;
}

export interface ParsedJavaBone {
  id: string;
  varName: string;
  parentVar: string | null;
  pivot: [number, number, number];
  rotation: [number, number, number];
  cubes: ParsedJavaCube[];
}

export interface ParsedJavaModel {
  className: string;
  textureWidth: number;
  textureHeight: number;
  bones: ParsedJavaBone[];
  totalCubes: number;
}

/**
 * Pure, script-free recursive-descent arithmetic parser for numeric Java expressions
 * like "-4.0F", "1.5708F", "(float) Math.PI / 2", "0.0D", "-0.7854F", "(float) -Math.PI".
 * Never invokes eval() or Function().
 */
function evaluateArithmeticExpr(expr: string): number {
  let pos = 0;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch === '+') {
        pos++;
        left += parseTerm();
      } else if (ch === '-') {
        pos++;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch === '*') {
        pos++;
        left *= parseUnary();
      } else if (ch === '/') {
        pos++;
        const denom = parseUnary();
        left = denom !== 0 ? left / denom : 0;
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (expr[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (expr[pos] === ')') pos++;
      return val;
    }
    const start = pos;
    while (pos < expr.length && /[0-9.]/.test(expr[pos])) pos++;
    if (pos < expr.length && (expr[pos] === 'e' || expr[pos] === 'E')) {
      pos++;
      if (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) pos++;
      while (pos < expr.length && /[0-9]/.test(expr[pos])) pos++;
    }
    const slice = expr.slice(start, pos);
    const num = parseFloat(slice);
    return Number.isFinite(num) ? num : 0;
  };

  const result = parseExpr();
  return Number.isFinite(result) ? result : 0;
}

function evalJavaNumber(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/\(float\)|\(double\)|\(int\)/gi, '')
    .replace(/Math\.PI/g, String(Math.PI))
    .replace(/Mth\.PI/g, String(Math.PI))
    .replace(/Mth\.DEG_TO_RAD/g, String(Math.PI / 180))
    .replace(/([0-9.])([fFdDlL])\b/g, '$1')
    .replace(/\s+/g, '');

  if (!cleaned) return 0;
  if (/^[+-]?\d*\.?\d+(?:e[+-]?\d+)?$/i.test(cleaned)) {
    return parseFloat(cleaned) || 0;
  }
  if (/^[0-9.+\-*/()eE]+$/.test(cleaned)) {
    return evaluateArithmeticExpr(cleaned);
  }
  const fallback = parseFloat(cleaned);
  return Number.isFinite(fallback) ? fallback : 0;
}

function splitJavaArgs(argText: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = '';
  let inString = false;
  let inBlockComment = false;
  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    const next = argText[i + 1];
    if (!inString && !inBlockComment && ch === '/' && next === '*') {
      inBlockComment = true;
      current += '/*';
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        current += '*/';
        i++;
        continue;
      }
      current += ch;
      continue;
    }
    if (ch === '"' && argText[i - 1] !== '\\') {
      inString = !inString;
      current += ch;
      continue;
    }
    if (!inString) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

function findMatchingParen(src: string, openIdx: number): number {
  let depth = 0;
  let inString = false;
  let inBlockComment = false;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (!inString && !inBlockComment && ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (ch === '"' && src[i - 1] !== '\\') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function stripJavaComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (block) => (block.startsWith('/*@ember_fuv') ? block : ''))
    .replace(/\/\/[^\n]*/g, '');
}

function toFaceUvRect(
  side: ParsedFaceSide,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  textureIndex?: number,
  rotation?: number
): ParsedFaceUvRect {
  // Align Blockbench per-face UV coordinates with CapePreview3D's quad vertex order:
  // - Side faces (north/south/west/east): p0 is right edge (u1), p1 is left edge (u0)
  // - Cap faces (up/down): p0 is bottom edge (v1), p3 is top edge (v0)
  if (side === 'top' || side === 'bottom') {
    return { x: u0, y: v1, w: u1 - u0, h: v0 - v1, textureIndex, rotation };
  }
  return { x: u1, y: v0, w: u0 - u1, h: v1 - v0, textureIndex, rotation };
}

function parseEmberFaceUvsComment(payload: string): Partial<Record<ParsedFaceSide, ParsedFaceUvRect>> | undefined {
  const trimmed = payload.trim();
  if (!trimmed) return undefined;

  const result: Partial<Record<ParsedFaceSide, ParsedFaceUvRect>> = {};
  let count = 0;

  // Compact comma/quote-free format: "t=1 n=0:0:8:2^90@1 s=8:0:16:2 e=... w=... u=... d=..."
  if (!trimmed.startsWith('{')) {
    const defaultTexMatch = trimmed.match(/\bt=(\d+)\b/);
    const defaultTex = defaultTexMatch ? parseInt(defaultTexMatch[1], 10) : 0;

    const shortToSide: Record<string, ParsedFaceSide> = {
      n: 'front',
      s: 'back',
      w: 'left',
      e: 'right',
      u: 'top',
      d: 'bottom',
    };
    const tokenRe =
      /\b([nsweud])=(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)(?:\^(\d+))?(?:@(\d+))?/g;
    let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(trimmed)) !== null) {
      const side = shortToSide[tm[1]];
      const u0 = Number(tm[2]);
      const v0 = Number(tm[3]);
      const u1 = Number(tm[4]);
      const v1 = Number(tm[5]);
      const rot = tm[6] !== undefined ? parseInt(tm[6], 10) : 0;
      const texIdx = tm[7] !== undefined ? parseInt(tm[7], 10) : defaultTex;
      if (side && Number.isFinite(u0) && Number.isFinite(v0) && Number.isFinite(u1) && Number.isFinite(v1)) {
        result[side] = toFaceUvRect(side, u0, v0, u1, v1, texIdx, rot || undefined);
        count++;
      }
    }
    return count > 0 ? result : undefined;
  }

  // Fallback JSON format
  try {
    const raw = JSON.parse(trimmed) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return undefined;
    const mapping: Array<[string, ParsedFaceSide]> = [
      ['north', 'front'],
      ['south', 'back'],
      ['west', 'left'],
      ['east', 'right'],
      ['up', 'top'],
      ['down', 'bottom'],
    ];
    for (const [bbKey, side] of mapping) {
      const arr = raw[bbKey];
      if (!Array.isArray(arr) || arr.length < 4) continue;
      const u0 = Number(arr[0]);
      const v0 = Number(arr[1]);
      const u1 = Number(arr[2]);
      const v1 = Number(arr[3]);
      if (Number.isFinite(u0) && Number.isFinite(v0) && Number.isFinite(u1) && Number.isFinite(v1)) {
        result[side] = toFaceUvRect(side, u0, v0, u1, v1, 0);
        count++;
      }
    }
    return count > 0 ? result : undefined;
  } catch {
    return undefined;
  }
}

function parseBuilderCubes(expr: string): ParsedJavaCube[] {
  const cubes: ParsedJavaCube[] = [];
  let curU = 0;
  let curV = 0;
  let curMirror = false;
  let pendingFaceUvs: Partial<Record<ParsedFaceSide, ParsedFaceUvRect>> | undefined;

  const callRegex = /\/\*@ember_fuv([\s\S]*?)\*\/|\.(uv|texOffs|mirrored|mirror|cuboid|addBox)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = callRegex.exec(expr)) !== null) {
    if (match[1] !== undefined) {
      pendingFaceUvs = parseEmberFaceUvsComment(match[1]);
      continue;
    }
    const fn = match[2];
    const openIdx = match.index + match[0].length - 1;
    const closeIdx = findMatchingParen(expr, openIdx);
    if (closeIdx < 0) continue;
    const argsStr = expr.slice(openIdx + 1, closeIdx);
    const args = splitJavaArgs(argsStr);

    if (fn === 'uv' || fn === 'texOffs') {
      if (args.length >= 2) {
        curU = evalJavaNumber(args[0]);
        curV = evalJavaNumber(args[1]);
      }
    } else if (fn === 'mirrored' || fn === 'mirror') {
      curMirror = args.length === 0 ? true : args[0].toLowerCase() !== 'false';
    } else if (fn === 'cuboid' || fn === 'addBox') {
      let offset = 0;
      if (args[0]?.startsWith('"')) offset = 1;
      if (args.length >= offset + 6) {
        const ox = evalJavaNumber(args[offset]);
        const oy = evalJavaNumber(args[offset + 1]);
        const oz = evalJavaNumber(args[offset + 2]);
        const sx = evalJavaNumber(args[offset + 3]);
        const sy = evalJavaNumber(args[offset + 4]);
        const sz = evalJavaNumber(args[offset + 5]);

        let inflate = 0;
        let mirror = curMirror;
        for (let i = offset + 6; i < args.length; i++) {
          const a = args[i];
          const dilMatch = a.match(/(?:Dilation|CubeDeformation)\s*\(\s*([^)]+)\)/);
          if (dilMatch) {
            const dArgs = splitJavaArgs(dilMatch[1]);
            inflate = evalJavaNumber(dArgs[0] || '0');
          } else if (a === 'true' || a === 'false') {
            mirror = a === 'true';
          } else if (/^[+-]?\d/.test(a)) {
            inflate = evalJavaNumber(a);
          }
        }

        if (sx !== 0 || sy !== 0 || sz !== 0) {
          cubes.push({
            origin: [ox, oy, oz],
            size: [Math.abs(sx), Math.abs(sy), Math.abs(sz)],
            uv: [curU, curV],
            inflate,
            mirror,
            faceUvs: pendingFaceUvs,
          });
        }
        pendingFaceUvs = undefined;
      }
    }
    callRegex.lastIndex = closeIdx + 1;
  }

  return cubes;
}

function parseTransformPose(expr: string): {
  pivot: [number, number, number];
  rotation: [number, number, number];
} {
  const pivot: [number, number, number] = [0, 0, 0];
  const rotation: [number, number, number] = [0, 0, 0];

  const fnMatch = expr.match(
    /(?:ModelTransform|PartPose)\.(of|pivot|origin|rotation|offsetAndRotation|offset)\s*\(/
  );
  if (!fnMatch || fnMatch.index === undefined) {
    return { pivot, rotation };
  }
  const fn = fnMatch[1];
  const openIdx = fnMatch.index + fnMatch[0].length - 1;
  const closeIdx = findMatchingParen(expr, openIdx);
  if (closeIdx < 0) return { pivot, rotation };

  const args = splitJavaArgs(expr.slice(openIdx + 1, closeIdx));
  if ((fn === 'of' || fn === 'offsetAndRotation') && args.length >= 6) {
    pivot[0] = evalJavaNumber(args[0]);
    pivot[1] = evalJavaNumber(args[1]);
    pivot[2] = evalJavaNumber(args[2]);
    rotation[0] = evalJavaNumber(args[3]);
    rotation[1] = evalJavaNumber(args[4]);
    rotation[2] = evalJavaNumber(args[5]);
  } else if ((fn === 'of' || fn === 'pivot' || fn === 'origin' || fn === 'offset') && args.length >= 3) {
    pivot[0] = evalJavaNumber(args[0]);
    pivot[1] = evalJavaNumber(args[1]);
    pivot[2] = evalJavaNumber(args[2]);
  } else if (fn === 'rotation' && args.length >= 3) {
    rotation[0] = evalJavaNumber(args[0]);
    rotation[1] = evalJavaNumber(args[1]);
    rotation[2] = evalJavaNumber(args[2]);
  }

  return { pivot, rotation };
}

/**
 * Parses Blockbench / Minecraft EntityModel `.java` source code into 3D bones & cuboids.
 * Supports:
 * - Fabric / Yarn (`addChild`, `ModelPartBuilder`, `ModelTransform`)
 * - Mojang / Forge / NeoForge (`addOrReplaceChild`, `CubeListBuilder`, `PartPose`)
 * - Legacy Forge / MCP 1.8–1.16 (`ModelRenderer`, `setRotationPoint`, `setTextureOffset`, `addBox`, `ModelBox`)
 */
export function parseJavaModelGeometry(source: string): ParsedJavaModel {
  const clean = stripJavaComments(source);
  const className = clean.match(/\bclass\s+([A-Za-z0-9_]+)/)?.[1] ?? 'CustomModel';

  let textureWidth = 64;
  let textureHeight = 64;
  const texFnMatch =
    clean.match(/TexturedModelData\.of\s*\([^,]+,\s*(\d+)\s*,\s*(\d+)\s*\)/) ??
    clean.match(/LayerDefinition\.create\s*\([^,]+,\s*(\d+)\s*,\s*(\d+)\s*\)/);
  if (texFnMatch) {
    textureWidth = parseInt(texFnMatch[1], 10) || 64;
    textureHeight = parseInt(texFnMatch[2], 10) || 64;
  } else {
    const wMatch = clean.match(/\b(?:textureWidth|texWidth)\s*=\s*(\d+)/);
    const hMatch = clean.match(/\b(?:textureHeight|texHeight)\s*=\s*(\d+)/);
    if (wMatch) textureWidth = parseInt(wMatch[1], 10) || 64;
    if (hMatch) textureHeight = parseInt(hMatch[1], 10) || 64;
  }

  const bones: ParsedJavaBone[] = [];

  // Pass 1: Modern Fabric/Mojang/Forge (`parent.addChild(...)` / `parent.addOrReplaceChild(...)`)
  const addChildRegex =
    /(?:(?:(?:ModelPartData|PartDefinition|var)\s+)?([A-Za-z0-9_]+)\s*=\s*)?([A-Za-z0-9_]+)\.(addChild|addOrReplaceChild)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = addChildRegex.exec(clean)) !== null) {
    const assignedVar = m[1] || '';
    const parentVar = m[2];
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findMatchingParen(clean, openIdx);
    if (closeIdx < 0) continue;

    const callArgs = splitJavaArgs(clean.slice(openIdx + 1, closeIdx));
    if (callArgs.length >= 3 && callArgs[0].startsWith('"')) {
      const boneName = callArgs[0].slice(1, -1);
      const cubes = parseBuilderCubes(callArgs[1]);
      const { pivot, rotation } = parseTransformPose(callArgs[2]);
      bones.push({
        id: boneName,
        varName: assignedVar || boneName,
        parentVar,
        pivot,
        rotation,
        cubes,
      });
    }
    addChildRegex.lastIndex = closeIdx + 1;
  }

  // Pass 2: Legacy ModelRenderer / ModelBox (1.8 – 1.16 Blockbench Java exports)
  if (bones.length === 0) {
    const legacyMap = new Map<string, ParsedJavaBone>();
    const ensureBone = (varName: string): ParsedJavaBone => {
      let b = legacyMap.get(varName);
      if (!b) {
        b = {
          id: varName,
          varName,
          parentVar: null,
          pivot: [0, 0, 0],
          rotation: [0, 0, 0],
          cubes: [],
        };
        legacyMap.set(varName, b);
      }
      return b;
    };

    const initRegex = /([A-Za-z0-9_]+)\s*=\s*new\s+(?:ModelRenderer|ModelPart)\s*\(([^)]*)\)/g;
    const defaultUvByVar = new Map<string, [number, number]>();
    while ((m = initRegex.exec(clean)) !== null) {
      const varName = m[1];
      ensureBone(varName);
      const args = splitJavaArgs(m[2]);
      if (args.length >= 3) {
        defaultUvByVar.set(varName, [evalJavaNumber(args[1]), evalJavaNumber(args[2])]);
      }
    }

    const pivotRegex = /([A-Za-z0-9_]+)\.setRotationPoint\s*\(([^)]+)\)/g;
    while ((m = pivotRegex.exec(clean)) !== null) {
      const b = ensureBone(m[1]);
      const args = splitJavaArgs(m[2]);
      if (args.length >= 3) {
        b.pivot = [evalJavaNumber(args[0]), evalJavaNumber(args[1]), evalJavaNumber(args[2])];
      }
    }

    const rotHelperRegex = /setRotationAngle\s*\(\s*([A-Za-z0-9_]+)\s*,([^)]+)\)/g;
    while ((m = rotHelperRegex.exec(clean)) !== null) {
      const b = ensureBone(m[1]);
      const args = splitJavaArgs(m[2]);
      if (args.length >= 3) {
        b.rotation = [evalJavaNumber(args[0]), evalJavaNumber(args[1]), evalJavaNumber(args[2])];
      }
    }

    const axisRegex = /([A-Za-z0-9_]+)\.rotateAngle([XYZ])\s*=\s*([^;]+);/g;
    while ((m = axisRegex.exec(clean)) !== null) {
      const b = ensureBone(m[1]);
      const idx = m[2] === 'X' ? 0 : m[2] === 'Y' ? 1 : 2;
      b.rotation[idx] = evalJavaNumber(m[3]);
    }

    const parentRegex = /([A-Za-z0-9_]+)\.addChild\s*\(\s*([A-Za-z0-9_]+)\s*\)/g;
    while ((m = parentRegex.exec(clean)) !== null) {
      const child = ensureBone(m[2]);
      child.parentVar = m[1];
    }

    const texAddRegex =
      /([A-Za-z0-9_]+)\.setTextureOffset\s*\(\s*([^,]+),\s*([^)]+)\)\s*\.addBox\s*\(([^)]+)\)/g;
    while ((m = texAddRegex.exec(clean)) !== null) {
      const b = ensureBone(m[1]);
      const u = evalJavaNumber(m[2]);
      const v = evalJavaNumber(m[3]);
      const args = splitJavaArgs(m[4]);
      if (args.length >= 6) {
        b.cubes.push({
          origin: [evalJavaNumber(args[0]), evalJavaNumber(args[1]), evalJavaNumber(args[2])],
          size: [
            Math.abs(evalJavaNumber(args[3])),
            Math.abs(evalJavaNumber(args[4])),
            Math.abs(evalJavaNumber(args[5])),
          ],
          uv: [u, v],
          inflate: args[6] ? evalJavaNumber(args[6]) : 0,
          mirror: args[7]?.toLowerCase() === 'true',
        });
      }
    }

    const modelBoxRegex =
      /([A-Za-z0-9_]+)\.cubeList\.add\s*\(\s*new\s+ModelBox\s*\(([^)]+)\)\s*\)/g;
    while ((m = modelBoxRegex.exec(clean)) !== null) {
      const b = ensureBone(m[1]);
      const args = splitJavaArgs(m[2]);
      if (args.length >= 9) {
        b.cubes.push({
          origin: [evalJavaNumber(args[3]), evalJavaNumber(args[4]), evalJavaNumber(args[5])],
          size: [
            Math.abs(evalJavaNumber(args[6])),
            Math.abs(evalJavaNumber(args[7])),
            Math.abs(evalJavaNumber(args[8])),
          ],
          uv: [evalJavaNumber(args[1]), evalJavaNumber(args[2])],
          inflate: args[9] ? evalJavaNumber(args[9]) : 0,
          mirror: args[10]?.toLowerCase() === 'true',
        });
      }
    }

    const varAddBoxRegex = /\b([A-Za-z0-9_]+)\.addBox\s*\(([^)]+)\)/g;
    while ((m = varAddBoxRegex.exec(clean)) !== null) {
      const varName = m[1];
      if (!legacyMap.has(varName)) continue;
      const b = legacyMap.get(varName)!;
      const args = splitJavaArgs(m[2]);
      const uv = defaultUvByVar.get(varName) ?? [0, 0];
      if (args.length >= 6) {
        b.cubes.push({
          origin: [evalJavaNumber(args[0]), evalJavaNumber(args[1]), evalJavaNumber(args[2])],
          size: [
            Math.abs(evalJavaNumber(args[3])),
            Math.abs(evalJavaNumber(args[4])),
            Math.abs(evalJavaNumber(args[5])),
          ],
          uv,
          inflate: args[6] ? evalJavaNumber(args[6]) : 0,
          mirror: args[7]?.toLowerCase() === 'true',
        });
      }
    }

    for (const b of legacyMap.values()) {
      bones.push(b);
    }
  }

  const totalCubes = bones.reduce((sum, b) => sum + b.cubes.length, 0);
  return {
    className,
    textureWidth,
    textureHeight,
    bones,
    totalCubes,
  };
}
