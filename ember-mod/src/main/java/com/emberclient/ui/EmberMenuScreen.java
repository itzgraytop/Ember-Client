package com.emberclient.ui;

import com.emberclient.EmberClientMod;
import com.emberclient.config.EmberConfig;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.text.Text;

/**
 * In-game Ember Client menu using the dark red & near-black theme.
 * Lets players toggle modules individually and saves directly to config/ember-client.json.
 */
public class EmberMenuScreen extends Screen {
    public EmberMenuScreen() {
        super(Text.literal("Ember Client — In-Game Modules"));
    }

    @Override
    protected void init() {
        EmberConfig cfg = EmberClientMod.getConfig();
        int centerX = this.width / 2;
        int startY = 58;
        int colW = 170;
        int gap = 12;
        int leftX = centerX - colW - gap / 2;
        int rightX = centerX + gap / 2;

        addToggle(leftX, startY, colW, "FPS Display", cfg.modules.fps.enabled, v -> cfg.modules.fps.enabled = v);
        addToggle(rightX, startY, colW, "Keystrokes", cfg.modules.keystrokes.enabled, v -> cfg.modules.keystrokes.enabled = v);

        addToggle(leftX, startY + 26, colW, "CPS Counter", cfg.modules.cps.enabled, v -> cfg.modules.cps.enabled = v);
        addToggle(rightX, startY + 26, colW, "Coordinates", cfg.modules.coordinates.enabled, v -> cfg.modules.coordinates.enabled = v);

        addToggle(leftX, startY + 52, colW, "Armor & Effects", cfg.modules.armorStatus.enabled, v -> cfg.modules.armorStatus.enabled = v);
        addToggle(rightX, startY + 52, colW, "Smooth Zoom", cfg.modules.zoom.enabled, v -> cfg.modules.zoom.enabled = v);

        addToggle(leftX, startY + 78, colW, "Waypoints", cfg.modules.waypoints.enabled, v -> cfg.modules.waypoints.enabled = v);
        addToggle(rightX, startY + 78, colW, "Ember Capes", cfg.modules.capes.enabled, v -> cfg.modules.capes.enabled = v);

        addToggle(leftX, startY + 104, colW, "Safe Performance", cfg.modules.performance.enabled, v -> cfg.modules.performance.enabled = v);

        this.addDrawableChild(ButtonWidget.builder(Text.literal("Save & Close"), btn -> {
            cfg.save();
            this.close();
        }).dimensions(centerX - 75, startY + 144, 150, 22).build());
    }

    private void addToggle(int x, int y, int w, String label, boolean initial, java.util.function.Consumer<Boolean> setter) {
        final boolean[] state = {initial};
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(label + ": " + (state[0] ? "ON" : "OFF")),
                btn -> {
                    state[0] = !state[0];
                    setter.accept(state[0]);
                    btn.setMessage(Text.literal(label + ": " + (state[0] ? "ON" : "OFF")));
                    EmberClientMod.getConfig().save();
                }
        ).dimensions(x, y, w, 20).build());
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        this.renderBackground(context, mouseX, mouseY, delta);
        int panelW = 390;
        int panelH = 220;
        int px = (this.width - panelW) / 2;
        int py = 24;

        // Ember Client dark obsidian + crimson border panel
        context.fill(px, py, px + panelW, py + panelH, 0xEE0D0708);
        context.drawBorder(px, py, panelW, panelH, 0xFFDC2626);
        context.drawCenteredTextWithShadow(this.textRenderer, "EMBER CLIENT — MODULES", this.width / 2, py + 12, 0xFFF6EFEF);
        context.drawCenteredTextWithShadow(this.textRenderer, "Client-side fair-play utilities • Saved per profile", this.width / 2, py + 24, 0xFFBCA8AB);

        super.render(context, mouseX, mouseY, delta);
    }

    @Override
    public void close() {
        EmberClientMod.getConfig().save();
        super.close();
    }
}
