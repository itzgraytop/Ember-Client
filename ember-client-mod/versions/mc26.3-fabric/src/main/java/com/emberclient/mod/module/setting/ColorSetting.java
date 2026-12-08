package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

public final class ColorSetting extends Setting<Integer> {
    public static final int[] PRESET_SWATCHES = {
            0xDC2626, // Crimson Ember
            0xEF4444, // Bright Ember
            0xB91C1C, // Deep Blood
            0xF97316, // Molten Orange
            0xF59E0B, // Gold Amber
            0x22C55E, // Emerald
            0x38BDF8, // Ice Blue
            0xE4E4E7  // Clean Silver
    };

    public ColorSetting(String id, String displayName, String description, int defaultRgb) {
        super(id, displayName, description, SettingType.COLOR, defaultRgb & 0xFFFFFF);
    }

    public int getArgb(int alpha) {
        int a = Math.max(0, Math.min(255, alpha));
        return (a << 24) | (getValue() & 0xFFFFFF);
    }

    public String toHex() {
        return String.format("#%06X", getValue() & 0xFFFFFF);
    }

    @Override
    protected Integer sanitize(Integer candidate) {
        if (candidate == null) return getDefaultValue() & 0xFFFFFF;
        return candidate & 0xFFFFFF;
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(toHex());
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element == null || !element.isJsonPrimitive()) {
            reset();
            return;
        }
        try {
            if (element.getAsJsonPrimitive().isString()) {
                String raw = element.getAsString().trim();
                if (raw.startsWith("#")) raw = raw.substring(1);
                setValue(Integer.parseInt(raw, 16) & 0xFFFFFF);
            } else if (element.getAsJsonPrimitive().isNumber()) {
                setValue(element.getAsInt() & 0xFFFFFF);
            } else {
                reset();
            }
        } catch (NumberFormatException ex) {
            reset();
        }
    }
}
