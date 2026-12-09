package com.emberclient.mod.mixin;

import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(AbstractClientPlayer.class)
public abstract class CapeTextureMixin {
    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
    private void emberclient$applyEmberCape(CallbackInfoReturnable<PlayerSkin> cir) {
        PlayerSkin current = cir.getReturnValue();
        if (current == null) return;

        AbstractClientPlayer self = (AbstractClientPlayer) (Object) this;
        Identifier emberCape = EmberCapeTextureCache.getCapeTextureFor(self.getUUID());
        if (emberCape == null) return;

        ClientAsset.Texture capeAsset = new ClientAsset.ResourceTexture(emberCape, emberCape);
        cir.setReturnValue(new PlayerSkin(
                current.body(),
                capeAsset,
                current.elytra() != null ? current.elytra() : capeAsset,
                current.model(),
                current.secure()
        ));
    }
}
