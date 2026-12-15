package com.emberclient.mod;

import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import com.emberclient.mod.cosmetics.EmberCosmeticsService;
import com.emberclient.mod.cps.CpsConfig;
import com.emberclient.mod.cps.CpsHudRenderer;
import com.emberclient.mod.ui.EmberMenuScreen;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Main client entrypoint for Ember Client (Minecraft 26.3 / Fabric / Java 25).
 * Provides the Right-Shift floating Ember Client GUI, CPS HUD module, and 3D cosmetics rendering.
 */
public final class EmberClientMod implements ClientModInitializer {
    public static final String MOD_ID = "emberclient";
    public static final String MOD_VERSION = "1.0.0";
    public static final Logger LOGGER = LoggerFactory.getLogger("EmberClient");

    private static EmberCosmeticsService cosmeticsService;
    private static KeyMapping openMenuKey;

    @Override
    public void onInitializeClient() {
        CpsConfig.load();
        EmberCapeTextureCache.reloadFromDisk();
        cosmeticsService = new EmberCosmeticsService();
        cosmeticsService.refreshAsync();

        KeyMapping.Category category = KeyMapping.Category.register(
                Identifier.fromNamespaceAndPath(MOD_ID, "general")
        );
        openMenuKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.emberclient.open_menu",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_RSHIFT,
                category
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openMenuKey.consumeClick()) {
                if (client.gui.screen() == null) {
                    client.gui.setScreen(new EmberMenuScreen());
                }
            }
        });

        HudElementRegistry.addLast(
                Identifier.fromNamespaceAndPath(MOD_ID, "cps_hud"),
                CpsHudRenderer::renderHud
        );

        LOGGER.info("Ember Client v{} initialized (Minecraft 26.3 / Fabric).", MOD_VERSION);
    }

    public static EmberCosmeticsService getCosmeticsService() {
        return cosmeticsService;
    }

    public static KeyMapping getOpenMenuKey() {
        return openMenuKey;
    }
}
