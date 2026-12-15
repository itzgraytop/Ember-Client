package com.emberclient.mod.cps;

import com.emberclient.mod.ui.EmberHudEditScreen;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * Renders the customizable Ember Client CPS display on the in-game HUD (MC 1.21.1).
 */
public final class CpsHudRenderer {
    private static final int PAD_X = 7;
    private static final int PAD_Y = 4;

    private CpsHudRenderer() {}

    public static void renderHud(DrawContext g, RenderTickCounter tickCounter) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc == null || mc.player == null || mc.options.hudHidden) return;
        if (mc.currentScreen instanceof EmberHudEditScreen) return;

        CpsConfig cfg = CpsConfig.get();
        if (!cfg.enabled) return;

        int screenW = mc.getWindow().getScaledWidth();
        int screenH = mc.getWindow().getScaledHeight();
        int[] size = measureBox(mc.textRenderer, cfg, false);
        int x = Math.max(0, Math.min(screenW - size[0], Math.round(cfg.posX * screenW)));
        int y = Math.max(0, Math.min(screenH - size[1], Math.round(cfg.posY * screenH)));

        renderAt(g, mc.textRenderer, cfg, x, y, false, false);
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

    public static int[] measureBox(TextRenderer tr, CpsConfig cfg, boolean sample) {
        String text = formatText(cfg, sample);
        int baseW = tr.getWidth(text) + PAD_X * 2;
        int baseH = 9 + PAD_Y * 2;
        int scaledW = Math.max(16, Math.round(baseW * cfg.scale));
        int scaledH = Math.max(12, Math.round(baseH * cfg.scale));
        return new int[]{scaledW, scaledH};
    }

    public static void renderAt(
            DrawContext g,
            TextRenderer tr,
            CpsConfig cfg,
            int x,
            int y,
            boolean sample,
            boolean editOutline
    ) {
        String text = formatText(cfg, sample);
        int baseW = tr.getWidth(text) + PAD_X * 2;
        int baseH = 9 + PAD_Y * 2;

        g.getMatrices().push();
        g.getMatrices().translate(x, y, 0);
        g.getMatrices().scale(cfg.scale, cfg.scale, 1.0f);

        if (cfg.showBackground) {
            int alpha = Math.max(0, Math.min(255, Math.round(cfg.backgroundOpacity * 255f)));
            int bgArgb = (alpha << 24) | (cfg.backgroundColor & 0xFFFFFF);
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

        g.drawTextWithShadow(tr, text, PAD_X, PAD_Y + 1, 0xFF000000 | (cfg.textColor & 0xFFFFFF));

        if (editOutline) {
            g.drawBorder(-1, -1, baseW + 2, baseH + 2, 0xFFEF4444);
        }

        g.getMatrices().pop();
    }
}
