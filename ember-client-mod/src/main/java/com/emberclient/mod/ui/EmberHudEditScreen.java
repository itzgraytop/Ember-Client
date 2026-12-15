package com.emberclient.mod.ui;

import com.emberclient.mod.cps.CpsConfig;
import com.emberclient.mod.cps.CpsHudRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

/**
 * Interactive drag-to-move HUD layout editor for positioning the CPS display anywhere on screen (MC 1.21.1).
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
        super(Text.literal("Edit HUD Position"));
        this.parent = parent;
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void renderBackground(DrawContext ctx, int mouseX, int mouseY, float delta) {
        // Keep the live Minecraft world fully visible
    }

    @Override
    public void render(DrawContext g, int mouseX, int mouseY, float delta) {
        g.fill(0, 0, width, height, 0x22050304);
        if (dragging) {
            g.fill(width / 2, 0, width / 2 + 1, height, 0x44EF4444);
            g.fill(0, height / 2, width, height / 2 + 1, 0x44EF4444);
        }

        String hint = "Drag the CPS display anywhere on screen";
        int barW = Math.max(textRenderer.getWidth(hint) + 18, 180);
        int barX = (width - barW) / 2;
        int barY = 12;
        g.fill(barX, barY, barX + barW, barY + 20, 0xDD11090C);
        g.drawBorder(barX, barY, barW, 20, 0xFFDC2626);
        g.drawCenteredTextWithShadow(textRenderer, hint, barX + barW / 2, barY + 6, 0xFFFFFFFF);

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
        g.drawBorder(resetX, resetY, resetW, resetH, resetHov ? 0xFFEF4444 : 0xFF524448);
        g.drawCenteredTextWithShadow(textRenderer, "Reset Position", resetX + resetW / 2, resetY + 5, 0xFFE5E0E2);

        boolean doneHov = isInside(mouseX, mouseY, doneX, doneY, doneW, doneH);
        g.fill(doneX, doneY, doneX + doneW, doneY + doneH, doneHov ? 0xFF991B1B : 0xFF7F1D1D);
        g.drawBorder(doneX, doneY, doneW, doneH, 0xFFEF4444);
        g.drawCenteredTextWithShadow(textRenderer, "Done", doneX + doneW / 2, doneY + 5, 0xFFFFFFFF);

        CpsConfig cfg = CpsConfig.get();
        int[] sz = CpsHudRenderer.measureBox(textRenderer, cfg, true);
        boxW = sz[0];
        boxH = sz[1];
        boxX = Math.max(0, Math.min(width - boxW, Math.round(cfg.posX * width)));
        boxY = Math.max(0, Math.min(height - boxH, Math.round(cfg.posY * height)));

        CpsHudRenderer.renderAt(g, textRenderer, cfg, boxX, boxY, true, true);

        super.render(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            if (isInside(mouseX, mouseY, doneX, doneY, doneW, doneH)) {
                playClick();
                CpsConfig.save();
                returnToParent();
                return true;
            }
            if (isInside(mouseX, mouseY, resetX, resetY, resetW, resetH)) {
                playClick();
                CpsConfig.get().posX = 0.02f;
                CpsConfig.get().posY = 0.04f;
                CpsConfig.save();
                return true;
            }
            if (isInside(mouseX, mouseY, boxX - 4, boxY - 4, boxW + 8, boxH + 8)) {
                dragging = true;
                dragOffsetX = mouseX - boxX;
                dragOffsetY = mouseY - boxY;
                return true;
            }
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean mouseDragged(double mouseX, double mouseY, int button, double deltaX, double deltaY) {
        if (dragging && button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            int nx = (int) Math.round(mouseX - dragOffsetX);
            int ny = (int) Math.round(mouseY - dragOffsetY);
            nx = Math.max(0, Math.min(Math.max(1, width - boxW), nx));
            ny = Math.max(0, Math.min(Math.max(1, height - boxH), ny));
            CpsConfig cfg = CpsConfig.get();
            cfg.posX = nx / (float) Math.max(1, width);
            cfg.posY = ny / (float) Math.max(1, height);
            return true;
        }
        return super.mouseDragged(mouseX, mouseY, button, deltaX, deltaY);
    }

    @Override
    public boolean mouseReleased(double mouseX, double mouseY, int button) {
        if (dragging && button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            dragging = false;
            CpsConfig.save();
            return true;
        }
        return super.mouseReleased(mouseX, mouseY, button);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_ESCAPE || keyCode == GLFW.GLFW_KEY_RIGHT_SHIFT) {
            CpsConfig.save();
            returnToParent();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    private void returnToParent() {
        if (client != null) {
            client.setScreen(parent);
        }
    }

    private void playClick() {
        if (client != null) {
            client.getSoundManager().play(PositionedSoundInstance.master(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        }
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
