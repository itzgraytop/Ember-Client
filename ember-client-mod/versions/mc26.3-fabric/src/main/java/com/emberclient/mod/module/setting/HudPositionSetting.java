package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/**
 * Normalized screen position (0.0..0.95) so HUD widgets adapt cleanly across
 * window sizes, aspect ratios, and GUI scales without ever leaving the viewport.
 */
public final class HudPositionSetting extends Setting<HudPositionSetting.Position> {
    public record Position(float x, float y) {}

    public HudPositionSetting(String id, String displayName, String description, float defaultX, float defaultY) {
        super(id, displayName, description, SettingType.HUD_POSITION, new Position(clamp(defaultX), clamp(defaultY)));
    }

    public float getX() {
        return getValue().x();
    }

    public float getY() {
        return getValue().y();
    }

    public void setPosition(float x, float y) {
        setValue(new Position(clamp(x), clamp(y)));
    }

    private static float clamp(float v) {
        if (Float.isNaN(v) || Float.isInfinite(v)) return 0.02f;
        return Math.max(0.0f, Math.min(0.95f, v));
    }

    @Override
    protected Position sanitize(Position candidate) {
        if (candidate == null) return getDefaultValue();
        return new Position(clamp(candidate.x()), clamp(candidate.y()));
    }

    @Override
    public JsonElement toJson() {
        JsonObject obj = new JsonObject();
        obj.addProperty("x", Math.round(getX() * 1000f) / 1000f);
        obj.addProperty("y", Math.round(getY() * 1000f) / 1000f);
        return obj;
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element != null && element.isJsonObject()) {
            JsonObject obj = element.getAsJsonObject();
            float x = obj.has("x") && obj.get("x").isJsonPrimitive() ? obj.get("x").getAsFloat() : getDefaultValue().x();
            float y = obj.has("y") && obj.get("y").isJsonPrimitive() ? obj.get("y").getAsFloat() : getDefaultValue().y();
            setPosition(x, y);
        } else {
            reset();
        }
    }
}
