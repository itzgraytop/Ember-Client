package com.emberclient.mod.cps;

import com.emberclient.mod.ui.EmberHudEditScreen;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/**
 * Renders the customizable Ember Client CPS display on the in-game HUD (MC 26.3).
 */
public final class CpsHudRenderer {
    private static final int PAD_X = 7;
    private static final int PAD_Y = 4;

    private CpsHudRenderer() {}

    public static void renderHud(GuiGraphicsExtractor g, DeltaTracker deltaTracker) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.player == null) return;
        // Let EmberHudEditScreen draw the draggable preview directly so it doesn't double-render
        if (mc.gui.screen() instanceof EmberHudEditScreen) return;

        CpsConfig cfg = CpsConfig.get();
        if (!cfg.enabled) return;

        int screenW = mc.getWindow().getGuiScaledWidth();
        int screenH = mc.getWindow().getGuiScaledHeight();
        int[] size = measureBox(mc.font, cfg, false);
        int x = Math.max(0, Math.min(screenW - size[0], Math.round(cfg.posX * screenW)));
        int y = Math.max(0, Math.min(screenH - size[1], Math.round(cfg.posY * screenH)));

        renderAt(g, mc.font, cfg, x, y, false, false);
    }

    public static String formatText(CpsConfig cfg, boolean sample) {
        int lmb = sample ? 12 : CpsTracker.getLeftCps();
        int rmb = sample ? 5 : CpsTracker.getRightCps();
        String suffix = cfg.showLabel ? " CPS" : "";

        if (cfg.showLeftClick && cfg.showRightClick) {
            return lmb + " | " + rmb + suffix;
        }
        if (cfg.showRightClick) {
            return rmb + (cfg.showLabel ? " RMB" : "");
        }
        return lmb + suffix;
    }

    public static int[] measureBox(Font font, CpsConfig cfg, boolean sample) {
        String text = formatText(cfg, sample);
        int baseW = font.width(text) + PAD_X * 2;
        int baseH = 9 + PAD_Y * 2;
        int scaledW = Math.max(16, Math.round(baseW * cfg.scale));
        int scaledH = Math.max(12, Math.round(baseH * cfg.scale));
        return new int[]{scaledW, scaledH};
    }

    public static void renderAt(
            GuiGraphicsExtractor g,
            Font font,
            CpsConfig cfg,
            int x,
            int y,
            boolean sample,
            boolean editOutline
    ) {
        String text = formatText(cfg, sample);
        int baseW = font.width(text) + PAD_X * 2;
        int baseH = 9 + PAD_Y * 2;

        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(cfg.scale, cfg.scale);

        if (cfg.showBackground) {
            int alpha = Math.max(0, Math.min(255, Math.round(cfg.backgroundOpacity * 255f)));
            int bgArgb = (alpha << 24) | (cfg.backgroundColor & 0xFFFFFF);
            // Crisp rounded box
            g.fill(1, 0, baseW - 1, baseH, bgArgb);
            g.fill(0, 1, 1, baseH - 1, bgArgb);
            g.fill(baseW - 1, 1, baseW, baseH - 1, bgArgb);

            int borderAlpha = Math.max(60, Math.min(220, alpha));
            int borderArgb = (borderAlpha << 24) | 0x3A2428;
            g.fill(1, 0, baseW - 1, 1, borderArgb);
            g.fill(1, baseH - 1, baseW - 1, baseH, borderArgb);
            g.fill(0, 1, 1, baseH - 1, borderArgb);
            g.fill(baseW - 1, 1, baseW, baseH - 1, borderArgb);
        }

        g.text(font, text, PAD_X, PAD_Y + 1, 0xFF000000 | (cfg.textColor & 0xFFFFFF));

        if (editOutline) {
            g.outline(-1, -1, baseW + 2, baseH + 2, 0xFFEF4444);
        }

        g.pose().popMatrix();
    }
}
