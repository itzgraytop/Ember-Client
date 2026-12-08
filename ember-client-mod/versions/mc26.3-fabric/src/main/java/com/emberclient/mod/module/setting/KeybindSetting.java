package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import com.mojang.blaze3d.platform.InputConstants;

public final class KeybindSetting extends Setting<Integer> {
    public static final int KEY_UNBOUND = -1;

    public KeybindSetting(String id, String displayName, String description, int defaultKeyCode) {
        super(id, displayName, description, SettingType.KEYBIND, defaultKeyCode);
    }

    public String getKeyLabel() {
        int code = getValue();
        if (code == KEY_UNBOUND || code <= 0) {
            return "Unbound";
        }
        return InputConstants.Type.KEYBOARD.getOrCreate(code).getDisplayName().getString();
    }

    @Override
    protected Integer sanitize(Integer candidate) {
        if (candidate == null) return getDefaultValue();
        if (candidate == KEY_UNBOUND) return KEY_UNBOUND;
        if (candidate < 0 || candidate > 512) return getDefaultValue();
        return candidate;
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(getValue());
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element != null && element.isJsonPrimitive() && element.getAsJsonPrimitive().isNumber()) {
            setValue(element.getAsInt());
        } else {
            reset();
        }
    }
}
