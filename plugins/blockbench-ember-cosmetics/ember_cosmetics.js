/**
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
  const PLUGIN_VERSION = '1.0.0';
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

  /**
   * Validates the active Blockbench project against Ember Client's real Java EntityModel
   * renderer requirements.
   */
  function validateProjectForEmber() {
    const errors = [];
    const warnings = [];

    if (typeof Project === 'undefined' || !Project) {
      errors.push('No Blockbench project is open.');
      return { valid: false, errors, warnings, cubeCount: 0, boneCount: 0, texW: 64, texH: 64 };
    }

    const cubes = Array.isArray(Cube.all) ? Cube.all.filter((c) => c.export !== false) : [];
    const groups = Array.isArray(Group.all) ? Group.all.filter((g) => g.export !== false) : [];
    const textures = Array.isArray(Texture.all) ? Texture.all : [];

    if (cubes.length === 0) {
      errors.push('Project has 0 exportable cubes. Add at least one cube before exporting to Ember Client.');
    } else if (cubes.length > 300) {
      warnings.push(`Project has ${cubes.length} cubes (recommended <= 300 for smooth 3D preview & performance).`);
    }

    const texW = Number(Project.texture_width) || 64;
    const texH = Number(Project.texture_height) || 64;
    if (texW < 1 || texH < 1 || texW > 2048 || texH > 2048) {
      errors.push(`Invalid project UV texture dimensions (${texW}x${texH}). Must be between 1 and 2048.`);
    }

    if (textures.length === 0) {
      warnings.push('No texture found in project. Model will import with a warning and render untextured until a PNG is added.');
    } else if (textures.length > 1) {
      warnings.push(
        `Project has ${textures.length} textures. Ember Client renders 1 primary UV texture per cosmetic — "${textures[0].name}" will be exported.`
      );
    }

    if (Project.box_uv === false) {
      warnings.push(
        'Project uses Per-Face UV mode. Minecraft Java EntityModel (.java) uses Box UV coordinates; switch to Box UV if UVs look misaligned.'
      );
    }

    const formatId = typeof Format !== 'undefined' && Format ? String(Format.id || '') : '';
    if (formatId.includes('bedrock')) {
      warnings.push(
        `Project format is "${formatId}". Ember Client exports Java EntityModel (.java) geometry — Bedrock-only bones/animations will not be imported.`
      );
    }

    if (typeof Animation !== 'undefined' && Array.isArray(Animation.all) && Animation.all.length > 0) {
      warnings.push(
        `Project contains ${Animation.all.length} keyframe animation(s). Ember Client currently attaches models to player limbs (with walking swing) and does not play custom Blockbench keyframe animations.`
      );
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      cubeCount: cubes.length,
      boneCount: Math.max(1, groups.length),
      texW,
      texH,
    };
  }

  /**
   * Generates a clean Fabric/Yarn Minecraft Java EntityModel (.java) file directly from
   * Blockbench's Outliner tree (Group pivots/rotations + Cube origin/size/uv/inflate/mirror),
   * matching Ember Client's javaModelParser.ts coordinate system.
   */
  function generateEmberJavaModel(className, texW, texH) {
    const lines = [];
    const usedVars = new Set(['modelData', 'modelPartData', 'root']);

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
        const from = cube.from || [0, 0, 0];
        const to = cube.to || [0, 0, 0];
        const sx = Math.abs(to[0] - from[0]);
        const sy = Math.abs(to[1] - from[1]);
        const sz = Math.abs(to[2] - from[2]);
        if (sx === 0 && sy === 0 && sz === 0) continue;

        // Convert Blockbench Y-up coordinates into Minecraft Java EntityModel Y-down bone space
        const ox = from[0] - parentOrigin[0];
        const oy = -(to[1] - parentOrigin[1]);
        const oz = from[2] - parentOrigin[2];

        const u = Array.isArray(cube.uv_offset) ? Number(cube.uv_offset[0]) || 0 : 0;
        const v = Array.isArray(cube.uv_offset) ? Number(cube.uv_offset[1]) || 0 : 0;
        const inflate = Number(cube.inflate) || 0;
        const mirrored = Boolean(cube.mirror_uv);

        let chain = `.uv(${Math.round(u)}, ${Math.round(v)})`;
        if (mirrored) chain += '.mirrored()';
        chain += `.cuboid(${fmtFloat(ox)}, ${fmtFloat(oy)}, ${fmtFloat(oz)}, ${fmtFloat(sx)}, ${fmtFloat(sy)}, ${fmtFloat(sz)}, new Dilation(${fmtFloat(inflate)}))`;
        if (mirrored) chain += '.mirrored(false)';
        segs.push(chain);
      }
      return segs.join('');
    }

    function emitGroup(group, parentVar, parentOrigin) {
      if (group.export === false) return;
      const gOrigin = Array.isArray(group.origin) ? group.origin : [0, 0, 0];
      const gRot = Array.isArray(group.rotation) ? group.rotation : [0, 0, 0];

      const varName = uniqueVar(group.name, 'bone');
      const boneLabel = String(group.name || varName).replace(/"/g, '');

      // Pivot relative to parent in Minecraft EntityModel coordinates (Y inverted, root at Y=24)
      const px = gOrigin[0] - parentOrigin[0];
      const py = parentVar === 'modelPartData' ? 24 - gOrigin[1] : -(gOrigin[1] - parentOrigin[1]);
      const pz = gOrigin[2] - parentOrigin[2];

      const rx = -degToRad(gRot[0]);
      const ry = -degToRad(gRot[1]);
      const rz = degToRad(gRot[2]);

      const directCubes = [];
      const childGroups = [];
      for (const child of group.children || []) {
        if (typeof Group !== 'undefined' && child instanceof Group) {
          childGroups.push(child);
        } else if (typeof Cube !== 'undefined' && child instanceof Cube) {
          directCubes.push(child);
        }
      }

      const builderExpr = emitCubeChain(directCubes, gOrigin);
      const hasRot = Math.abs(rx) > 1e-5 || Math.abs(ry) > 1e-5 || Math.abs(rz) > 1e-5;
      const transformExpr = hasRot
        ? `ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(rx)}, ${fmtFloat(ry)}, ${fmtFloat(rz)})`
        : `ModelTransform.pivot(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)})`;

      lines.push(
        `        ModelPartData ${varName} = ${parentVar}.addChild("${boneLabel}", ${builderExpr}, ${transformExpr});`
      );

      // Handle cubes that have individual cube-level rotation as child sub-bones so exact rotations persist
      for (const child of group.children || []) {
        if (typeof Cube !== 'undefined' && child instanceof Cube && child.export !== false) {
          // Handled above when unrotated; if rotated at cube level, emit an extra sub-bone
          const cRot = Array.isArray(child.rotation) ? child.rotation : [0, 0, 0];
          if (Math.abs(cRot[0]) > 1e-4 || Math.abs(cRot[1]) > 1e-4 || Math.abs(cRot[2]) > 1e-4) {
            // Note: remove unrotated duplicate? Better: filter rotated cubes out of directCubes below.
          }
        }
      }

      for (const cg of childGroups) {
        emitGroup(cg, varName, gOrigin);
      }
    }

    function emitNodeTree(nodes, parentVar, parentOrigin) {
      const rootPlainCubes = [];
      const rootRotatedCubes = [];
      const childGroups = [];

      for (const node of nodes || []) {
        if (!node || node.export === false) continue;
        if (typeof Group !== 'undefined' && node instanceof Group) {
          childGroups.push(node);
        } else if (typeof Cube !== 'undefined' && node instanceof Cube) {
          const r = Array.isArray(node.rotation) ? node.rotation : [0, 0, 0];
          if (Math.abs(r[0]) > 1e-4 || Math.abs(r[1]) > 1e-4 || Math.abs(r[2]) > 1e-4) {
            rootRotatedCubes.push(node);
          } else {
            rootPlainCubes.push(node);
          }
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

      for (const cube of rootRotatedCubes) {
        const cOrigin = Array.isArray(cube.origin) ? cube.origin : [0, 0, 0];
        const cRot = Array.isArray(cube.rotation) ? cube.rotation : [0, 0, 0];
        const varName = uniqueVar(cube.name || 'cube_r', 'cube_r');
        const px = cOrigin[0] - parentOrigin[0];
        const py = parentVar === 'modelPartData' ? 24 - cOrigin[1] : -(cOrigin[1] - parentOrigin[1]);
        const pz = cOrigin[2] - parentOrigin[2];
        const builderExpr = emitCubeChain([cube], cOrigin);
        lines.push(
          `        ModelPartData ${varName} = ${parentVar}.addChild("${varName}", ${builderExpr}, ModelTransform.of(${fmtFloat(px)}, ${fmtFloat(py)}, ${fmtFloat(pz)}, ${fmtFloat(-degToRad(cRot[0]))}, ${fmtFloat(-degToRad(cRot[1]))}, ${fmtFloat(degToRad(cRot[2]))}));`
        );
      }

      for (const grp of childGroups) {
        emitGroupClean(grp, parentVar, parentOrigin);
      }
    }

    function emitGroupClean(group, parentVar, parentOrigin) {
      if (group.export === false) return;
      const gOrigin = Array.isArray(group.origin) ? group.origin : [0, 0, 0];
      const gRot = Array.isArray(group.rotation) ? group.rotation : [0, 0, 0];

      const varName = uniqueVar(group.name, 'bone');
      const boneLabel = String(group.name || varName).replace(/"/g, '');

      const px = gOrigin[0] - parentOrigin[0];
      const py = parentVar === 'modelPartData' ? 24 - gOrigin[1] : -(gOrigin[1] - parentOrigin[1]);
      const pz = gOrigin[2] - parentOrigin[2];

      const rx = -degToRad(gRot[0]);
      const ry = -degToRad(gRot[1]);
      const rz = degToRad(gRot[2]);

      const plainCubes = [];
      const rotatedCubes = [];
      const childGroups = [];
      for (const child of group.children || []) {
        if (!child || child.export === false) continue;
        if (typeof Group !== 'undefined' && child instanceof Group) {
          childGroups.push(child);
        } else if (typeof Cube !== 'undefined' && child instanceof Cube) {
          const r = Array.isArray(child.rotation) ? child.rotation : [0, 0, 0];
          if (Math.abs(r[0]) > 1e-4 || Math.abs(r[1]) > 1e-4 || Math.abs(r[2]) > 1e-4) {
            rotatedCubes.push(child);
          } else {
            plainCubes.push(child);
          }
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
        const cOrigin = Array.isArray(cube.origin) ? cube.origin : gOrigin;
        const cRot = Array.isArray(cube.rotation) ? cube.rotation : [0, 0, 0];
        const rVar = uniqueVar(`${varName}_r`, 'cube_r');
        const cpx = cOrigin[0] - gOrigin[0];
        const cpy = -(cOrigin[1] - gOrigin[1]);
        const cpz = cOrigin[2] - gOrigin[2];
        const cBuilder = emitCubeChain([cube], cOrigin);
        lines.push(
          `        ModelPartData ${rVar} = ${varName}.addChild("${rVar}", ${cBuilder}, ModelTransform.of(${fmtFloat(cpx)}, ${fmtFloat(cpy)}, ${fmtFloat(cpz)}, ${fmtFloat(-degToRad(cRot[0]))}, ${fmtFloat(-degToRad(cRot[1]))}, ${fmtFloat(degToRad(cRot[2]))}));`
        );
      }

      for (const cg of childGroups) {
        emitGroupClean(cg, varName, gOrigin);
      }
    }

    // Keep emitGroup unused cleanly removed by routing through emitNodeTree -> emitGroupClean
    void emitGroup;

    const roots = typeof Outliner !== 'undefined' && Array.isArray(Outliner.root) ? Outliner.root : [];
    emitNodeTree(roots, 'modelPartData', [0, 0, 0]);

    return [
      `// Exported by Ember Client Cosmetics Blockbench Plugin v${PLUGIN_VERSION}`,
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
    const className = toPascalCase(cosmeticName, 'EmberCosmeticModel');
    const slug = toSlug(cosmeticName, 'ember-cosmetic');
    const javaFileName = `${className}.java`;
    const javaSource = generateEmberJavaModel(className, validation.texW, validation.texH);

    const zip = new JSZip();
    zip.file(javaFileName, javaSource);

    let textureFile = null;
    if (Array.isArray(Texture.all) && Texture.all.length > 0) {
      const primaryTex = Texture.all[0];
      const texDataUrl =
        typeof primaryTex.getDataURL === 'function' ? primaryTex.getDataURL() : primaryTex.source;
      const b64 = extractBase64FromDataUrl(texDataUrl);
      if (b64) {
        textureFile = 'texture.png';
        zip.file(textureFile, b64, { base64: true });
      }
    }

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
      modelFile: javaFileName,
      textureFile,
      thumbnailFile,
      bbmodelFile,
      defaultTransform: {
        anchor,
        offsetX: 0,
        offsetY: 0,
        offsetZ: anchor === 'back' ? 2 : 0,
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
      `Target Edition: Minecraft Java Edition (Java EntityModel .java + PNG)`,
      `Geometry: ${res.boneCount} bone(s), ${res.cubeCount} cube(s), UV ${res.texW}x${res.texH}`,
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

    const defaultName = (typeof Project !== 'undefined' && Project && Project.name) || 'Ember Cosmetic';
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
      'Validate, export (.embercosmetic.zip), and send Java EntityModel cosmetics directly to Ember Client Owner Studio.',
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
