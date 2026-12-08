package com.emberclient.mod.module;

import com.google.gson.JsonElement;

/**
 * Base class for reusable typed module settings with built-in JSON serialization
 * and safe validation/fallback so malformed config values never crash the client.
 */
public abstract class Setting<T> {
    private final String id;
    private final String displayName;
    private final String description;
    private final SettingType type;
    private final T defaultValue;
    protected T value;

    protected Setting(String id, String displayName, String description, SettingType type, T defaultValue) {
        this.id = id;
        this.displayName = displayName;
        this.description = description;
        this.type = type;
        this.defaultValue = defaultValue;
        this.value = defaultValue;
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

    public SettingType getType() {
        return type;
    }

    public T getDefaultValue() {
        return defaultValue;
    }

    public T getValue() {
        return value;
    }

    public void setValue(T next) {
        this.value = sanitize(next);
    }

    public void reset() {
        this.value = sanitize(defaultValue);
    }

    protected abstract T sanitize(T candidate);

    public abstract JsonElement toJson();

    public abstract void fromJson(JsonElement element);
}
