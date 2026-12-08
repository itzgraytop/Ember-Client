package com.emberclient.mod;

import com.emberclient.mod.config.ConfigManager;
import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import com.emberclient.mod.cosmetics.EmberCosmeticsService;
import com.emberclient.mod.module.ModuleManager;
import com.emberclient.mod.module.impl.ArmorHudModule;
import com.emberclient.mod.module.impl.CapeDisplayModule;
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
 */
public final class EmberClientMod implements ClientModInitializer {
    public static final String MOD_ID = "emberclient";
    public static final String MOD_VERSION = "1.0.0";
    public static final Logger LOGGER = LoggerFactory.getLogger("EmberClient");

    private static ModuleManager moduleManager;
    private static ConfigManager configManager;
    private static EmberCosmeticsService cosmeticsService;
    private static KeyBinding openMenuKey;

    @Override
    public void onInitializeClient() {
        moduleManager = new ModuleManager();
        moduleManager.register(new ArmorHudModule());
        moduleManager.register(new CapeDisplayModule());

        configManager = new ConfigManager(moduleManager);
        configManager.load();

        EmberCapeTextureCache.reloadFromDisk();
        cosmeticsService = new EmberCosmeticsService();
        cosmeticsService.refreshAsync();

        // Configurable keybind in Minecraft's Controls menu (default: Right Shift)
        openMenuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.emberclient.open_menu",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                "key.categories.emberclient"
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            // Only open menu when no screen/chat/text field is active
            while (openMenuKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new EmberMenuScreen());
                }
            }
            if (client.player != null) {
                moduleManager.tickAll();
            }
        });

        HudRenderCallback.EVENT.register((drawContext, tickCounter) ->
                moduleManager.renderAllHud(drawContext, tickCounter)
        );

        LOGGER.info("Ember Client v{} initialized (Minecraft 1.21.1 / Fabric).", MOD_VERSION);
    }

    public static ModuleManager getModuleManager() {
        return moduleManager;
    }

    public static ConfigManager getConfigManager() {
        return configManager;
    }

    public static EmberCosmeticsService getCosmeticsService() {
        return cosmeticsService;
    }

    public static KeyBinding getOpenMenuKey() {
        return openMenuKey;
    }
}
