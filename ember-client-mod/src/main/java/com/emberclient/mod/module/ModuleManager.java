package com.emberclient.mod.module;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ModuleManager {
    private final Map<String, EmberModule> modulesById = new LinkedHashMap<>();

    public void register(EmberModule module) {
        modulesById.put(module.getId(), module);
    }

    public List<EmberModule> getModules() {
        return Collections.unmodifiableList(new ArrayList<>(modulesById.values()));
    }

    public EmberModule getById(String id) {
        return modulesById.get(id);
    }

    @SuppressWarnings("unchecked")
    public <T extends EmberModule> T getByType(Class<T> clazz) {
        for (EmberModule module : modulesById.values()) {
            if (clazz.isInstance(module)) {
                return (T) module;
            }
        }
        return null;
    }

    public void tickAll() {
        for (EmberModule module : modulesById.values()) {
            if (module.isEnabled()) {
                module.onClientTick();
            }
        }
    }

    public void renderAllHud(DrawContext context, RenderTickCounter tickCounter) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || client.options.hudHidden || client.getDebugHud().shouldShowDebugHud()) {
            return;
        }
        for (EmberModule module : modulesById.values()) {
            if (module.isEnabled()) {
                module.renderHud(context, tickCounter);
            }
        }
    }

    public void resetAllDefaults() {
        for (EmberModule module : modulesById.values()) {
            module.resetDefaults();
        }
    }
}
