package com.emberclient.mod.ui;

import com.emberclient.mod.cps.CpsConfig;
import com.emberclient.mod.cps.CpsHudRenderer;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;

/**
 * Interactive drag-to-move HUD layout editor for positioning the CPS display anywhere on screen (MC 26.3).
 */
public final class EmberHudEditScreen extends Screen {
    private final Screen parent;
    private boolean dragging = false;
    private double dragOffsetX = 0;
    private double dragOffsetY = 0;

    private int boxX, boxY, boxW, boxH;
    private int doneX, doneY, doneW, doneH;
    private int resetX, resetY, resetW, resetH;

    public EmberHudEditScreen(Screen parent) {
        super(Component.literal("Edit HUD Position"));
        this.parent = parent;
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        // Keep the live Minecraft world fully visible so players can align their HUD accurately
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        // Subtle guide grid & center crosshairs while dragging
        g.fill(0, 0, width, height, 0x22050304);
        if (dragging) {
            g.fill(width / 2, 0, width / 2 + 1, height, 0x44EF4444);
            g.fill(0, height / 2, width, height / 2 + 1, 0x44EF4444);
        }

        // Top floating instructions bar
        String hint = "Drag the CPS display anywhere on screen";
        int hintW = font.width(hint) + 18;
        int barW = Math.max(hintW, 180);
        int barX = (width - barW) / 2;
        int barY = 12;
        g.fill(barX, barY, barX + barW, barY + 20, 0xDD11090C);
        g.outline(barX, barY, barW, 20, 0xFFDC2626);
        g.centeredText(font, hint, barX + barW / 2, barY + 6, 0xFFFFFFFF);

        // Bottom Done + Reset buttons
        doneW = 68;
        doneH = 18;
        resetW = 86;
        resetH = 18;
        int totalW = resetW + 8 + doneW;
        resetX = (width - totalW) / 2;
        resetY = height - 30;
        doneX = resetX + resetW + 8;
        doneY = resetY;

        boolean resetHov = isInside(mouseX, mouseY, resetX, resetY, resetW, resetH);
        g.fill(resetX, resetY, resetX + resetW, resetY + resetH, resetHov ? 0xDD38161B : 0xDD161013);
        g.outline(resetX, resetY, resetW, resetH, resetHov ? 0xFFEF4444 : 0xFF524448);
        g.centeredText(font, "Reset Position", resetX + resetW / 2, resetY + 5, 0xFFE5E0E2);

        boolean doneHov = isInside(mouseX, mouseY, doneX, doneY, doneW, doneH);
        g.fill(doneX, doneY, doneX + doneW, doneY + doneH, doneHov ? 0xFF991B1B : 0xFF7F1D1D);
        g.outline(doneX, doneY, doneW, doneH, 0xFFEF4444);
        g.centeredText(font, "Done", doneX + doneW / 2, doneY + 5, 0xFFFFFFFF);

        // Live draggable CPS display box
        CpsConfig cfg = CpsConfig.get();
        int[] sz = CpsHudRenderer.measureBox(font, cfg, true);
        boxW = sz[0];
        boxH = sz[1];
        boxX = Math.max(0, Math.min(width - boxW, Math.round(cfg.posX * width)));
        boxY = Math.max(0, Math.min(height - boxH, Math.round(cfg.posY * height)));

        CpsHudRenderer.renderAt(g, font, cfg, boxX, boxY, true, true);

        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            if (isInside(event.x(), event.y(), doneX, doneY, doneW, doneH)) {
                playClick();
                CpsConfig.save();
                returnToParent();
                return true;
            }
            if (isInside(event.x(), event.y(), resetX, resetY, resetW, resetH)) {
                playClick();
                CpsConfig.get().posX = 0.02f;
                CpsConfig.get().posY = 0.04f;
                CpsConfig.save();
                return true;
            }
            if (isInside(event.x(), event.y(), boxX - 4, boxY - 4, boxW + 8, boxH + 8)) {
                dragging = true;
                dragOffsetX = event.x() - boxX;
                dragOffsetY = event.y() - boxY;
                return true;
            }
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (dragging && event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            int nx = (int) Math.round(event.x() - dragOffsetX);
            int ny = (int) Math.round(event.y() - dragOffsetY);
            nx = Math.max(0, Math.min(Math.max(1, width - boxW), nx));
            ny = Math.max(0, Math.min(Math.max(1, height - boxH), ny));
            CpsConfig cfg = CpsConfig.get();
            cfg.posX = nx / (float) Math.max(1, width);
            cfg.posY = ny / (float) Math.max(1, height);
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (dragging && event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            dragging = false;
            CpsConfig.save();
            return true;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (event.key() == InputConstants.KEY_ESCAPE || event.key() == InputConstants.KEY_RSHIFT) {
            CpsConfig.save();
            returnToParent();
            return true;
        }
        return super.keyPressed(event);
    }

    private void returnToParent() {
        if (minecraft != null) {
            minecraft.gui.setScreen(parent);
        }
    }

    private void playClick() {
        if (minecraft != null) {
            minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        }
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
