package com.emberclient.mod.mixin;

import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.util.SkinTextures;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(AbstractClientPlayerEntity.class)
public abstract class CapeTextureMixin {
    @Inject(method = "getSkinTextures", at = @At("RETURN"), cancellable = true)
    private void emberclient$applyEmberCape(CallbackInfoReturnable<SkinTextures> cir) {
        SkinTextures current = cir.getReturnValue();
        if (current == null) return;

        AbstractClientPlayerEntity self = (AbstractClientPlayerEntity) (Object) this;
        Identifier emberCape = EmberCapeTextureCache.getCapeTextureFor(self.getUuid());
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
