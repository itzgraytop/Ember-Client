package com.emberclient.mod.module.impl;

import com.emberclient.mod.module.EmberModule;
import com.emberclient.mod.module.ModuleCategory;
import com.emberclient.mod.module.setting.ToggleSetting;

/**
 * Controls client-side rendering of equipped Ember Client capes.
 * Official Minecraft / Microsoft capes are preserved by default.
 */
public final class CapeDisplayModule extends EmberModule {
    private final ToggleSetting respectMojangCapes;

    public CapeDisplayModule() {
        super(
                "ember_capes",
                "Ember Capes",
                "Renders equipped Ember Client capes on opted-in Ember players.",
                ModuleCategory.COSMETICS,
                true
        );
        this.respectMojangCapes = registerSetting(new ToggleSetting(
                "respect_mojang_capes",
                "Preserve Official Capes",
                "Never replace an official Minecraft or Microsoft cape.",
                true
        ));
    }

    public boolean shouldPreserveMojangCapes() {
        return respectMojangCapes.getValue();
    }
}
