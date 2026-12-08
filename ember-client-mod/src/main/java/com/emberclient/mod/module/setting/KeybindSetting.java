package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;

public final class KeybindSetting extends Setting<Integer> {
    public KeybindSetting(String id, String displayName, String description, int defaultGlfwKey) {
        super(id, displayName, description, SettingType.KEYBIND, defaultGlfwKey);
    }

    public String getKeyLabel() {
        int code = getValue();
        if (code == GLFW.GLFW_KEY_UNKNOWN || code <= 0) {
            return "Unbound";
        }
        return InputUtil.fromKeyCode(code, 0).getLocalizedText().getString();
    }

    @Override
    protected Integer sanitize(Integer candidate) {
        if (candidate == null) return getDefaultValue();
        if (candidate == GLFW.GLFW_KEY_UNKNOWN) return GLFW.GLFW_KEY_UNKNOWN;
        if (candidate < 0 || candidate > GLFW.GLFW_KEY_LAST) return getDefaultValue();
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
