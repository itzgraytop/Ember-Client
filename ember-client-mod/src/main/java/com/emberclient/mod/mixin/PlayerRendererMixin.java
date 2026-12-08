package com.emberclient.mod.mixin;

import com.emberclient.mod.cosmetics.EmberCosmeticFeatureRenderer;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.entity.EntityRendererFactory;
import net.minecraft.client.render.entity.LivingEntityRenderer;
import net.minecraft.client.render.entity.PlayerEntityRenderer;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Registers EmberCosmeticFeatureRenderer on PlayerEntityRenderer so both the local
 * player and other opted-in Ember Client players display equipped 3D cosmetics in-world.
 */
@Mixin(PlayerEntityRenderer.class)
public abstract class PlayerRendererMixin
        extends LivingEntityRenderer<AbstractClientPlayerEntity, PlayerEntityModel<AbstractClientPlayerEntity>> {

    protected PlayerRendererMixin(
            EntityRendererFactory.Context ctx,
            PlayerEntityModel<AbstractClientPlayerEntity> model,
            float shadowRadius
    ) {
        super(ctx, model, shadowRadius);
    }

    @Inject(method = "<init>", at = @At("TAIL"))
    private void emberclient$addCosmeticsLayer(EntityRendererFactory.Context ctx, boolean slim, CallbackInfo ci) {
        this.addFeature(new EmberCosmeticFeatureRenderer(this));
    }
}
