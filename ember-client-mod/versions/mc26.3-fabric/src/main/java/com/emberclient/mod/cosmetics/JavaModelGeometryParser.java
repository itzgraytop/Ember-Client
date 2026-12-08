package com.emberclient.mod.cosmetics;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure-Java parser for Blockbench-exported Minecraft entity models (.java),
 * supporting Fabric Yarn (ModelPartBuilder.create().uv().cuboid() + ModelTransform.of/pivot),
 * Mojmap/Forge (CubeListBuilder.create().texOffs().addBox() + PartPose.offsetAndRotation),
 * and Ember Client's Generic Model per-face UV & multi-texture metadata comments (/*@ember_fuv ...*\/).
 * Safe against untrusted or malformed source strings (never compiles or executes code).
 */
public final class JavaModelGeometryParser {
    public record FaceUv(
            float u0, float v0,
            float u1, float v1,
            int rotation,
            int textureIndex
    ) {}

    public record FaceUvSet(
            FaceUv north,
            FaceUv south,
            FaceUv east,
            FaceUv west,
            FaceUv up,
            FaceUv down
    ) {
        public int maxTextureIndex() {
            int max = 0;
            if (north != null) max = Math.max(max, north.textureIndex());
            if (south != null) max = Math.max(max, south.textureIndex());
            if (east != null) max = Math.max(max, east.textureIndex());
            if (west != null) max = Math.max(max, west.textureIndex());
            if (up != null) max = Math.max(max, up.textureIndex());
            if (down != null) max = Math.max(max, down.textureIndex());
            return max;
        }
    }

    public record Cube(
            float originX, float originY, float originZ,
            float sizeX, float sizeY, float sizeZ,
            int uvX, int uvY,
            float inflate,
            boolean mirror,
            FaceUvSet faceUvs
    ) {}

    public static final class Bone {
        public final String name;
        public final String parent;
        public final float pivotX, pivotY, pivotZ;
        public final float rotX, rotY, rotZ;
        public final List<Cube> cubes = new ArrayList<>();
        public final List<Bone> children = new ArrayList<>();

        public Bone(String name, String parent, float pivotX, float pivotY, float pivotZ, float rotX, float rotY, float rotZ) {
            this.name = name;
            this.parent = parent;
            this.pivotX = pivotX;
            this.pivotY = pivotY;
            this.pivotZ = pivotZ;
            this.rotX = rotX;
            this.rotY = rotY;
            this.rotZ = rotZ;
        }
    }

    public record ParsedModel(
            int textureWidth,
            int textureHeight,
            List<Bone> roots,
            int maxTextureIndex,
            float centerX,
            float centerY,
            float centerZ
    ) {
        public boolean isEmpty() {
            return roots.isEmpty();
        }
    }

    private static final Pattern TEX_OF = Pattern.compile(
            "(?:TexturedModelData\\.of|LayerDefinition\\.create)\\s*\\([^,]+,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)"
    );
    private static final Pattern TEX_WH_W = Pattern.compile("\\b(?:textureWidth|texWidth)\\s*=\\s*(\\d+)");
    private static final Pattern TEX_WH_H = Pattern.compile("\\b(?:textureHeight|texHeight)\\s*=\\s*(\\d+)");

    private static final Pattern ADD_CHILD_START = Pattern.compile(
            "(?:(\\w+)\\s*=\\s*)?(\\w+)\\.(?:addChild|addOrReplaceChild)\\s*\\(\\s*\"([^\"]+)\"\\s*,"
    );

    private static final Pattern TRANSFORM_OF = Pattern.compile(
            "(?:ModelTransform\\.of|PartPose\\.offsetAndRotation)\\s*\\(\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^)]+)\\)"
    );
    private static final Pattern TRANSFORM_PIVOT = Pattern.compile(
            "(?:ModelTransform\\.pivot|PartPose\\.offset)\\s*\\(\\s*([^,]+),\\s*([^,]+),\\s*([^)]+)\\)"
    );

    private static final Pattern CUBE_TOKEN_PAT = Pattern.compile(
            "/\\*@ember_fuv([^\\*]*)\\*/" +
                    "|\\.(?:uv|texOffs)\\s*\\(\\s*(-?\\d+)\\s*,\\s*(-?\\d+)\\s*\\)" +
                    "|\\.(?:mirrored|mirror)\\s*\\(\\s*(true|false)?\\s*\\)" +
                    "|\\.(?:cuboid|addBox)\\s*\\(([^)]+)\\)"
    );

    private static final Pattern FUV_DEFAULT_TEX = Pattern.compile("\\bt=(\\d+)\\b");
    private static final Pattern FUV_FACE_PAT = Pattern.compile(
            "\\b([nsweud])=(-?\\d+(?:\\.\\d+)?):(-?\\d+(?:\\.\\d+)?):(-?\\d+(?:\\.\\d+)?):(-?\\d+(?:\\.\\d+)?)(?:\\^(\\d+))?(?:@(\\d+))?"
    );

    private JavaModelGeometryParser() {}

    public static ParsedModel parse(String javaSource, int fallbackTexW, int fallbackTexH) {
        int texW = fallbackTexW > 0 ? fallbackTexW : 64;
        int texH = fallbackTexH > 0 ? fallbackTexH : 64;
        if (javaSource == null || javaSource.isBlank()) {
            return new ParsedModel(texW, texH, List.of(), 0, 0f, 0f, 0f);
        }

        Matcher texM = TEX_OF.matcher(javaSource);
        if (texM.find()) {
            texW = safeInt(texM.group(1), texW);
            texH = safeInt(texM.group(2), texH);
        } else {
            Matcher wm = TEX_WH_W.matcher(javaSource);
            if (wm.find()) texW = safeInt(wm.group(1), texW);
            Matcher hm = TEX_WH_H.matcher(javaSource);
            if (hm.find()) texH = safeInt(hm.group(1), texH);
        }

        Map<String, Bone> byVarOrName = new HashMap<>();
        List<Bone> allBones = new ArrayList<>();
        int maxTexIndex = 0;

        Matcher m = ADD_CHILD_START.matcher(javaSource);
        while (m.find() && allBones.size() < 1024) {
            String assignedVar = m.group(1);
            String parentVar = m.group(2);
            String boneName = m.group(3);

            int openParen = javaSource.indexOf('(', m.start());
            if (openParen < 0) continue;
            int closeParen = findMatchingParen(javaSource, openParen);
            if (closeParen < 0) continue;

            String callBody = javaSource.substring(openParen + 1, closeParen);

            float px = 0f, py = 0f, pz = 0f;
            float rx = 0f, ry = 0f, rz = 0f;

            Matcher tOf = TRANSFORM_OF.matcher(callBody);
            if (tOf.find()) {
                px = safeFloat(tOf.group(1));
                py = safeFloat(tOf.group(2));
                pz = safeFloat(tOf.group(3));
                rx = safeFloat(tOf.group(4));
                ry = safeFloat(tOf.group(5));
                rz = safeFloat(tOf.group(6));
            } else {
                Matcher tPiv = TRANSFORM_PIVOT.matcher(callBody);
                if (tPiv.find()) {
                    px = safeFloat(tPiv.group(1));
                    py = safeFloat(tPiv.group(2));
                    pz = safeFloat(tPiv.group(3));
                }
            }

            Bone bone = new Bone(boneName, parentVar, px, py, pz, rx, ry, rz);
            maxTexIndex = Math.max(maxTexIndex, parseCubes(callBody, bone.cubes));
            allBones.add(bone);
            if (assignedVar != null && !assignedVar.isBlank()) {
                byVarOrName.put(assignedVar, bone);
            }
            byVarOrName.put(boneName, bone);
        }

        List<Bone> roots = new ArrayList<>();
        for (Bone b : allBones) {
            Bone parent = byVarOrName.get(b.parent);
            if (parent != null && parent != b) {
                parent.children.add(b);
            } else {
                roots.add(b);
            }
        }

        float[] bounds = {
                Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY,
                Float.NEGATIVE_INFINITY, Float.NEGATIVE_INFINITY, Float.NEGATIVE_INFINITY
        };
        for (Bone root : roots) {
            accumulateBounds(root, 0f, 0f, 0f, bounds);
        }
        float cx = Float.isFinite(bounds[0]) ? (bounds[0] + bounds[3]) * 0.5f : 0f;
        float cy = Float.isFinite(bounds[1]) ? (bounds[1] + bounds[4]) * 0.5f : 0f;
        float cz = Float.isFinite(bounds[2]) ? (bounds[2] + bounds[5]) * 0.5f : 0f;

        return new ParsedModel(Math.max(1, texW), Math.max(1, texH), roots, maxTexIndex, cx, cy, cz);
    }

    private static void accumulateBounds(Bone bone, float accX, float accY, float accZ, float[] b) {
        float px = accX + bone.pivotX;
        float py = accY + bone.pivotY;
        float pz = accZ + bone.pivotZ;
        for (Cube c : bone.cubes) {
            float x0 = px + c.originX();
            float y0 = py + c.originY();
            float z0 = pz + c.originZ();
            float x1 = x0 + c.sizeX();
            float y1 = y0 + c.sizeY();
            float z1 = z0 + c.sizeZ();
            b[0] = Math.min(b[0], Math.min(x0, x1));
            b[1] = Math.min(b[1], Math.min(y0, y1));
            b[2] = Math.min(b[2], Math.min(z0, z1));
            b[3] = Math.max(b[3], Math.max(x0, x1));
            b[4] = Math.max(b[4], Math.max(y0, y1));
            b[5] = Math.max(b[5], Math.max(z0, z1));
        }
        for (Bone child : bone.children) {
            accumulateBounds(child, px, py, pz, b);
        }
    }

    private static int parseCubes(String body, List<Cube> out) {
        int curUvX = 0;
        int curUvY = 0;
        boolean curMirror = false;
        FaceUvSet pendingFaceUvs = null;
        int maxTexIndex = 0;

        Matcher tm = CUBE_TOKEN_PAT.matcher(body);
        while (tm.find() && out.size() < 1024) {
            if (tm.group(1) != null) {
                pendingFaceUvs = parseFaceUvComment(tm.group(1));
                if (pendingFaceUvs != null) {
                    maxTexIndex = Math.max(maxTexIndex, pendingFaceUvs.maxTextureIndex());
                }
            } else if (tm.group(2) != null) {
                curUvX = safeInt(tm.group(2), 0);
                curUvY = safeInt(tm.group(3), 0);
            } else if (tm.group(0).contains("mirror")) {
                String flag = tm.group(4);
                curMirror = flag == null || flag.isBlank() || Boolean.parseBoolean(flag);
            } else if (tm.group(5) != null) {
                String[] args = tm.group(5).split(",");
                List<Float> nums = new ArrayList<>();
                for (String raw : args) {
                    String s = raw.trim();
                    if (s.startsWith("\"") || s.contains("Dilation") || s.contains("CubeDeformation")) {
                        Matcher dM = Pattern.compile("(-?\\d+(?:\\.\\d+)?)[fFdD]?").matcher(s);
                        if ((s.contains("Dilation") || s.contains("CubeDeformation")) && dM.find()) {
                            nums.add(safeFloat(dM.group(1)));
                        }
                        continue;
                    }
                    if ("true".equals(s) || "false".equals(s)) continue;
                    nums.add(safeFloat(s));
                }
                if (nums.size() >= 6) {
                    float ox = nums.get(0);
                    float oy = nums.get(1);
                    float oz = nums.get(2);
                    float sx = nums.get(3);
                    float sy = nums.get(4);
                    float sz = nums.get(5);
                    float inflate = nums.size() >= 7 ? nums.get(6) : 0f;
                    out.add(new Cube(ox, oy, oz, sx, sy, sz, curUvX, curUvY, inflate, curMirror, pendingFaceUvs));
                }
                pendingFaceUvs = null;
            }
        }
        return maxTexIndex;
    }

    private static FaceUvSet parseFaceUvComment(String payload) {
        if (payload == null || payload.isBlank()) return null;
        int defaultTex = 0;
        Matcher tm = FUV_DEFAULT_TEX.matcher(payload);
        if (tm.find()) {
            defaultTex = Math.max(0, safeInt(tm.group(1), 0));
        }
        FaceUv north = null, south = null, east = null, west = null, up = null, down = null;
        int count = 0;
        Matcher fm = FUV_FACE_PAT.matcher(payload);
        while (fm.find()) {
            String key = fm.group(1);
            float u0 = safeFloat(fm.group(2));
            float v0 = safeFloat(fm.group(3));
            float u1 = safeFloat(fm.group(4));
            float v1 = safeFloat(fm.group(5));
            int rot = fm.group(6) != null ? safeInt(fm.group(6), 0) : 0;
            int texIdx = fm.group(7) != null ? Math.max(0, safeInt(fm.group(7), defaultTex)) : defaultTex;
            FaceUv face = new FaceUv(u0, v0, u1, v1, rot, texIdx);
            switch (key) {
                case "n" -> north = face;
                case "s" -> south = face;
                case "e" -> east = face;
                case "w" -> west = face;
                case "u" -> up = face;
                case "d" -> down = face;
            }
            count++;
        }
        return count > 0 ? new FaceUvSet(north, south, east, west, up, down) : null;
    }

    private static int findMatchingParen(String text, int openIdx) {
        int depth = 0;
        boolean inStr = false;
        boolean inComment = false;
        for (int i = openIdx; i < text.length(); i++) {
            char c = text.charAt(i);
            char next = i + 1 < text.length() ? text.charAt(i + 1) : '\0';
            if (!inStr && !inComment && c == '/' && next == '*') {
                inComment = true;
                i++;
                continue;
            }
            if (inComment) {
                if (c == '*' && next == '/') {
                    inComment = false;
                    i++;
                }
                continue;
            }
            if (c == '"' && (i == 0 || text.charAt(i - 1) != '\\')) {
                inStr = !inStr;
            } else if (!inStr) {
                if (c == '(') depth++;
                else if (c == ')') {
                    depth--;
                    if (depth == 0) return i;
                }
            }
        }
        return -1;
    }

    private static int safeInt(String raw, int fallback) {
        try {
            return Integer.parseInt(raw.trim());
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static float safeFloat(String raw) {
        if (raw == null) return 0f;
        String s = raw.trim().replaceAll("[fFdD]$", "");
        try {
            return Float.parseFloat(s);
        } catch (Exception ex) {
            return 0f;
        }
    }
}
