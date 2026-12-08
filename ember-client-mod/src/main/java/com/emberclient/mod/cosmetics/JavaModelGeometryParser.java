package com.emberclient.mod.cosmetics;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure-Java parser for Blockbench-exported Minecraft entity models (.java),
 * supporting Fabric Yarn (ModelPartBuilder.create().uv().cuboid() + ModelTransform.of/pivot)
 * and Mojmap/Forge (CubeListBuilder.create().texOffs().addBox() + PartPose.offsetAndRotation).
 * Safe against untrusted or malformed source strings (never compiles or executes code).
 */
public final class JavaModelGeometryParser {
    public record Cube(
            float originX, float originY, float originZ,
            float sizeX, float sizeY, float sizeZ,
            int uvX, int uvY,
            float inflate,
            boolean mirror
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

    public record ParsedModel(int textureWidth, int textureHeight, List<Bone> roots) {
        public boolean isEmpty() {
            return roots.isEmpty();
        }
    }

    private static final Pattern TEX_OF = Pattern.compile("(?:TexturedModelData\\.of|LayerDefinition\\.create)\\s*\\([^,]+,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)");
    private static final Pattern TEX_WH_W = Pattern.compile("\\b(?:textureWidth|texWidth)\\s*=\\s*(\\d+)");
    private static final Pattern TEX_WH_H = Pattern.compile("\\b(?:textureHeight|texHeight)\\s*=\\s*(\\d+)");

    private static final Pattern ADD_CHILD_START = Pattern.compile(
            "(?:(\\w+)\\s*=\\s*)?(\\w+)\\.(?:addChild|addOrReplaceChild)\\s*\\(\\s*\"([^\"]+)\"\\s*,"
    );

    private static final Pattern UV_PAT = Pattern.compile("\\.(?:uv|texOffs)\\s*\\(\\s*(-?\\d+)\\s*,\\s*(-?\\d+)\\s*\\)");
    private static final Pattern MIRROR_PAT = Pattern.compile("\\.(?:mirrored|mirror)\\s*\\(\\s*(true|false)?\\s*\\)");
    private static final Pattern CUBOID_PAT = Pattern.compile(
            "\\.(?:cuboid|addBox)\\s*\\(([^)]+)\\)"
    );
    private static final Pattern TRANSFORM_OF = Pattern.compile(
            "(?:ModelTransform\\.of|PartPose\\.offsetAndRotation)\\s*\\(\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^,]+),\\s*([^)]+)\\)"
    );
    private static final Pattern TRANSFORM_PIVOT = Pattern.compile(
            "(?:ModelTransform\\.pivot|PartPose\\.offset)\\s*\\(\\s*([^,]+),\\s*([^,]+),\\s*([^)]+)\\)"
    );

    private JavaModelGeometryParser() {}

    public static ParsedModel parse(String javaSource, int fallbackTexW, int fallbackTexH) {
        int texW = fallbackTexW > 0 ? fallbackTexW : 64;
        int texH = fallbackTexH > 0 ? fallbackTexH : 64;
        if (javaSource == null || javaSource.isBlank()) {
            return new ParsedModel(texW, texH, List.of());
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

        Matcher m = ADD_CHILD_START.matcher(javaSource);
        while (m.find() && allBones.size() < 96) {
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
            parseCubes(callBody, bone.cubes);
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

        return new ParsedModel(Math.max(1, texW), Math.max(1, texH), roots);
    }

    private static void parseCubes(String body, List<Cube> out) {
        // Walk sequentially through uv / mirror / cuboid calls so each cube inherits the latest UV
        int curUvX = 0;
        int curUvY = 0;
        boolean curMirror = false;

        Pattern tokenPat = Pattern.compile(
                "\\.(?:uv|texOffs)\\s*\\(\\s*(-?\\d+)\\s*,\\s*(-?\\d+)\\s*\\)" +
                        "|\\.(?:mirrored|mirror)\\s*\\(\\s*(true|false)?\\s*\\)" +
                        "|\\.(?:cuboid|addBox)\\s*\\(([^)]+)\\)"
        );
        Matcher tm = tokenPat.matcher(body);
        while (tm.find() && out.size() < 256) {
            if (tm.group(1) != null) {
                curUvX = safeInt(tm.group(1), 0);
                curUvY = safeInt(tm.group(2), 0);
            } else if (tm.group(0).contains("mirror")) {
                String flag = tm.group(3);
                curMirror = flag == null || flag.isBlank() || Boolean.parseBoolean(flag);
            } else if (tm.group(4) != null) {
                String[] args = tm.group(4).split(",");
                List<Float> nums = new ArrayList<>();
                for (String raw : args) {
                    String s = raw.trim();
                    if (s.startsWith("\"") || s.contains("Dilation") || s.contains("CubeDeformation")) {
                        // Extract dilation float if present: new Dilation(0.25F)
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
                    out.add(new Cube(ox, oy, oz, sx, sy, sz, curUvX, curUvY, inflate, curMirror));
                }
            }
        }
    }

    private static int findMatchingParen(String text, int openIdx) {
        int depth = 0;
        boolean inStr = false;
        for (int i = openIdx; i < text.length(); i++) {
            char c = text.charAt(i);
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
