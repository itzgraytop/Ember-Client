package com.emberclient.mixin;

import com.emberclient.EmberClientMod;
import com.emberclient.cape.EmberCapeManager;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.util.SkinTextures;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Provides Ember Client custom cape textures ONLY when:
 * 1. The Ember Capes module is enabled, AND
 * 2. The player does NOT already have an official Mojang/Microsoft cape (respectMojangCapes).
 */
@Mixin(AbstractClientPlayerEntity.class)
public abstract class CapeTextureMixin {
    @Inject(method = "getSkinTextures", at = @At("RETURN"), cancellable = true)
    private void ember$injectCape(CallbackInfoReturnable<SkinTextures> cir) {
        if (!EmberClientMod.getConfig().modules.capes.enabled) return;
        SkinTextures current = cir.getReturnValue();
        // Never overwrite official Mojang/Microsoft capes
        if (current.capeTexture() != null) return;

        AbstractClientPlayerEntity self = (AbstractClientPlayerEntity) (Object) this;
        Identifier emberCape = EmberCapeManager.getCapeTextureFor(self.getUuid());
        if (emberCape == null) return;

        cir.setReturnValue(new SkinTextures(
                current.texture(),
                current.textureUrl(),
                emberCape,
                current.elytraTexture() != null ? current.elytraTexture() : emberCape,
                current.model(),
                current.secure()
        ));
    }
}
