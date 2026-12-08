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

import java.util.UUID;

/**
 * Minecraft 26.3 RenderLayer that renders equipped 3D Ember Client Blockbench cosmetics
 * on BOTH the local player and other opted-in Ember Client players in-world.
 */
public final class EmberCosmeticRenderLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    private static final Identifier WHITE_TEX = Identifier.withDefaultNamespace("textures/misc/white.png");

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

        for (MultiplayerCosmeticSyncManager.EquippedCosmeticRenderData item : loadout.equipped()) {
            if (item.parsedModel() == null || item.parsedModel().isEmpty()) continue;

            Identifier tex = MultiplayerCosmeticSyncManager.getCosmeticTexture(item.id(), item.textureUrl());
            Identifier activeTex = tex != null ? tex : WHITE_TEX;
            int tintArgb = tex != null ? 0xFFFFFFFF : (0xFF000000 | item.previewColor());

            poseStack.pushPose();
            applyAnchorTransform(poseStack, model, item.transform().anchor());

            MultiplayerCosmeticSyncManager.ModelTransform tf = item.transform();
            poseStack.translate(tf.offsetX() / 16.0f, -tf.offsetY() / 16.0f, tf.offsetZ() / 16.0f);
            if (tf.rotY() != 0f) poseStack.rotate(Axis.YP.rotationDegrees(tf.rotY()));
            if (tf.rotX() != 0f) poseStack.rotate(Axis.XP.rotationDegrees(tf.rotX()));
            if (tf.rotZ() != 0f) poseStack.rotate(Axis.ZP.rotationDegrees(tf.rotZ()));
            if (tf.scale() != 1.0f) poseStack.scale(tf.scale(), tf.scale(), tf.scale());

            final JavaModelGeometryParser.ParsedModel parsed = item.parsedModel();
            final int light = packedLight;
            final int argb = tintArgb;

            nodeCollector.submitCustomGeometry(
                    poseStack,
                    RenderTypes.entityTranslucent(activeTex),
                    (pose, vc) -> {
                        PoseStack localStack = new PoseStack();
                        localStack.last().pose().set(pose.pose());
                        localStack.last().normal().set(pose.normal());
                        for (JavaModelGeometryParser.Bone rootBone : parsed.roots()) {
                            renderBone(localStack, vc, rootBone, parsed.textureWidth(), parsed.textureHeight(), light, argb);
                        }
                    }
            );

            poseStack.popPose();
        }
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
            int texW,
            int texH,
            int light,
            int argb
    ) {
        poseStack.pushPose();
        poseStack.translate(bone.pivotX / 16.0f, bone.pivotY / 16.0f, bone.pivotZ / 16.0f);
        if (bone.rotZ != 0f) poseStack.rotate(Axis.ZP.rotation(bone.rotZ));
        if (bone.rotY != 0f) poseStack.rotate(Axis.YP.rotation(bone.rotY));
        if (bone.rotX != 0f) poseStack.rotate(Axis.XP.rotation(bone.rotX));

        for (JavaModelGeometryParser.Cube cube : bone.cubes) {
            renderCube(poseStack.last(), vc, cube, texW, texH, light, argb);
        }
        for (JavaModelGeometryParser.Bone child : bone.children) {
            renderBone(poseStack, vc, child, texW, texH, light, argb);
        }
        poseStack.popPose();
    }

    private static void renderCube(
            PoseStack.Pose pose,
            VertexConsumer vc,
            JavaModelGeometryParser.Cube c,
            int texW,
            int texH,
            int light,
            int argb
    ) {
        float x0 = (c.originX() - c.inflate()) / 16.0f;
        float y0 = (c.originY() - c.inflate()) / 16.0f;
        float z0 = (c.originZ() - c.inflate()) / 16.0f;
        float x1 = (c.originX() + c.sizeX() + c.inflate()) / 16.0f;
        float y1 = (c.originY() + c.sizeY() + c.inflate()) / 16.0f;
        float z1 = (c.originZ() + c.sizeZ() + c.inflate()) / 16.0f;

        float dx = Math.abs(c.sizeX());
        float dy = Math.abs(c.sizeY());
        float dz = Math.abs(c.sizeZ());
        float u = c.uvX();
        float v = c.uvY();
        float tw = Math.max(1f, texW);
        float th = Math.max(1f, texH);

        // North (-Z)
        emitQuad(pose, vc,
                x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0,
                (u + dz) / tw, (v + dz) / th, (u + dz + dx) / tw, (v + dz + dy) / th,
                0f, 0f, -1f, light, argb);
        // South (+Z)
        emitQuad(pose, vc,
                x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
                (u + dz + dx + dz) / tw, (v + dz) / th, (u + dz + dx + dz + dx) / tw, (v + dz + dy) / th,
                0f, 0f, 1f, light, argb);
        // West (-X)
        emitQuad(pose, vc,
                x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0,
                u / tw, (v + dz) / th, (u + dz) / tw, (v + dz + dy) / th,
                -1f, 0f, 0f, light, argb);
        // East (+X)
        emitQuad(pose, vc,
                x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1,
                (u + dz + dx) / tw, (v + dz) / th, (u + dz + dx + dz) / tw, (v + dz + dy) / th,
                1f, 0f, 0f, light, argb);
        // Top (-Y)
        emitQuad(pose, vc,
                x1, y0, z1, x0, y0, z1, x0, y0, z0, x1, y0, z0,
                (u + dz) / tw, v / th, (u + dz + dx) / tw, (v + dz) / th,
                0f, -1f, 0f, light, argb);
        // Bottom (+Y)
        emitQuad(pose, vc,
                x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1,
                (u + dz + dx) / tw, v / th, (u + dz + dx + dx) / tw, (v + dz) / th,
                0f, 1f, 0f, light, argb);
    }

    private static void emitQuad(
            PoseStack.Pose pose,
            VertexConsumer vc,
            float x0, float y0, float z0,
            float x1, float y1, float z1,
            float x2, float y2, float z2,
            float x3, float y3, float z3,
            float u0, float v0, float u1, float v1,
            float nx, float ny, float nz,
            int light,
            int argb
    ) {
        vc.addVertex(pose, x0, y0, z0).setColor(argb).setUv(u0, v0).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x1, y1, z1).setColor(argb).setUv(u1, v0).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x2, y2, z2).setColor(argb).setUv(u1, v1).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x3, y3, z3).setColor(argb).setUv(u0, v1).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
    }
}
