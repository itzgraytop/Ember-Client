package com.emberclient;

import com.emberclient.cape.EmberCapeManager;
import com.emberclient.config.EmberConfig;
import com.emberclient.hud.EmberHudRenderer;
import com.emberclient.ui.EmberMenuScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;

public class EmberClientMod implements ClientModInitializer {
    private static EmberConfig config;
    private static KeyBinding openMenuKey;
    private static KeyBinding zoomKey;
    private static KeyBinding toggleWaypointsKey;
    private static boolean zooming = false;
    private static int savedMaxFps = -1;

    public static EmberConfig getConfig() {
        if (config == null) config = EmberConfig.load();
        return config;
    }

    public static boolean isZooming() {
        return zooming && getConfig().modules.zoom.enabled;
    }

    @Override
    public void onInitializeClient() {
        config = EmberConfig.load();

        openMenuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.emberclient.menu",
                InputUtil.Type.KEYSYM,
                resolveGlfwKey(config.menuKeybind, GLFW.GLFW_KEY_RIGHT_SHIFT),
                "category.emberclient"
        ));

        zoomKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.emberclient.zoom",
                InputUtil.Type.KEYSYM,
                resolveGlfwKey(config.modules.zoom.keybind, GLFW.GLFW_KEY_C),
                "category.emberclient"
        ));

        toggleWaypointsKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.emberclient.waypoints",
                InputUtil.Type.KEYSYM,
                resolveGlfwKey(config.modules.waypoints.toggleKeybind, GLFW.GLFW_KEY_B),
                "category.emberclient"
        ));

        EmberCapeManager.reloadFromDisk();
        HudRenderCallback.EVENT.register(EmberHudRenderer::render);

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openMenuKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new EmberMenuScreen());
                }
            }

            while (toggleWaypointsKey.wasPressed()) {
                config.modules.waypoints.enabled = !config.modules.waypoints.enabled;
                config.save();
            }

            boolean nowZooming = zoomKey.isPressed() && config.modules.zoom.enabled;
            if (nowZooming != zooming) {
                zooming = nowZooming;
                if (config.modules.zoom.smoothCamera) {
                    client.options.smoothCameraEnabled = zooming;
                }
            }

            // Safe client-only unfocused FPS limiter
            if (config.modules.performance.enabled && config.modules.performance.unfocusedFpsLimit > 0) {
                boolean focused = client.isWindowFocused();
                if (!focused && savedMaxFps < 0) {
                    savedMaxFps = client.options.getMaxFps().getValue();
                    client.options.getMaxFps().setValue(Math.max(10, config.modules.performance.unfocusedFpsLimit));
                } else if (focused && savedMaxFps > 0) {
                    client.options.getMaxFps().setValue(savedMaxFps);
                    savedMaxFps = -1;
                }
            }
        });
    }

    private static int resolveGlfwKey(String keyName, int fallback) {
        if (keyName == null || keyName.isBlank()) return fallback;
        String upper = keyName.trim().toUpperCase();
        if (upper.equals("RSHIFT")) return GLFW.GLFW_KEY_RIGHT_SHIFT;
        if (upper.equals("LSHIFT")) return GLFW.GLFW_KEY_LEFT_SHIFT;
        if (upper.length() == 1 && upper.charAt(0) >= 'A' && upper.charAt(0) <= 'Z') {
            return GLFW.GLFW_KEY_A + (upper.charAt(0) - 'A');
        }
        return fallback;
    }
}
