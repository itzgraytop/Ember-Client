package com.emberclient.mod;

import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import com.emberclient.mod.cosmetics.EmberCosmeticsService;
import com.emberclient.mod.cps.CpsConfig;
import com.emberclient.mod.cps.CpsHudRenderer;
import com.emberclient.mod.ui.EmberMenuScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Main client entrypoint for Ember Client (Minecraft 1.21.1 / Fabric).
 * Provides the Right-Shift floating Ember Client GUI, CPS HUD module, and 3D cosmetics rendering.
 */
public final class EmberClientMod implements ClientModInitializer {
    public static final String MOD_ID = "emberclient";
    public static final String MOD_VERSION = "1.0.0";
    public static final Logger LOGGER = LoggerFactory.getLogger("EmberClient");

    private static EmberCosmeticsService cosmeticsService;
    private static KeyBinding openMenuKey;

    @Override
    public void onInitializeClient() {
        CpsConfig.load();
        EmberCapeTextureCache.reloadFromDisk();
        cosmeticsService = new EmberCosmeticsService();
        cosmeticsService.refreshAsync();

        openMenuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.emberclient.open_menu",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                "key.categories.emberclient"
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openMenuKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new EmberMenuScreen());
                }
            }
        });

        HudRenderCallback.EVENT.register(CpsHudRenderer::renderHud);

        LOGGER.info("Ember Client v{} initialized (Minecraft 1.21.1 / Fabric).", MOD_VERSION);
    }

    public static EmberCosmeticsService getCosmeticsService() {
        return cosmeticsService;
    }

    public static KeyBinding getOpenMenuKey() {
        return openMenuKey;
    }
}
