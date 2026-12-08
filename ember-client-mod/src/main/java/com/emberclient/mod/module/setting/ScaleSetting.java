package com.emberclient.mod.module.setting;

import com.emberclient.mod.module.SettingType;

public final class ScaleSetting extends SliderSetting {
    public ScaleSetting(String id, String displayName, String description, double defaultScale, double minScale, double maxScale) {
        super(id, displayName, description, SettingType.SCALE, defaultScale, minScale, maxScale, 0.05, "x");
    }

    public float getScaleFloat() {
        return getValue().floatValue();
    }
}
