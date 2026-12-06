package com.emberclient.mixin;

import com.emberclient.EmberClientMod;
import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(GameRenderer.class)
public class ZoomFovMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void ember$applyZoomFov(CallbackInfoReturnable<Double> cir) {
        if (EmberClientMod.isZooming()) {
            double factor = Math.max(1.5, Math.min(8.0, EmberClientMod.getConfig().modules.zoom.zoomFactor));
            cir.setReturnValue(cir.getReturnValue() / factor);
        }
    }
}
