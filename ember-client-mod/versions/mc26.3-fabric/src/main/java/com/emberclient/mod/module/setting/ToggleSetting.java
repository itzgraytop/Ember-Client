package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

public final class ToggleSetting extends Setting<Boolean> {
    public ToggleSetting(String id, String displayName, String description, boolean defaultValue) {
        super(id, displayName, description, SettingType.TOGGLE, defaultValue);
    }

    public void toggle() {
        setValue(!getValue());
    }

    @Override
    protected Boolean sanitize(Boolean candidate) {
        return candidate != null ? candidate : getDefaultValue();
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(getValue());
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element != null && element.isJsonPrimitive() && element.getAsJsonPrimitive().isBoolean()) {
            setValue(element.getAsBoolean());
        } else {
            reset();
        }
    }
}
