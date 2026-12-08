can /**
 * Ember Client Cosmetics — Blockbench Plugin
 *
 * Exports validated, versioned `.embercosmetic.zip` packages for Ember Client's
 * Owner Studio Model Library and supports direct localhost transfer when Ember
 * Client's Owner Studio is unlocked.
 *
 * Install in Blockbench:
 *   File -> Plugins -> Load Plugin from File -> select `ember_cosmetics.js`
 */
  (function () {
    const PLUGIN_ID = 'ember_cosmetics';
    const PLUGIN_VERSION = '1.2.0';
    const SCHEMA_VERSION = 1;
    const BRIDGE_BASE_URL = 'http://127.0.0.1:47821';
    const STORAGE_KEY_TOKEN = 'ember_cosmetics_bridge_token';

    const COSMETIC_TYPES = {
      wings: 'Wings',
      hat: 'Hat',
      cape: 'Cape',
      cloak: 'Cloak',
      aura: 'Aura',
      badge: 'Badge',
    };

    const RIG_ANCHORS = {
      back: 'Back / Wings',
      head: 'Head / Hat',
      body: 'Body / Torso',
      right_arm: 'Right Arm (Swings)',
      left_arm: 'Left Arm (Swings)',
      right_leg: 'Right Leg (Swings)',
      left_leg: 'Left Leg (Swings)',
      feet: 'Feet / Ground',
    };

    let emberActions = [];
    let emberMenuBarEntry = null;

    function sanitizeJavaIdentifier(raw, fallback) {
      const cleaned = String(raw || '')
        .replace(/[^a-zA-Z0-9_]/g, '_')
        .replace(/^_+/, '');
      if (!cleaned) return fallback;
      return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
    }

    function toPascalCase(raw, fallback) {
      const parts = String(raw || '')
        .replace(/[^a-zA-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (parts.length === 0) return fallback;
      const joined = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
      return /^[0-9]/.test(joined) ? `Ember${joined}` : joined;
    }

    function toSlug(raw, fallback) {
      const slug = String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return slug || fallback;
    }

    function fmtFloat(n) {
      const v = Number.isFinite(n) ? Number(n) : 0;
      const rounded = Math.abs(v) < 1e-5 ? 0 : Number(v.toFixed(4));
      return `${rounded}F`;
    }

    function degToRad(deg) {
      return (Number(deg) || 0) * (Math.PI / 180);
    }

    function defaultAnchorForType(cosmeticType) {
      if (cosmeticType === 'hat') return 'head';
      if (cosmeticType === 'wings' || cosmeticType === 'cloak' || cosmeticType === 'cape') return 'back';
      if (cosmeticType === 'aura') return 'feet';
      return 'body';
    }

    function getFormatMeta() {
      const id = typeof Format !== 'undefined' && Format ? String(Format.id || 'free') : 'free';
      const labels = {
        free: 'Generic Model',
        modded_entity: 'Modded Entity',
        java_block: 'Java Block/Item',
        bedrock: 'Bedrock Entity',
        bedrock_old: 'Bedrock Entity (Legacy)',
        optifine_entity: 'OptiFine Entity',
      };
      const label = labels[id] || (typeof Format !== 'undefined' && Format && Format.name ? String(Format.name) : id);
      const perTextureUv = Boolean(typeof Format !== 'undefined' && Format && Format.per_texture_uv_size) || id === 'free';
      return { id, label, perTextureUv };
    }

    function getProjectUvDimensions(perTextureUv) {
      const textures = Array.isArray(Texture.all) ? Texture.all : [];
      const primaryTex = textures[0] || null;
      const texUvW = primaryTex ? Number(primaryTex.uv_width || primaryTex.width || 0) : 0;
      const texUvH = primaryTex ? Number(primaryTex.uv_height || primaryTex.height || 0) : 0;
      const projW = Number(Project.texture_width) || 0;
      const projH = Number(Project.texture_height) || 0;

      if (perTextureUv && texUvW > 0 && texUvH > 0) {
        return { texW: Math.round(texUvW), texH: Math.round(texUvH) };
      }
      return {
        texW: Math.round(projW || texUvW || 64),
        texH: Math.round(projH || texUvH || 64),
      };
    }

    function isMeshNode(node) {
      if (!node) return false;
      if (typeof Mesh !== 'undefined' && node instanceof Mesh) return true;
      return node.type === 'mesh' || (node.vertices && typeof node.vertices === 'object' && !Array.isArray(node.from));
    }

    function isCubeNode(node) {
      if (!node) return false;
      if (typeof Cube !== 'undefined' && node instanceof Cube) return true;
      return node.type === 'cube' || (Array.isArray(node.from) && Array.isArray(node.to));
    }

    function isGroupNode(node) {
      if (!node) return false;
      if (typeof Group !== 'undefined' && node instanceof Group) return true;
      return node.type === 'group' || Array.isArray(node.children);
    }

    function meshToProxyCube(mesh) {
      if (!mesh || mesh.export === false || !mesh.vertices || typeof mesh.vertices !== 'object') return null;
      const verts = Object.values(mesh.vertices).filter((v) => Array.isArray(v) && v.length >= 3);
      if (verts.length === 0) return null;

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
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

      const origin = Array.isArray(mesh.origin) ? mesh.origin.map((n) => Number(n) || 0) : [0, 0, 0];
      const rotation = Array.isArray(mesh.rotation) ? mesh.rotation.map((n) => Number(n) || 0) : [0, 0, 0];

      const minThick = 0.1;
      if (maxX - minX < minThick) { const m = (minX + maxX) / 2; minX = m - minThick / 2; maxX = m + minThick / 2; }
      if (maxY - minY < minThick) { const m = (minY + maxY) / 2; minY = m - minThick / 2; maxY = m + minThick / 2; }
      if (maxZ - minZ < minThick) { const m = (minZ + maxZ) / 2; minZ = m - minThick / 2; maxZ = m + minThick / 2; }

      let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
      if (mesh.faces && typeof mesh.faces === 'object') {
        for (const face of Object.values(mesh.faces)) {
          const uvMap = face && face.uv;
          if (!uvMap || typeof uvMap !== 'object' || Array.isArray(uvMap)) continue;
          for (const pair of Object.values(uvMap)) {
            if (!Array.isArray(pair) || pair.length < 2) continue;
            const u = Number(pair[0]), v = Number(pair[1]);
            if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
            if (u < minU) minU = u;
            if (v < minV) minV = v;
            if (u > maxU) maxU = u;
            if (v > maxV) maxV = v;
          }
        }
      }

      const hasUv = Number.isFinite(minU) && Number.isFinite(minV) && Number.isFinite(maxU) && Number.isFinite(maxV);
      const uvRect = hasUv ? [Number(minU.toFixed(3)), Number(minV.toFixed(3)), Number(maxU.toFixed(3)), Number(maxV.toFixed(3))] : null;

      return {
        name: mesh.name || 'mesh',
        from: [origin[0] + minX, origin[1] + minY, origin[2] + minZ],
        to: [origin[0] + maxX, origin[1] + maxY, origin[2] + maxZ],
        origin,
        rotation,
        inflate: 0,
        box_uv: false,
        mirror_uv: false,
        uv_offset: hasUv ? [Math.max(0, Math.round(minU)), Math.max(0, Math.round(minV))] : [0, 0],
        faces: uvRect
          ? {
            north: { uv: uvRect },
            south: { uv: uvRect },
            east: { uv: uvRect },
            west: { uv: uvRect },
            up: { uv: uvRect },
            down: { uv: uvRect },
          }
          : undefined,
        export: true,
      };
    }

    function buildTextureIndexLookup() {
      const textures = Array.isArray(Texture.all) ? Texture.all : [];
      const byKey = new Map();
      textures.forEach((tex, idx) => {
        if (!tex) return;
        byKey.set(String(idx), idx);
        if (tex.id !== undefined && tex.id !== null) byKey.set(String(tex.id), idx);
        if (tex.uuid) byKey.set(String(tex.uuid), idx);
      });
      return { textures, byKey };
    }

    function resolveFaceTexIndex(rawTex, byKey, total) {
      if (rawTex === null || rawTex === undefined) return 0;
      if (typeof rawTex === 'number' && Number.isFinite(rawTex)) {
        const idx = Math.max(0, Math.floor(rawTex));
        return total > 0 ? Math.min(idx, total - 1) : idx;
      }
      if (typeof rawTex === 'string') {
        const clean = rawTex.trim().replace(/^#/, '');
        if (byKey.has(clean)) return byKey.get(clean);
        const n = Number(clean);
        if (Number.isFinite(n) && n >= 0) {
          const idx = Math.floor(n);
          return total > 0 ? Math.min(idx, total - 1) : idx;
        }
      }
      return 0;
    }

    function extractCubeFaceUvs(cube, texByKey, totalTextures) {
      if (!cube || !cube.faces || typeof cube.faces !== 'object') return null;
      const dirs = ['north', 'south', 'east', 'west', 'up', 'down'];
      const out = {};
      let count = 0;
      for (const dir of dirs) {
        const f = cube.faces[dir];
        if (!f || !Array.isArray(f.uv) || f.uv.length < 4) continue;
        const u0 = Number(f.uv[0]), v0 = Number(f.uv[1]), u1 = Number(f.uv[2]), v1 = Number(f.uv[3]);
        if (Number.isFinite(u0) && Number.isFinite(v0) && Number.isFinite(u1) && Number.isFinite(v1)) {
          const rotRaw = Number(f.rotation) || 0;
          const rotNorm = (((Math.round(rotRaw / 90) * 90) % 360) + 360) % 360;
          out[dir] = {
            uv: [Number(u0.toFixed(3)), Number(v0.toFixed(3)), Number(u1.toFixed(3)), Number(v1.toFixed(3))],
            rotation: rotNorm !== 0 ? rotNorm : 0,
            textureIndex: resolveFaceTexIndex(f.texture, texByKey, totalTextures),
          };
          count++;
        }
      }
      return count > 0 ? out : null;
    }

    function formatEmberFaceUvsComment(faceUvs) {
      const keyMap = [
        ['north', 'n'],
        ['south', 's'],
        ['east', 'e'],
        ['west', 'w'],
        ['up', 'u'],
        ['down', 'd'],
      ];
      const entries = [];
      for (const [dir, shortKey] of keyMap) {
        if (faceUvs[dir]) entries.push({ shortKey, face: faceUvs[dir] });
      }
      if (!entries.length) return '';
      const firstTex = entries[0].face.textureIndex || 0;
      const allSame = entries.every((e) => (e.face.textureIndex || 0) === firstTex);
      const parts = [];
      if (allSame && firstTex > 0) parts.push(`t=${firstTex}`);
      for (const { shortKey, face } of entries) {
        let tok = `${shortKey}=${face.uv[0]}:${face.uv[1]}:${face.uv[2]}:${face.uv[3]}`;
        if (face.rotation) tok += `^${face.rotation}`;
        if (!allSame && face.textureIndex > 0) tok += `@${face.textureIndex}`;
        parts.push(tok);
      }
      return parts.length > 0 ? `/*@ember_fuv ${parts.join(' ')}*/` : '';
    }

    function extractProjectAnimations() {
      if (typeof Animation === 'undefined' || !Array.isArray(Animation.all) || Animation.all.length === 0) {
        return [];
      }
      const out = [];
      for (const anim of Animation.all) {
        if (!anim || !anim.animators) continue;
        const bones = [];
        let maxT = 0;
        for (const animator of Object.values(anim.animators)) {
          if (!animator || (animator.type && animator.type !== 'bone')) continue;
          const kfs = Array.isArray(animator.keyframes) ? animator.keyframes : [];
          if (!kfs.length) continue;
          const boneName = String(animator.name || (animator.group && animator.group.name) || '').trim();
          if (!boneName) continue;
          const rotation = [], position = [], scale = [];
          for (const kf of kfs) {
            const ch = String(kf.channel || '').toLowerCase();
            const dp = Array.isArray(kf.data_points) && kf.data_points[0] ? kf.data_points[0] : null;
            if (!dp) continue;
            const time = Math.max(0, Number(kf.time) || 0);
            if (time > maxT) maxT = time;
            const defVal = ch === 'scale' ? 1 : 0;
            const val = [
              Number.isFinite(Number(dp.x)) ? Number(dp.x) : defVal,
              Number.isFinite(Number(dp.y)) ? Number(dp.y) : defVal,
              Number.isFinite(Number(dp.z)) ? Number(dp.z) : defVal,
            ];
            const rawInterp = String(kf.interpolation || 'linear').toLowerCase();
            const interpolation =
              rawInterp === 'catmullrom' || rawInterp === 'smooth'
                ? 'catmullrom'
                : rawInterp === 'bezier'
                  ? 'bezier'
                  : rawInterp === 'step'
                    ? 'step'
                    : 'linear';
            const entry = { time, value: val, interpolation };
            if (ch === 'rotation') rotation.push(entry);
            else if (ch === 'position') position.push(entry);
            else if (ch === 'scale') scale.push(entry);
          }
          rotation.sort((a, b) => a.time - b.time);
          position.sort((a, b) => a.time - b.time);
          scale.sort((a, b) => a.time - b.time);
          if (rotation.length || position.length || scale.length) {
            bones.push({
              boneName,
              ...(rotation.length ? { rotation } : {}),
              ...(position.length ? { position } : {}),
              ...(scale.length ? { scale } : {}),
            });
          }
        }
        if (!bones.length) continue;
        const declaredLen = Number(anim.length) || 0;
        const loopRaw = String(anim.loop || 'loop').toLowerCase();
        out.push({
          name: String(anim.name || `Animation ${out.length + 1}`).trim(),
          length: Math.max(0.05, declaredLen > 0 ? declaredLen : maxT || 1),
          loop: loopRaw === 'once' ? 'once' : loopRaw === 'hold' ? 'hold' : 'loop',
          bones,
        });
      }
      return out;
    }

    /**
     * Validates the active Blockbench project (Generic Model, Modded Entity, Java Block/Item, etc.)
     * against Ember Client's 3D cosmetic renderer requirements.
     */
    function validateProjectForEmber() {
      const errors = [];
      const warnings = [];
      const formatMeta = getFormatMeta();

      if (typeof Project === 'undefined' || !Project) {
        errors.push('No Blockbench project is open.');
        return {
          valid: false,
          errors,
          warnings,
          cubeCount: 0,
          meshCount: 0,
          boneCount: 0,
          texW: 64,
          texH: 64,
          formatId: formatMeta.id,
          formatLabel: formatMeta.label,
        };
      }

      const cubes = Array.isArray(Cube.all) ? Cube.all.filter((c) => c.export !== false) : [];
      const meshes =
        typeof Mesh !== 'undefined' && Array.isArray(Mesh.all)
          ? Mesh.all.filter((m) => m.export !== false)
          : [];
      const groups = Array.isArray(Group.all) ? Group.all.filter((g) => g.export !== false) : [];
      const textures = Array.isArray(Texture.all) ? Texture.all : [];
      const totalElements = cubes.length + meshes.length;

      if (totalElements === 0) {
        errors.push(
          'Project has 0 exportable cubes or meshes. Add at least one cube or mesh before exporting to Ember Client.'
        );
      } else if (totalElements > 300) {
        warnings.push(
          `Project has ${totalElements} elements (recommended <= 300 for smooth 3D preview & performance).`
        );
      }

      if (meshes.length > 0) {
        warnings.push(
          `Project includes ${meshes.length} Generic Model mesh(es). Meshes will be converted to cuboid bounds for Java Edition rendering.`
        );
      }

      const { texW, texH } = getProjectUvDimensions(formatMeta.perTextureUv);
      if (texW < 1 || texH < 1 || texW > 2048 || texH > 2048) {
        errors.push(`Invalid UV texture dimensions (${texW}x${texH}). Must be between 1 and 2048.`);
      }

      if (textures.length === 0) {
        warnings.push(
          'No texture found in project. Model will import with a warning and render untextured until a PNG is added.'
        );
      }

      if (formatMeta.id.includes('bedrock')) {
        warnings.push(
          `Project format is "${formatMeta.label}". Ember Client converts geometry to Java EntityModel (.java) for Java Edition rendering.`
        );
      }

      const animCount =
        typeof Animation !== 'undefined' && Array.isArray(Animation.all) ? Animation.all.length : 0;

      return {
        valid: errors.length === 0,
        errors,
        warnings,
        cubeCount: totalElements,
        meshCount: meshes.length,
        boneCount: Math.max(1, groups.length),
        textureCount: textures.length,
        animationCount: animCount,
        texW,
        texH,
        formatId: formatMeta.id,
        formatLabel: formatMeta.label,
      };
    }

    /**
     * Generates a clean Fabric/Yarn Minecraft Java EntityModel (.java) file directly from
     * Blockbench's Outliner tree (supports Generic Model cubes + meshes + per-face UV,
     * Modded Entity, Java Block/Item, and Bedrock formats).
     */
    function generateEmberJavaModel(className, texW, texH, formatMeta) {
      const lines = [];
      const usedVars = new Set(['modelData', 'modelPartData', 'root']);
      const shiftX = formatMeta && formatMeta.id === 'java_block' ? -8 : 0;
      const shiftZ = formatMeta && formatMeta.id === 'java_block' ? -8 : 0;
      const { textures: allTexList, byKey: texByKey } = buildTextureIndexLookup();

      function uniqueVar(raw, fallback) {
        let base = sanitizeJavaIdentifier(raw, fallback);
        let candidate = base;
        let i = 2;
        while (usedVars.has(candidate)) {
          candidate = `${base}_${i++}`;
        }
        usedVars.add(candidate);
        return candidate;
      }

      function emitCubeChain(cubes, parentOrigin) {
        if (!cubes.length) return 'ModelPartBuilder.create()';
        const segs = ['ModelPartBuilder.create()'];
        for (const cube of cubes) {
          if (cube.export === false) continue;
          const rawFrom = cube.from || [0, 0, 0];
          const rawTo = cube.to || [0, 0, 0];
          const from = [
            Math.min(rawFrom[0], rawTo[0]) + shiftX,
            Math.min(rawFrom[1], rawTo[1]),
            Math.min(rawFrom[2], rawTo[2]) + shiftZ,
          ];
          const to = [
            Math.max(rawFrom[0], rawTo[0]) + shiftX,
            Math.max(rawFrom[1], rawTo[1]),
            Math.max(rawFrom[2], rawTo[2]) + shiftZ,
          ];
          const sx = Math.abs(to[0] - from[0]);
          const sy = Math.abs(to[1] - from[1]);
          const sz = Math.abs(to[2] - from[2]);
          if (sx === 0 && sy === 0 && sz === 0) continue;

          // Convert Blockbench Y-up coordinates into Minecraft Java EntityModel Y-down bone space
          const ox = from[0] - parentOrigin[0];
          const oy = -(to[1] - parentOrigin[1]);
          const oz = from[2] - parentOrigin[2];

          const useBoxUv = typeof cube.box_uv === 'boolean' ? cube.box_uv : Project.box_uv !== false;
          const extractedFaceUvs = extractCubeFaceUvs(cube, texByKey, allTexList.length);
          const hasMultiTex =
            extractedFaceUvs && Object.values(extractedFaceUvs).some((f) => (f.textureIndex || 0) > 0);
          const faceUvs = !useBoxUv || hasMultiTex ? extractedFaceUvs : null;
          let u = Array.isArray(cube.uv_offset) ? Number(cube.uv_offset[0]) || 0 : 0;
          let v = Array.isArray(cube.uv_offset) ? Number(cube.uv_offset[1]) || 0 : 0;
          if (!useBoxUv && extractedFaceUvs) {
            const pref =
              extractedFaceUvs.north ||
              extractedFaceUvs.south ||
              extractedFaceUvs.east ||
              extractedFaceUvs.west ||
              extractedFaceUvs.up ||
              extractedFaceUvs.down;
            if (pref && pref.uv) {
              u = Math.max(0, Math.round(Math.min(pref.uv[0], pref.uv[2])));
              v = Math.max(0, Math.round(Math.min(pref.uv[1], pref.uv[3])));
            }
          }
          const inflate = Number(cube.inflate) || 0;
          const mirrored = Boolean(cube.mirror_uv);

          let chain = `.uv(${Math.round(u)}, ${Math.round(v)})`;
          if (mirrored) chain += '.mirrored()';
          if (faceUvs) {
            chain += formatEmberFaceUvsComment(faceUvs);
          }
          chain += `.cuboid(${fmtFloat(ox)}, ${fmtFloat(oy)}, ${fmtFloat(oz)}, ${fmtFloat(sx)}, ${fmtFloat(sy)}, ${fmtFloat(sz)}, new Dilation(${fmtFloat(inflate)}))`;
          if (mirrored) chain += '.mirrored(false)';
          segs.push(chain);
        }
        return segs.join('');
      }

      function collectElement(node, plainList, rotatedList) {
        let target = null;
        if (isCubeNode(node)) {
          target = node;
        } else if (isMeshNode(node)) {
          target = meshToProxyCube(node);
        }
        if (!target) return;
        const r = Array.isArray(target.rotation) ? target.rotation : [0, 0, 0];
        if (Math.abs(r[0]) > 1e-4 || Math.abs(r[1]) > 1e-4 || Math.abs(r[2]) > 1e-4) {
          rotatedList.push(target);
        } else {
          plainList.push(target);
        }
      }

      function emitNodeTree(nodes, parentVar, parentOrigin) {
        const rootPlainCubes = [];
        const rootRotatedCubes = [];
        const childGroups = [];

        for (const node of nodes || []) {
          if (!node || node.export === false) continue;
          if (isGroupNode(node)) {
            childGroups.push(node);
          } else {
            collectElement(node, rootPlainCubes, rootRotatedCubes);
          }
        }

        if (rootPlainCubes.length > 0) {
          const varName = uniqueVar(parentVar === 'modelPartData' ? 'bb_main' : `${parentVar}_cubes`, 'bb_main');
          const builderExpr = emitCubeChain(rootPlainCubes, [0, 0, 0]);
          const pivotY = parentVar === 'modelPartData' ? 24 : 0;
          lines.push(
            `        ModelPartData ${varName} = ${parentVar}.addChild("${varName}", ${builderExpr}, ModelTransform.pivot(0.0F, ${fmtFloat(pivotY)}, 0.0F));`
          );
        }

        // Coordinate transform Blockbench (+X, +Y up, +Z back) -> Minecraft ModelPart (+X, +Y down, +Z back):
        // S = diag(1, -1, 1) => rx_mc = -rx_bb, ry_mc = +ry_bb, rz_mc = -rz_bb (Euler order ZYX preserved).
        for (const cube of rootRotatedCubes) {
          const rawOrigin = Array.isArray(cube.origin) ? cube.origin : [0, 0, 0];
          const cOrigin = [rawOrigin[0] + shiftX, rawOrigin[1], rawOrigin[2] + shiftZ];
          const cRot = Array.isArray(cube.rotation) ? cube.rotation : [0, 0, 0];
          const varName = uniqueVar(cube.name || 'cube_r', 'cube_r');
          const px = cOrigin[0] - parentOrigin[0];
          const py = parentVar === 'modelPartData' ? 24 - cOrigin[1] : -(cOrigin[1] - parentOrigin[1]);
          const pz = cOrigin[2] - parentOrigin[2];
          const builderExpr = emitCubeChain([cube], cOrigin);
          lines.push(
            `        ModelPartData ${varName} = ${parentVar}.addChild("${varName}", ${builderExpr}, ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(-degToRad(cRot[0]))}, ${fmtFloat(degToRad(cRot[1]))}, ${fmtFloat(-degToRad(cRot[2]))}));`
          );
        }

        for (const grp of childGroups) {
          emitGroupClean(grp, parentVar, parentOrigin);
        }
      }

      function emitGroupClean(group, parentVar, parentOrigin) {
        if (group.export === false) return;
        const rawOrigin = Array.isArray(group.origin) ? group.origin : [0, 0, 0];
        const gOrigin = [rawOrigin[0] + shiftX, rawOrigin[1], rawOrigin[2] + shiftZ];
        const gRot = Array.isArray(group.rotation) ? group.rotation : [0, 0, 0];

        const varName = uniqueVar(group.name, 'bone');
        const boneLabel = String(group.name || varName).replace(/"/g, '');

        const px = gOrigin[0] - parentOrigin[0];
        const py = parentVar === 'modelPartData' ? 24 - gOrigin[1] : -(gOrigin[1] - parentOrigin[1]);
        const pz = gOrigin[2] - parentOrigin[2];

        // Blockbench (+Y up) -> Minecraft ModelPart (+Y down): rx=-X, ry=+Y, rz=-Z
        const rx = -degToRad(gRot[0]);
        const ry = degToRad(gRot[1]);
        const rz = -degToRad(gRot[2]);

        const plainCubes = [];
        const rotatedCubes = [];
        const childGroups = [];
        for (const child of group.children || []) {
          if (!child || child.export === false) continue;
          if (isGroupNode(child)) {
            childGroups.push(child);
          } else {
            collectElement(child, plainCubes, rotatedCubes);
          }
        }

        const builderExpr = emitCubeChain(plainCubes, gOrigin);
        const hasRot = Math.abs(rx) > 1e-5 || Math.abs(ry) > 1e-5 || Math.abs(rz) > 1e-5;
        const transformExpr = hasRot
          ? `ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(rx)}, ${fmtFloat(ry)}, ${fmtFloat(rz)})`
          : `ModelTransform.pivot(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)})`;

        lines.push(
          `        ModelPartData ${varName} = ${parentVar}.addChild("${boneLabel}", ${builderExpr}, ${transformExpr});`
        );

        for (const cube of rotatedCubes) {
          const rawCOrigin = Array.isArray(cube.origin) ? cube.origin : rawOrigin;
          const cOrigin = [rawCOrigin[0] + shiftX, rawCOrigin[1], rawCOrigin[2] + shiftZ];
          const cRot = Array.isArray(cube.rotation) ? cube.rotation : [0, 0, 0];
          const rVar = uniqueVar(`${varName}_r`, 'cube_r');
          const cpx = cOrigin[0] - gOrigin[0];
          const cpy = -(cOrigin[1] - gOrigin[1]);
          const cpz = cOrigin[2] - gOrigin[2];
          const cBuilder = emitCubeChain([cube], cOrigin);
          lines.push(
            `        ModelPartData ${rVar} = ${varName}.addChild("${rVar}", ${cBuilder}, ModelTransform.of(${fmtFloat(cpx)}, ${fmtFloat(cpy)}, ${fmtFloat(cpz)}, ${fmtFloat(-degToRad(cRot[0]))}, ${fmtFloat(degToRad(cRot[1]))}, ${fmtFloat(-degToRad(cRot[2]))}));`
          );
        }

        for (const cg of childGroups) {
          emitGroupClean(cg, varName, gOrigin);
        }
      }

      const roots = typeof Outliner !== 'undefined' && Array.isArray(Outliner.root) ? Outliner.root : [];
      emitNodeTree(roots, 'modelPartData', [0, 0, 0]);

      return [
        `// Exported by Ember Client Cosmetics Blockbench Plugin v${PLUGIN_VERSION} (${formatMeta ? formatMeta.label : 'Generic Model'})`,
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
    }

    function extractBase64FromDataUrl(dataUrl) {
      if (typeof dataUrl !== 'string') return null;
      const idx = dataUrl.indexOf(',');
      return idx >= 0 ? dataUrl.slice(idx + 1) : null;
    }

    function captureBlockbenchThumbnailBase64() {
      try {
        const preview =
          (typeof Preview !== 'undefined' && Preview.selected) ||
          (typeof Preview !== 'undefined' && Array.isArray(Preview.all) && Preview.all[0]);
        if (preview && preview.canvas && typeof preview.canvas.toDataURL === 'function') {
          if (typeof preview.render === 'function') preview.render();
          const url = preview.canvas.toDataURL('image/png');
          return extractBase64FromDataUrl(url);
        }
      } catch {
        // Optional thumbnail; non-fatal if WebGL preserveDrawingBuffer is unavailable
      }
      return null;
    }

    /**
     * Builds a validated `.embercosmetic.zip` archive in memory using Blockbench's JSZip.
     */
    async function buildEmberCosmeticPackage(options) {
      if (typeof JSZip === 'undefined') {
        throw new Error('Blockbench JSZip module is unavailable in this environment.');
      }

      const validation = validateProjectForEmber();
      if (!validation.valid) {
        throw new Error(validation.errors.join(' '));
      }

      const cosmeticName = String(options.name || Project.name || 'Ember Cosmetic').trim();
      const cosmeticType = String(options.cosmeticType || 'wings');
      const anchor = String(options.anchor || defaultAnchorForType(cosmeticType));
      const formatMeta = getFormatMeta();
      const className = toPascalCase(cosmeticName, 'EmberCosmeticModel');
      const slug = toSlug(cosmeticName, 'ember-cosmetic');
      const javaFileName = `${className}.java`;
      const javaSource = generateEmberJavaModel(className, validation.texW, validation.texH, formatMeta);

      const zip = new JSZip();
      zip.file(javaFileName, javaSource);

      let textureFile = null;
      const manifestTextures = [];
      if (Array.isArray(Texture.all) && Texture.all.length > 0) {
        Texture.all.forEach((tex, idx) => {
          if (!tex) return;
          const texDataUrl =
            typeof tex.getDataURL === 'function' ? tex.getDataURL() : tex.source;
          const b64 = extractBase64FromDataUrl(texDataUrl);
          if (!b64) return;
          const file = idx === 0 ? 'texture.png' : `textures/texture_${idx}.png`;
          if (idx === 0) textureFile = file;
          zip.file(file, b64, { base64: true });
          const rawName = String(tex.name || `texture_${idx}.png`).trim();
          manifestTextures.push({
            index: manifestTextures.length,
            name: rawName.toLowerCase().endsWith('.png') ? rawName : `${rawName}.png`,
            file,
            width: Number(tex.width) || undefined,
            height: Number(tex.height) || undefined,
            uvWidth: Number(tex.uv_width || (formatMeta.perTextureUv ? tex.width : Project.texture_width) || tex.width || 64),
            uvHeight: Number(tex.uv_height || (formatMeta.perTextureUv ? tex.height : Project.texture_height) || tex.height || 64),
          });
        });
      }

      const animations = extractProjectAnimations();

      let thumbnailFile = null;
      if (options.includeThumbnail !== false) {
        const thumbB64 = captureBlockbenchThumbnailBase64();
        if (thumbB64) {
          thumbnailFile = 'thumbnail.png';
          zip.file(thumbnailFile, thumbB64, { base64: true });
        }
      }

      let bbmodelFile = null;
      if (options.includeBbmodel !== false && typeof Codecs !== 'undefined' && Codecs.project) {
        try {
          const compiled = Codecs.project.compile({ raw: false });
          if (typeof compiled === 'string' && compiled.length > 2) {
            bbmodelFile = `${slug}.bbmodel`;
            zip.file(bbmodelFile, compiled);
          }
        } catch {
          // Non-fatal if project serialization fails
        }
      }

      const manifest = {
        schemaVersion: SCHEMA_VERSION,
        name: cosmeticName,
        cosmeticType,
        supportedEdition: 'java',
        formatVersion: '1.0',
        sourceFormat: formatMeta.id,
        sourceFormatLabel: formatMeta.label,
        modelFile: javaFileName,
        textureFile,
        textures: manifestTextures.length > 0 ? manifestTextures : undefined,
        animations: animations.length > 0 ? animations : undefined,
        thumbnailFile,
        bbmodelFile,
        defaultTransform: {
          anchor,
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0,
          scale: 1,
        },
        exportedBy: `${PLUGIN_ID}@${PLUGIN_VERSION}`,
        exportedAt: new Date().toISOString(),
      };

      zip.file('ember-cosmetic.json', JSON.stringify(manifest, null, 2));

      const fileName = `${slug}.embercosmetic.zip`;
      const zipBase64 = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

      return { fileName, zipBase64, zipBlob, manifest, validation };
    }

    function savePackageLocally(pkg) {
      Blockbench.export({
        resource_id: 'ember_cosmetic_package',
        type: 'Ember Cosmetic Package',
        extensions: ['embercosmetic.zip', 'zip'],
        name: pkg.fileName.replace(/\.zip$/i, ''),
        content: pkg.zipBlob,
        savetype: 'zip',
      });
    }

    async function sendPackageToEmber(pkg, token) {
      // 1. Check Ember Client local bridge health first
      let healthRes;
      try {
        healthRes = await fetch(`${BRIDGE_BASE_URL}/api/blockbench/health`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
      } catch {
        throw new Error(
          'Could not connect to Ember Client on 127.0.0.1:47821. Make sure Ember Client is open and Owner Studio is unlocked, or export the .embercosmetic.zip file and import it manually.'
        );
      }

      if (!healthRes.ok) {
        throw new Error(`Ember Client bridge returned HTTP ${healthRes.status}.`);
      }

      // 2. Send package with session token; only report success when Ember confirms HTTP 201
      const res = await fetch(`${BRIDGE_BASE_URL}/api/blockbench/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Ember-Bridge-Token': String(token || '').trim(),
          'X-Ember-Filename': pkg.fileName,
        },
        body: JSON.stringify({
          fileName: pkg.fileName,
          zipBase64: pkg.zipBase64,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Ember Client rejected the import (HTTP ${res.status}).`);
      }

      return data;
    }

    function showValidationSummaryDialog() {
      const res = validateProjectForEmber();
      const lines = [
        `Status: ${res.valid ? (res.warnings.length ? 'Compatible with Warnings' : 'Compatible') : 'Incompatible'}`,
        `Project Format: ${res.formatLabel} (${res.formatId})`,
        `Target Edition: Minecraft Java Edition (.java + PNG)`,
        `Geometry: ${res.boneCount} bone(s), ${res.cubeCount} element(s)${res.meshCount ? ` (${res.meshCount} mesh)` : ''}, UV ${res.texW}x${res.texH}`,
        '',
      ];
      if (res.errors.length > 0) {
        lines.push('Errors:');
        res.errors.forEach((e) => lines.push(`• ${e}`));
        lines.push('');
      }
      if (res.warnings.length > 0) {
        lines.push('Warnings:');
        res.warnings.forEach((w) => lines.push(`• ${w}`));
      }
      if (res.errors.length === 0 && res.warnings.length === 0) {
        lines.push('No issues found. Ready to export or send to Ember Client.');
      }

      Blockbench.showMessageBox({
        title: 'Ember Client Compatibility Check',
        message: lines.join('\n'),
        icon: res.valid ? 'check_circle' : 'error',
      });
    }

    function openExportDialog(mode) {
      const validation = validateProjectForEmber();
      if (!validation.valid) {
        Blockbench.showMessageBox({
          title: 'Cannot Export to Ember Client',
          message: `Fix these issues before exporting:\n\n${validation.errors.map((e) => `• ${e}`).join('\n')}`,
          icon: 'error',
        });
        return;
      }

      let savedToken = '';
      try {
        savedToken = localStorage.getItem(STORAGE_KEY_TOKEN) || '';
      } catch {
        // ignore storage errors
      }

      const isUuidLike = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || '').trim());
      const rootGroupName =
        typeof Outliner !== 'undefined' && Array.isArray(Outliner.root) && Outliner.root[0] && Outliner.root[0].name
          ? Outliner.root[0].name
          : '';
      const projectName = typeof Project !== 'undefined' && Project && Project.name && !isUuidLike(Project.name)
        ? Project.name
        : '';
      const defaultName = projectName || rootGroupName || 'Ember Cosmetic';
      const warningNote =
        validation.warnings.length > 0
          ? `Warnings (${validation.warnings.length}): ${validation.warnings[0]}`
          : `Validated: ${validation.boneCount} bone(s), ${validation.cubeCount} cube(s), ${validation.texW}x${validation.texH} UV.`;

      const form = {
        info: { type: 'info', text: warningNote },
        name: { label: 'Cosmetic Name', type: 'text', value: defaultName },
        cosmeticType: {
          label: 'Cosmetic Type',
          type: 'select',
          options: COSMETIC_TYPES,
          value: 'wings',
        },
        anchor: {
          label: 'Default Player Anchor',
          type: 'select',
          options: RIG_ANCHORS,
          value: 'back',
        },
        includeThumbnail: {
          label: 'Include 3D Preview Thumbnail',
          type: 'checkbox',
          value: true,
        },
        includeBbmodel: {
          label: 'Include Editable .bbmodel Source (Local Only)',
          type: 'checkbox',
          value: true,
        },
      };

      if (mode === 'send') {
        form.bridgeToken = {
          label: 'Ember Bridge Token (from Owner Studio → Blockbench Models)',
          type: 'text',
          value: savedToken,
          placeholder: 'EMBER-XXXX-XXXX-XXXX',
        };
      }

      new Dialog({
        id: `ember_cosmetic_${mode}_dialog`,
        title: mode === 'send' ? 'Send Cosmetic to Ember Client' : 'Export Ember Cosmetic Package',
        form,
        confirmIndex: 0,
        buttons: [mode === 'send' ? 'Send to Ember' : 'Export .embercosmetic.zip', 'Cancel'],
        async onConfirm(formResult) {
          this.hide();
          try {
            const pkg = await buildEmberCosmeticPackage({
              name: formResult.name,
              cosmeticType: formResult.cosmeticType,
              anchor: formResult.anchor,
              includeThumbnail: formResult.includeThumbnail,
              includeBbmodel: formResult.includeBbmodel,
            });

            if (mode === 'export') {
              savePackageLocally(pkg);
              Blockbench.showQuickMessage(`Exported ${pkg.fileName}`, 3000);
              return;
            }

            const token = String(formResult.bridgeToken || '').trim();
            if (token) {
              try {
                localStorage.setItem(STORAGE_KEY_TOKEN, token);
              } catch {
                // ignore
              }
            }

            try {
              const response = await sendPackageToEmber(pkg, token);
              Blockbench.showMessageBox({
                title: 'Sent to Ember Client',
                message:
                  `Successfully imported "${response.model.name}" into Ember Client's Blockbench Models library.\n\n` +
                  `Compatibility: ${response.model.compatibility}\n` +
                  `Geometry: ${response.model.boneCount} bone(s), ${response.model.cubeCount} cube(s)\n\n` +
                  `Note: The model is unpublished. Open Ember Client → Owner Studio → Cosmetic Shop to create and publish a store listing.`,
                icon: 'check_circle',
              });
            } catch (transferErr) {
              Blockbench.showMessageBox(
                {
                  title: 'Could Not Send Directly to Ember Client',
                  message:
                    `${transferErr instanceof Error ? transferErr.message : String(transferErr)}\n\n` +
                    `Would you like to save "${pkg.fileName}" locally so you can import it into Ember Client → Blockbench Models?`,
                  icon: 'warning',
                  buttons: ['Export .embercosmetic.zip Instead', 'Close'],
                },
                (btnIdx) => {
                  if (btnIdx === 0) {
                    savePackageLocally(pkg);
                    Blockbench.showQuickMessage(`Exported ${pkg.fileName}`, 3000);
                  }
                }
              );
            }
          } catch (err) {
            Blockbench.showMessageBox({
              title: 'Ember Export Error',
              message: err instanceof Error ? err.message : String(err),
              icon: 'error',
            });
          }
        },
      }).show();
    }

    BBPlugin.register(PLUGIN_ID, {
      title: 'Ember Client Cosmetics',
      author: 'Ember Client',
      description:
        'Validate, export (.embercosmetic.zip), and send Generic Model & Modded Entity cosmetics directly to Ember Client Owner Studio.',
      icon: 'local_fire_department',
      variant: 'both',
      version: PLUGIN_VERSION,
      min_version: '4.8.0',
      onload() {
        const sendAction = new Action('ember_send_cosmetic', {
          name: 'Send Cosmetic to Ember',
          description: 'Validate and transfer this cosmetic to Ember Client Owner Studio Model Library',
          icon: 'send',
          click() {
            openExportDialog('send');
          },
        });

        const exportAction = new Action('ember_export_cosmetic', {
          name: 'Export Ember Cosmetic (.embercosmetic.zip)',
          description: 'Validate and export a versioned cosmetic package for Ember Client',
          icon: 'archive',
          click() {
            openExportDialog('export');
          },
        });

        const validateAction = new Action('ember_validate_cosmetic', {
          name: 'Validate for Ember Client',
          description: 'Check cubes, UV texture, and edition compatibility for Ember Client',
          icon: 'verified',
          click() {
            showValidationSummaryDialog();
          },
        });

        emberActions = [sendAction, exportAction, validateAction];

        if (typeof MenuBar !== 'undefined' && MenuBar.menus && MenuBar.menus.file) {
          MenuBar.addAction(sendAction, 'file.export');
          MenuBar.addAction(exportAction, 'file.export');
        }

        if (typeof BarMenu !== 'undefined' && typeof MenuBar !== 'undefined') {
          emberMenuBarEntry = new BarMenu('ember_client', [
            'ember_send_cosmetic',
            'ember_export_cosmetic',
            '_',
            'ember_validate_cosmetic',
          ]);
          if (emberMenuBarEntry.label) {
            emberMenuBarEntry.label.textContent = 'Ember Client';
          }
          if (typeof MenuBar.update === 'function') {
            MenuBar.update();
          }
        }
      },
      onunload() {
        for (const action of emberActions) {
          if (action && typeof action.delete === 'function') {
            action.delete();
          }
        }
        emberActions = [];
        if (emberMenuBarEntry && emberMenuBarEntry.label && emberMenuBarEntry.label.parentNode) {
          emberMenuBarEntry.label.parentNode.removeChild(emberMenuBarEntry.label);
        }
        if (typeof MenuBar !== 'undefined' && MenuBar.menus && MenuBar.menus.ember_client) {
          delete MenuBar.menus.ember_client;
        }
        emberMenuBarEntry = null;
      },
    });
  })();
