package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.emberclient.mod.module.impl.CapeDisplayModule;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Minecraft 26.3 RenderLayer that renders equipped 3D Ember Client Blockbench cosmetics
 * (including Generic Models, multi-texture models, per-face UVs, flat double-sided planes,
 * and Blockbench keyframe animations) on BOTH the local player and other opted-in Ember players.
 */
public final class EmberCosmeticRenderLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    private static final Identifier WHITE_TEX = Identifier.withDefaultNamespace("textures/misc/white.png");
    private static final long ANIM_EPOCH_MS = System.currentTimeMillis();

    private record BoneAnimDelta(
            float rotXRad, float rotYRad, float rotZRad,
            float posX, float posY, float posZ,
            float scaleX, float scaleY, float scaleZ
    ) {}

    public EmberCosmeticRenderLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
        super(parent);
    }

    @Override
    public void submit(
            PoseStack poseStack,
            SubmitNodeCollector nodeCollector,
            int packedLight,
            AvatarRenderState state,
            float yRot,
            float xRot
    ) {
        if (state == null || state.isInvisible) return;
        CapeDisplayModule mod = EmberClientMod.getModuleManager() != null
                ? EmberClientMod.getModuleManager().getByType(CapeDisplayModule.class)
                : null;
        if (mod != null && !mod.isEnabled()) return;

        UUID uuid = MultiplayerCosmeticSyncManager.resolveEntityUuid(state.id);
        if (uuid == null) return;

        MultiplayerCosmeticSyncManager.PlayerLoadout loadout =
                MultiplayerCosmeticSyncManager.getPlayerLoadout(uuid);
        if (loadout == null || !loadout.optedIn() || loadout.equipped().isEmpty()) {
            return;
        }

        PlayerModel model = getParentModel();
        float elapsedSec = (System.currentTimeMillis() - ANIM_EPOCH_MS) * 0.001f;

        for (MultiplayerCosmeticSyncManager.EquippedCosmeticRenderData item : loadout.equipped()) {
            JavaModelGeometryParser.ParsedModel parsed = item.parsedModel();
            if (parsed == null || parsed.isEmpty()) continue;

            Map<String, BoneAnimDelta> boneAnims = evaluateAnimation(item.animations(), elapsedSec);

            poseStack.pushPose();
            applyAnchorTransform(poseStack, model, item.transform().anchor());

            MultiplayerCosmeticSyncManager.ModelTransform tf = item.transform();
            float cx = parsed.centerX() / 16.0f;
            float cy = parsed.centerY() / 16.0f;
            float cz = parsed.centerZ() / 16.0f;

            poseStack.translate(cx + tf.offsetX() / 16.0f, cy - tf.offsetY() / 16.0f, cz + tf.offsetZ() / 16.0f);
            if (tf.rotZ() != 0f) poseStack.rotate(Axis.ZP.rotationDegrees(tf.rotZ()));
            if (tf.rotY() != 0f) poseStack.rotate(Axis.YP.rotationDegrees(tf.rotY()));
            if (tf.rotX() != 0f) poseStack.rotate(Axis.XP.rotationDegrees(tf.rotX()));
            if (tf.scale() != 1.0f) poseStack.scale(tf.scale(), tf.scale(), tf.scale());
            poseStack.translate(-cx, -cy, -cz);

            List<MultiplayerCosmeticSyncManager.TextureSlot> slots = item.textures();
            int passCount = Math.max(1, parsed.maxTextureIndex() + 1);
            final int light = packedLight;

            for (int texPass = 0; texPass < passCount; texPass++) {
                MultiplayerCosmeticSyncManager.TextureSlot slot = findSlot(slots, texPass);
                String texUrl = slot != null ? slot.url() : (texPass == 0 ? item.textureUrl() : null);
                Identifier tex = MultiplayerCosmeticSyncManager.getCosmeticTexture(item.id(), texPass, texUrl);
                if (tex == null && texPass > 0 && !slots.isEmpty()) {
                    // Fallback to primary texture while secondary texture finishes async download
                    MultiplayerCosmeticSyncManager.TextureSlot primary = findSlot(slots, 0);
                    tex = MultiplayerCosmeticSyncManager.getCosmeticTexture(
                            item.id(), 0, primary != null ? primary.url() : item.textureUrl()
                    );
                }

                Identifier activeTex = tex != null ? tex : WHITE_TEX;
                int tintArgb = tex != null ? 0xFFFFFFFF : (0xFF000000 | item.previewColor());
                int uvW = (slot != null && slot.uvWidth() > 0) ? slot.uvWidth() : parsed.textureWidth();
                int uvH = (slot != null && slot.uvHeight() > 0) ? slot.uvHeight() : parsed.textureHeight();

                final int filterTexIdx = texPass;
                final int passUvW = Math.max(1, uvW);
                final int passUvH = Math.max(1, uvH);
                final int argb = tintArgb;
                final Map<String, BoneAnimDelta> animsSnapshot = boneAnims;

                nodeCollector.submitCustomGeometry(
                        poseStack,
                        RenderTypes.entityTranslucent(activeTex),
                        (pose, vc) -> {
                            PoseStack localStack = new PoseStack();
                            localStack.last().pose().set(pose.pose());
                            localStack.last().normal().set(pose.normal());
                            for (JavaModelGeometryParser.Bone rootBone : parsed.roots()) {
                                renderBone(localStack, vc, rootBone, filterTexIdx, passUvW, passUvH, light, argb, animsSnapshot);
                            }
                        }
                );
            }

            poseStack.popPose();
        }
    }

    private static MultiplayerCosmeticSyncManager.TextureSlot findSlot(
            List<MultiplayerCosmeticSyncManager.TextureSlot> slots,
            int targetIdx
    ) {
        if (slots == null || slots.isEmpty()) return null;
        for (MultiplayerCosmeticSyncManager.TextureSlot s : slots) {
            if (s.index() == targetIdx) return s;
        }
        return targetIdx < slots.size() ? slots.get(targetIdx) : null;
    }

    private static void applyAnchorTransform(PoseStack poseStack, PlayerModel model, String anchor) {
        ModelPart part = switch (anchor == null ? "body" : anchor.toLowerCase()) {
            case "head" -> model.head;
            case "left_arm" -> model.leftArm;
            case "right_arm" -> model.rightArm;
            case "left_leg" -> model.leftLeg;
            case "right_leg" -> model.rightLeg;
            default -> model.body;
        };
        part.translateAndRotate(poseStack);
    }

    private static void renderBone(
            PoseStack poseStack,
            VertexConsumer vc,
            JavaModelGeometryParser.Bone bone,
            int filterTexIdx,
            int texW,
            int texH,
            int light,
            int argb,
            Map<String, BoneAnimDelta> anims
    ) {
        poseStack.pushPose();
        BoneAnimDelta delta = lookupBoneAnim(anims, bone.name);

        float pivX = bone.pivotX + (delta != null ? delta.posX() : 0f);
        float pivY = bone.pivotY + (delta != null ? delta.posY() : 0f);
        float pivZ = bone.pivotZ + (delta != null ? delta.posZ() : 0f);
        poseStack.translate(pivX / 16.0f, pivY / 16.0f, pivZ / 16.0f);

        float rx = bone.rotX + (delta != null ? delta.rotXRad() : 0f);
        float ry = bone.rotY + (delta != null ? delta.rotYRad() : 0f);
        float rz = bone.rotZ + (delta != null ? delta.rotZRad() : 0f);
        if (rz != 0f) poseStack.rotate(Axis.ZP.rotation(rz));
        if (ry != 0f) poseStack.rotate(Axis.YP.rotation(ry));
        if (rx != 0f) poseStack.rotate(Axis.XP.rotation(rx));

        if (delta != null && (delta.scaleX() != 1f || delta.scaleY() != 1f || delta.scaleZ() != 1f)) {
            poseStack.scale(delta.scaleX(), delta.scaleY(), delta.scaleZ());
        }

        for (JavaModelGeometryParser.Cube cube : bone.cubes) {
            renderCube(poseStack.last(), vc, cube, filterTexIdx, texW, texH, light, argb);
        }
        for (JavaModelGeometryParser.Bone child : bone.children) {
            renderBone(poseStack, vc, child, filterTexIdx, texW, texH, light, argb, anims);
        }
        poseStack.popPose();
    }

    private static void renderCube(
            PoseStack.Pose pose,
            VertexConsumer vc,
            JavaModelGeometryParser.Cube c,
            int filterTexIdx,
            int texW,
            int texH,
            int light,
            int argb
    ) {
        float dx = Math.abs(c.sizeX());
        float dy = Math.abs(c.sizeY());
        float dz = Math.abs(c.sizeZ());
        boolean isFlatX = dx < 1e-4f;
        boolean isFlatY = dy < 1e-4f;
        boolean isFlatZ = dz < 1e-4f;

        float x0 = (c.originX() - c.inflate()) / 16.0f;
        float y0 = (c.originY() - c.inflate()) / 16.0f;
        float z0 = (c.originZ() - c.inflate()) / 16.0f;
        float x1 = (c.originX() + c.sizeX() + c.inflate()) / 16.0f;
        float y1 = (c.originY() + c.sizeY() + c.inflate()) / 16.0f;
        float z1 = (c.originZ() + c.sizeZ() + c.inflate()) / 16.0f;

        float u = c.uvX();
        float v = c.uvY();
        float tw = Math.max(1f, texW);
        float th = Math.max(1f, texH);
        JavaModelGeometryParser.FaceUvSet fuv = c.faceUvs();

        // North (-Z)
        if (!isFlatX && !isFlatY) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.north() : null,
                    x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0,
                    u + dz, v + dz, u + dz + dx, v + dz + dy,
                    0f, 0f, -1f, tw, th, light, argb, isFlatZ, c.mirror());
        }
        // South (+Z)
        if (!isFlatX && !isFlatY) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.south() : null,
                    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
                    u + dz + dx + dz, v + dz, u + dz + dx + dz + dx, v + dz + dy,
                    0f, 0f, 1f, tw, th, light, argb, isFlatZ, c.mirror());
        }
        // West (-X)
        if (!isFlatZ && !isFlatY) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.west() : null,
                    x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0,
                    u, v + dz, u + dz, v + dz + dy,
                    -1f, 0f, 0f, tw, th, light, argb, isFlatX, c.mirror());
        }
        // East (+X)
        if (!isFlatZ && !isFlatY) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.east() : null,
                    x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1,
                    u + dz + dx, v + dz, u + dz + dx + dz, v + dz + dy,
                    1f, 0f, 0f, tw, th, light, argb, isFlatX, c.mirror());
        }
        // Up / Top (-Y in entity space)
        if (!isFlatX && !isFlatZ) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.up() : null,
                    x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1,
                    u + dz, v, u + dz + dx, v + dz,
                    0f, -1f, 0f, tw, th, light, argb, isFlatY, c.mirror());
        }
        // Down / Bottom (+Y in entity space)
        if (!isFlatX && !isFlatZ) {
            emitFaceWithUv(pose, vc, filterTexIdx, fuv != null ? fuv.down() : null,
                    x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0,
                    u + dz + dx, v, u + dz + dx + dx, v + dz,
                    0f, 1f, 0f, tw, th, light, argb, isFlatY, c.mirror());
        }
    }

    private static void emitFaceWithUv(
            PoseStack.Pose pose,
            VertexConsumer vc,
            int filterTexIdx,
            JavaModelGeometryParser.FaceUv faceUv,
            float x0, float y0, float z0,
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float boxU0, float boxV0, float boxU1, float boxV1,
            float nx, float ny, float nz,
            float tw, float th,
            int light,
            int argb,
            boolean doubleSided,
            boolean mirrorBox
    ) {
        int faceTex = faceUv != null ? faceUv.textureIndex() : 0;
        if (faceTex != filterTexIdx) return;

        float u0, v0, u1, v1;
        int rotDeg = 0;
        if (faceUv != null) {
            u0 = faceUv.u0() / tw;
            v0 = faceUv.v0() / th;
            u1 = faceUv.u1() / tw;
            v1 = faceUv.v1() / th;
            rotDeg = faceUv.rotation();
        } else {
            u0 = (mirrorBox ? boxU1 : boxU0) / tw;
            v0 = boxV0 / th;
            u1 = (mirrorBox ? boxU0 : boxU1) / tw;
            v1 = boxV1 / th;
        }

        if (Math.abs(u1 - u0) < 1e-6f || Math.abs(v1 - v0) < 1e-6f) return;

        float[][] corners = {{u0, v0}, {u1, v0}, {u1, v1}, {u0, v1}};
        int steps = (((Math.round(rotDeg / 90f) % 4) + 4) % 4);
        float[] c0 = corners[steps % 4];
        float[] c1 = corners[(1 + steps) % 4];
        float[] c2 = corners[(2 + steps) % 4];
        float[] c3 = corners[(3 + steps) % 4];

        if (doubleSided) {
            // Front face nudged +0.0004 outward, reverse face -0.0002 inward so opaque faces
            // win on their native side while single-sided-painted planes show cleanly on both sides
            float frontEps = 0.0004f;
            float backEps = 0.0002f;
            emitQuadCorners(pose, vc,
                    x0 + nx * frontEps, y0 + ny * frontEps, z0 + nz * frontEps,
                    x1 + nx * frontEps, y1 + ny * frontEps, z1 + nz * frontEps,
                    x2 + nx * frontEps, y2 + ny * frontEps, z2 + nz * frontEps,
                    x3 + nx * frontEps, y3 + ny * frontEps, z3 + nz * frontEps,
                    c0[0], c0[1], c1[0], c1[1], c2[0], c2[1], c3[0], c3[1],
                    nx, ny, nz, light, argb);
            emitQuadCorners(pose, vc,
                    x3 - nx * backEps, y3 - ny * backEps, z3 - nz * backEps,
                    x2 - nx * backEps, y2 - ny * backEps, z2 - nz * backEps,
                    x1 - nx * backEps, y1 - ny * backEps, z1 - nz * backEps,
                    x0 - nx * backEps, y0 - ny * backEps, z0 - nz * backEps,
                    c3[0], c3[1], c2[0], c2[1], c1[0], c1[1], c0[0], c0[1],
                    -nx, -ny, -nz, light, argb);
        } else {
            emitQuadCorners(pose, vc, x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3,
                    c0[0], c0[1], c1[0], c1[1], c2[0], c2[1], c3[0], c3[1],
                    nx, ny, nz, light, argb);
        }
    }

    private static void emitQuadCorners(
            PoseStack.Pose pose,
            VertexConsumer vc,
            float x0, float y0, float z0,
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float u0, float v0,
            float u1, float v1,
            float u2, float v2,
            float u3, float v3,
            float nx, float ny, float nz,
            int light,
            int argb
    ) {
        vc.addVertex(pose, x0, y0, z0).setColor(argb).setUv(u0, v0).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x1, y1, z1).setColor(argb).setUv(u1, v1).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x2, y2, z2).setColor(argb).setUv(u2, v2).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x3, y3, z3).setColor(argb).setUv(u3, v3).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
    }

    private static Map<String, BoneAnimDelta> evaluateAnimation(
            List<MultiplayerCosmeticSyncManager.ModelAnimation> animations,
            float elapsedSec
    ) {
        if (animations == null || animations.isEmpty()) return null;
        MultiplayerCosmeticSyncManager.ModelAnimation anim = animations.get(0);
        if (anim == null || anim.bones().isEmpty()) return null;

        float len = Math.max(0.05f, anim.length());
        float t = "loop".equals(anim.loop())
                ? ((elapsedSec % len) + len) % len
                : Math.min(len, Math.max(0f, elapsedSec));
        float d2r = (float) (Math.PI / 180.0);

        Map<String, BoneAnimDelta> map = new HashMap<>();
        for (MultiplayerCosmeticSyncManager.BoneAnim b : anim.bones()) {
            float[] rotDeg = sampleChannel(b.rotation(), t, 0f);
            float[] posBb = sampleChannel(b.position(), t, 0f);
            float[] scl = sampleChannel(b.scale(), t, 1f);
            BoneAnimDelta delta = new BoneAnimDelta(
                    -rotDeg[0] * d2r, rotDeg[1] * d2r, -rotDeg[2] * d2r,
                    posBb[0], -posBb[1], posBb[2],
                    scl[0], scl[1], scl[2]
            );
            String k = b.boneName().trim().toLowerCase();
            map.put(k, delta);
            map.put(k.replaceAll("[^a-z0-9_]", "_"), delta);
        }
        return map;
    }

    private static BoneAnimDelta lookupBoneAnim(Map<String, BoneAnimDelta> anims, String boneName) {
        if (anims == null || boneName == null) return null;
        String key = boneName.trim().toLowerCase();
        BoneAnimDelta d = anims.get(key);
        return d != null ? d : anims.get(key.replaceAll("[^a-z0-9_]", "_"));
    }

    private static float[] sampleChannel(
            List<MultiplayerCosmeticSyncManager.AnimKeyframe> kfs,
            float timeSec,
            float def
    ) {
        if (kfs == null || kfs.isEmpty()) return new float[]{def, def, def};
        if (kfs.size() == 1 || timeSec <= kfs.get(0).time()) {
            MultiplayerCosmeticSyncManager.AnimKeyframe f = kfs.get(0);
            return new float[]{f.x(), f.y(), f.z()};
        }
        MultiplayerCosmeticSyncManager.AnimKeyframe last = kfs.get(kfs.size() - 1);
        if (timeSec >= last.time()) {
            return new float[]{last.x(), last.y(), last.z()};
        }
        int idx = 0;
        for (int i = 0; i < kfs.size() - 1; i++) {
            if (timeSec >= kfs.get(i).time() && timeSec <= kfs.get(i + 1).time()) {
                idx = i;
                break;
            }
        }
        MultiplayerCosmeticSyncManager.AnimKeyframe k1 = kfs.get(idx);
        MultiplayerCosmeticSyncManager.AnimKeyframe k2 = kfs.get(idx + 1);
        if ("step".equals(k1.interpolation())) {
            return new float[]{k1.x(), k1.y(), k1.z()};
        }
        float dt = Math.max(1e-6f, k2.time() - k1.time());
        float rawT = Math.max(0f, Math.min(1f, (timeSec - k1.time()) / dt));
        if ("catmullrom".equals(k1.interpolation()) && kfs.size() >= 3) {
            MultiplayerCosmeticSyncManager.AnimKeyframe k0 = kfs.get(Math.max(0, idx - 1));
            MultiplayerCosmeticSyncManager.AnimKeyframe k3 = kfs.get(Math.min(kfs.size() - 1, idx + 2));
            return new float[]{
                    catmullRom(k0.x(), k1.x(), k2.x(), k3.x(), rawT),
                    catmullRom(k0.y(), k1.y(), k2.y(), k3.y(), rawT),
                    catmullRom(k0.z(), k1.z(), k2.z(), k3.z(), rawT)
            };
        }
        float t = "bezier".equals(k1.interpolation()) ? rawT * rawT * (3f - 2f * rawT) : rawT;
        return new float[]{
                k1.x() + (k2.x() - k1.x()) * t,
                k1.y() + (k2.y() - k1.y()) * t,
                k1.z() + (k2.z() - k1.z()) * t
        };
    }

    private static float catmullRom(float p0, float p1, float p2, float p3, float t) {
        float t2 = t * t;
        float t3 = t2 * t;
        return 0.5f * (2f * p1
                + (-p0 + p2) * t
                + (2f * p0 - 5f * p1 + 4f * p2 - p3) * t2
                + (-p0 + 3f * p1 - 3f * p2 + p3) * t3);
    }
}
