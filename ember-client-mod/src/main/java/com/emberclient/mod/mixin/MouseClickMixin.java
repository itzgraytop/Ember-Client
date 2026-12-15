package com.emberclient.mod.mixin;

import com.emberclient.mod.cps.CpsTracker;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.Mouse;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Records in-world LMB and RMB presses for the Ember Client CPS HUD module (MC 1.21.1 / GLFW).
 */
@Mixin(Mouse.class)
public abstract class MouseClickMixin {
    @Shadow
    @Final
    private MinecraftClient client;

    @Inject(method = "onMouseButton", at = @At("HEAD"))
    private void emberclient$recordCpsClick(long window, int button, int action, int mods, CallbackInfo ci) {
        if (action != GLFW.GLFW_PRESS) return;
        if (client == null || client.currentScreen != null || client.player == null) return;
        if (button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            CpsTracker.recordLeftClick();
        } else if (button == GLFW.GLFW_MOUSE_BUTTON_RIGHT) {
            CpsTracker.recordRightClick();
        }
    }
}
