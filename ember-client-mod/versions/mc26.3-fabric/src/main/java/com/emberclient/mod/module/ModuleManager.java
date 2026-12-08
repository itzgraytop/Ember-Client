package com.emberclient.mod.module;

import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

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

    public void renderAllHud(GuiGraphicsExtractor graphics, DeltaTracker deltaTracker) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || mc.gui.hud.isHidden()) {
            return;
        }
        for (EmberModule module : modulesById.values()) {
            if (module.isEnabled()) {
                module.renderHud(graphics, deltaTracker);
            }
        }
    }

    public void resetAllDefaults() {
        for (EmberModule module : modulesById.values()) {
            module.resetDefaults();
        }
    }
}
