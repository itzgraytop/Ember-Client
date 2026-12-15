package com.emberclient.mod.mixin;

import com.emberclient.mod.cps.CpsTracker;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Records in-world LMB and RMB presses for the Ember Client CPS HUD module (MC 26.3 / SDL3).
 */
@Mixin(MouseHandler.class)
public abstract class MouseClickMixin {
    @Shadow
    @Final
    private Minecraft minecraft;

    @Inject(method = "onButton", at = @At("HEAD"))
    private void emberclient$recordCpsClick(long window, MouseButtonInfo buttonInfo, int action, CallbackInfo ci) {
        if (action != 1 || buttonInfo == null) return;
        if (minecraft == null || minecraft.gui.screen() != null || minecraft.player == null) return;
        int btn = buttonInfo.button();
        if (btn == InputConstants.MOUSE_BUTTON_LEFT) {
            CpsTracker.recordLeftClick();
        } else if (btn == InputConstants.MOUSE_BUTTON_RIGHT) {
            CpsTracker.recordRightClick();
        }
    }
}
