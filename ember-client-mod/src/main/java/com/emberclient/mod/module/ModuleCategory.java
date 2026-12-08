package com.emberclient.mod.module;

public enum ModuleCategory {
    HUD("HUD"),
    COSMETICS("Cosmetics"),
    UTILITY("Utility");

    private final String displayName;

    ModuleCategory(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }
}
