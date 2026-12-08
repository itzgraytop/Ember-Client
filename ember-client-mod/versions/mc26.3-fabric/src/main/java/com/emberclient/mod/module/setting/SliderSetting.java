package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.SettingType;
import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

public class SliderSetting extends Setting<Double> {
    private final double min;
    private final double max;
    private final double step;
    private final String suffix;

    public SliderSetting(
            String id,
            String displayName,
            String description,
            double defaultValue,
            double min,
            double max,
            double step,
            String suffix
    ) {
        this(id, displayName, description, SettingType.SLIDER, defaultValue, min, max, step, suffix);
    }

    protected SliderSetting(
            String id,
            String displayName,
            String description,
            SettingType type,
            double defaultValue,
            double min,
            double max,
            double step,
            String suffix
    ) {
        super(id, displayName, description, type, defaultValue);
        this.min = Math.min(min, max);
        this.max = Math.max(min, max);
        this.step = step > 0 ? step : 0.05;
        this.suffix = suffix != null ? suffix : "";
        setValue(defaultValue);
    }

    public double getMin() {
        return min;
    }

    public double getMax() {
        return max;
    }

    public double getStep() {
        return step;
    }

    public String getSuffix() {
        return suffix;
    }

    public float getNormalized() {
        if (max <= min) return 0f;
        return (float) ((getValue() - min) / (max - min));
    }

    public void setFromNormalized(double norm) {
        double clamped = Math.max(0.0, Math.min(1.0, norm));
        setValue(min + clamped * (max - min));
    }

    public String formatValue() {
        if (step >= 1.0) {
            return Math.round(getValue()) + suffix;
        }
        return String.format("%.2f%s", getValue(), suffix);
    }

    @Override
    protected Double sanitize(Double candidate) {
        if (candidate == null || candidate.isNaN() || candidate.isInfinite()) {
            return getDefaultValue();
        }
        double clamped = Math.max(min, Math.min(max, candidate));
        if (step > 0) {
            clamped = Math.round(clamped / step) * step;
            clamped = Math.max(min, Math.min(max, clamped));
        }
        return clamped;
    }

    @Override
    public JsonElement toJson() {
        return new JsonPrimitive(getValue());
    }

    @Override
    public void fromJson(JsonElement element) {
        if (element != null && element.isJsonPrimitive() && element.getAsJsonPrimitive().isNumber()) {
            setValue(element.getAsDouble());
        } else {
            reset();
        }
    }
}
