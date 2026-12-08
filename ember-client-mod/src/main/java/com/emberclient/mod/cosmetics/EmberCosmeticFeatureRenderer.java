package com.emberclient.mod.cosmetics;

import com.emberclient.mod.EmberClientMod;
import com.emberclient.mod.module.impl.CapeDisplayModule;
import net.minecraft.client.model.ModelPart;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.OverlayTexture;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.entity.feature.FeatureRenderer;
import net.minecraft.client.render.entity.feature.FeatureRendererContext;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.RotationAxis;
import org.joml.Matrix4f;

/**
 * Renders equipped 3D Ember Client cosmetics (Blockbench/Java models + PNG textures)
 * on BOTH the local player and other opted-in Ember Client players in-world.
 */
public final class EmberCosmeticFeatureRenderer
        extends FeatureRenderer<AbstractClientPlayerEntity, PlayerEntityModel<AbstractClientPlayerEntity>> {

    private static final Identifier WHITE_TEX = Identifier.of("minecraft", "textures/misc/white.png");

    public EmberCosmeticFeatureRenderer(
            FeatureRendererContext<AbstractClientPlayerEntity, PlayerEntityModel<AbstractClientPlayerEntity>> context
    ) {
        super(context);
    }

    @Override
    public void render(
            MatrixStack matrices,
            VertexConsumerProvider vertexConsumers,
            int light,
            AbstractClientPlayerEntity player,
            float limbAngle,
            float limbDistance,
            float tickDelta,
            float animationProgress,
            float headYaw,
            float headPitch
    ) {
        if (player == null || player.isInvisible()) return;
        CapeDisplayModule mod = EmberClientMod.getModuleManager() != null
                ? EmberClientMod.getModuleManager().getByType(CapeDisplayModule.class)
                : null;
        if (mod != null && !mod.isEnabled()) return;

        MultiplayerCosmeticSyncManager.PlayerLoadout loadout =
                MultiplayerCosmeticSyncManager.getPlayerLoadout(player.getUuid());
        if (loadout == null || !loadout.optedIn() || loadout.equipped().isEmpty()) {
            return;
        }

        PlayerEntityModel<AbstractClientPlayerEntity> model = getContextModel();

        for (MultiplayerCosmeticSyncManager.EquippedCosmeticRenderData item : loadout.equipped()) {
            if (item.parsedModel() == null || item.parsedModel().isEmpty()) continue;

            Identifier tex = MultiplayerCosmeticSyncManager.getCosmeticTexture(item.id(), item.textureUrl());
            Identifier activeTex = tex != null ? tex : WHITE_TEX;
            int tintArgb = tex != null ? 0xFFFFFFFF : (0xFF000000 | item.previewColor());

            VertexConsumer vc = vertexConsumers.getBuffer(RenderLayer.getEntityTranslucent(activeTex));

            matrices.push();
            applyAnchorTransform(matrices, model, item.transform().anchor());

            // Apply modelTransform offsets (in Minecraft pixels / 16) + rotations (degrees) + scale
            MultiplayerCosmeticSyncManager.ModelTransform tf = item.transform();
            matrices.translate(tf.offsetX() / 16.0f, -tf.offsetY() / 16.0f, tf.offsetZ() / 16.0f);
            if (tf.rotY() != 0f) matrices.multiply(RotationAxis.POSITIVE_Y.rotationDegrees(tf.rotY()));
            if (tf.rotX() != 0f) matrices.multiply(RotationAxis.POSITIVE_X.rotationDegrees(tf.rotX()));
            if (tf.rotZ() != 0f) matrices.multiply(RotationAxis.POSITIVE_Z.rotationDegrees(tf.rotZ()));
            if (tf.scale() != 1.0f) matrices.scale(tf.scale(), tf.scale(), tf.scale());

            int texW = item.parsedModel().textureWidth();
            int texH = item.parsedModel().textureHeight();
            for (JavaModelGeometryParser.Bone rootBone : item.parsedModel().roots()) {
                renderBone(matrices, vc, rootBone, texW, texH, light, tintArgb);
            }

            matrices.pop();
        }
    }

    private static void applyAnchorTransform(
            MatrixStack matrices,
            PlayerEntityModel<AbstractClientPlayerEntity> model,
            String anchor
    ) {
        ModelPart part = switch (anchor == null ? "body" : anchor.toLowerCase()) {
            case "head" -> model.head;
            case "left_arm" -> model.leftArm;
            case "right_arm" -> model.rightArm;
            case "left_leg" -> model.leftLeg;
            case "right_leg" -> model.rightLeg;
            default -> model.body;
        };
        part.rotate(matrices);
    }

    private static void renderBone(
            MatrixStack matrices,
            VertexConsumer vc,
            JavaModelGeometryParser.Bone bone,
            int texW,
            int texH,
            int light,
            int argb
    ) {
        matrices.push();
        matrices.translate(bone.pivotX / 16.0f, bone.pivotY / 16.0f, bone.pivotZ / 16.0f);
        if (bone.rotZ != 0f) matrices.multiply(RotationAxis.POSITIVE_Z.rotation(bone.rotZ));
        if (bone.rotY != 0f) matrices.multiply(RotationAxis.POSITIVE_Y.rotation(bone.rotY));
        if (bone.rotX != 0f) matrices.multiply(RotationAxis.POSITIVE_X.rotation(bone.rotX));

        for (JavaModelGeometryParser.Cube cube : bone.cubes) {
            renderCube(matrices, vc, cube, texW, texH, light, argb);
        }
        for (JavaModelGeometryParser.Bone child : bone.children) {
            renderBone(matrices, vc, child, texW, texH, light, argb);
        }
        matrices.pop();
    }

    private static void renderCube(
            MatrixStack matrices,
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

        MatrixStack.Entry entry = matrices.peek();

        // Standard Minecraft box UV layout (East, West, Up, Down, North, South)
        // North (-Z)
        emitQuad(entry, vc,
                x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0,
                (u + dz) / tw, (v + dz) / th, (u + dz + dx) / tw, (v + dz + dy) / th,
                0f, 0f, -1f, light, argb);
        // South (+Z)
        emitQuad(entry, vc,
                x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
                (u + dz + dx + dz) / tw, (v + dz) / th, (u + dz + dx + dz + dx) / tw, (v + dz + dy) / th,
                0f, 0f, 1f, light, argb);
        // West (-X)
        emitQuad(entry, vc,
                x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0,
                u / tw, (v + dz) / th, (u + dz) / tw, (v + dz + dy) / th,
                -1f, 0f, 0f, light, argb);
        // East (+X)
        emitQuad(entry, vc,
                x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1,
                (u + dz + dx) / tw, (v + dz) / th, (u + dz + dx + dz) / tw, (v + dz + dy) / th,
                1f, 0f, 0f, light, argb);
        // Top (-Y in entity space)
        emitQuad(entry, vc,
                x1, y0, z1, x0, y0, z1, x0, y0, z0, x1, y0, z0,
                (u + dz) / tw, v / th, (u + dz + dx) / tw, (v + dz) / th,
                0f, -1f, 0f, light, argb);
        // Bottom (+Y in entity space)
        emitQuad(entry, vc,
                x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1,
                (u + dz + dx) / tw, v / th, (u + dz + dx + dx) / tw, (v + dz) / th,
                0f, 1f, 0f, light, argb);
    }

    private static void emitQuad(
            MatrixStack.Entry entry,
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
        Matrix4f mat = entry.getPositionMatrix();
        vc.vertex(mat, x0, y0, z0).color(argb).texture(u0, v0).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(entry, nx, ny, nz);
        vc.vertex(mat, x1, y1, z1).color(argb).texture(u1, v0).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(entry, nx, ny, nz);
        vc.vertex(mat, x2, y2, z2).color(argb).texture(u1, v1).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(entry, nx, ny, nz);
        vc.vertex(mat, x3, y3, z3).color(argb).texture(u0, v1).overlay(OverlayTexture.DEFAULT_UV).light(light).normal(entry, nx, ny, nz);
    }
}
