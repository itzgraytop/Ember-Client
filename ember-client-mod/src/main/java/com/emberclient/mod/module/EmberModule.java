package com.emberclient.mod.module;

import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Base class for all client-side Ember Client modules.
 * Each module has a stable ID, metadata, enabled state, and typed settings list.
 */
public abstract class EmberModule {
    private final String id;
    private final String displayName;
    private final String description;
    private final ModuleCategory category;
    private final boolean defaultEnabled;
    private final List<Setting<?>> settings = new ArrayList<>();
    private boolean enabled;

    protected EmberModule(
            String id,
            String displayName,
            String description,
            ModuleCategory category,
            boolean defaultEnabled
    ) {
        this.id = id;
        this.displayName = displayName;
        this.description = description;
        this.category = category;
        this.defaultEnabled = defaultEnabled;
        this.enabled = defaultEnabled;
    }

    protected <S extends Setting<?>> S registerSetting(S setting) {
        settings.add(setting);
        return setting;
    }

    public String getId() {
        return id;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getDescription() {
        return description;
    }

    public ModuleCategory getCategory() {
        return category;
    }

    public boolean isDefaultEnabled() {
        return defaultEnabled;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean next) {
        if (this.enabled == next) return;
        this.enabled = next;
        if (next) {
            onEnable();
        } else {
            onDisable();
        }
    }

    public void toggle() {
        setEnabled(!enabled);
    }

    public List<Setting<?>> getSettings() {
        return Collections.unmodifiableList(settings);
    }

    public Setting<?> getSetting(String settingId) {
        for (Setting<?> setting : settings) {
            if (setting.getId().equals(settingId)) {
                return setting;
            }
        }
        return null;
    }

    public void resetDefaults() {
        setEnabled(defaultEnabled);
        for (Setting<?> setting : settings) {
            setting.reset();
        }
    }

    public void onEnable() {}

    public void onDisable() {}

    public void onClientTick() {}

    public void renderHud(DrawContext context, RenderTickCounter tickCounter) {}
}
