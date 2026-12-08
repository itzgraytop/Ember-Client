package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

import java.util.List;

public final class ChoiceSetting extends Setting<String> {
    private final List<String> options;

    public ChoiceSetting(String id, String displayName, String description, String defaultValue, List<String> options) {
        super(id, displayName, description, SettingType.CHOICE, defaultValue);
        this.options = List.copyOf(options);
        setValue(defaultValue);
    }

    public List<String> getOptions() {
        return options;
    }

    public void cycleNext() {
        if (options.isEmpty()) return;
        int idx = options.indexOf(getValue());
        int next = (idx + 1) % options.size();
        setValue(options.get(next));
    }

    @Override
    protected String sanitize(String candidate) {
        if (candidate != null && options.contains(candidate)) {
            return candidate;
        }
        if (options.contains(getDefaultValue())) {
            return getDefaultValue();
        }
        return options.isEmpty() ? "" : options.get(0);
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(getValue());
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element != null && element.isJsonPrimitive() && element.getAsJsonPrimitive().isString()) {
            setValue(element.getAsString());
        } else {
            reset();
        }
    }
}
