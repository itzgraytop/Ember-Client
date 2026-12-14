package com.emberclient.mod.ui;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;

/**
 * Minimal, non-pausing floating Ember Client launcher overlay opened with Right Shift.
 * Displays the centered Ember Client logo above a translucent "Mods" button and a
 * square wardrobe/cosmetics shirt icon button.
 */
public final class EmberMenuScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.fromNamespaceAndPath("emberclient", "icon.png");

    // Frosted dark glass button palette matching the clean floating HUD style
    private static final int COL_BTN_BG = 0x7A24262C;
    private static final int COL_BTN_BG_HOVER = 0xA8321A1F;
    private static final int COL_BTN_BORDER = 0xA89CA3AF;
    private static final int COL_BTN_BORDER_HOVER = 0xE6F87171;
    private static final int COL_WHITE = 0xFFFFFFFF;

    // Layout geometry updated each frame for clean centering at every resolution & GUI scale
    private int modsX, modsY, modsW, modsH;
    private int shirtX, shirtY, shirtSize;

    public EmberMenuScreen() {
        super(Component.literal("Ember Client"));
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        // Keep the live Minecraft world crisp and unblurred behind the floating buttons
    }

    private void computeLayout() {
        modsW = Math.min(200, Math.max(136, width - 90));
        modsH = 34;
        shirtSize = modsH;
        int gap = 8;
        int rowW = modsW + gap + shirtSize;

        modsX = (width - rowW) / 2;
        modsY = (height / 2) + 8;
        shirtX = modsX + modsW + gap;
        shirtY = modsY;
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        computeLayout();

        // Centered Ember Client logo floating directly above the button bar
        int logoSize = Math.min(96, Math.max(64, height / 3));
        int logoX = (width - logoSize) / 2;
        int logoY = Math.max(8, modsY - logoSize - 10);
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO_TEX, logoX, logoY, 0f, 0f, logoSize, logoSize, logoSize, logoSize);

        // Left wide translucent "Mods" button
        boolean modsHovered = isInside(mouseX, mouseY, modsX, modsY, modsW, modsH);
        drawRoundedGlassButton(
                g,
                modsX,
                modsY,
                modsW,
                modsH,
                modsHovered ? COL_BTN_BG_HOVER : COL_BTN_BG,
                modsHovered ? COL_BTN_BORDER_HOVER : COL_BTN_BORDER
        );
        g.centeredText(font, "Mods", modsX + modsW / 2, modsY + (modsH - 8) / 2, COL_WHITE);

        // Right square translucent T-shirt (Cosmetics) icon button
        boolean shirtHovered = isInside(mouseX, mouseY, shirtX, shirtY, shirtSize, shirtSize);
        drawRoundedGlassButton(
                g,
                shirtX,
                shirtY,
                shirtSize,
                shirtSize,
                shirtHovered ? COL_BTN_BG_HOVER : COL_BTN_BG,
                shirtHovered ? COL_BTN_BORDER_HOVER : COL_BTN_BORDER
        );
        drawShirtIcon(g, shirtX + shirtSize / 2, shirtY + shirtSize / 2, COL_WHITE);

        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            if (isInside(event.x(), event.y(), modsX, modsY, modsW, modsH)) {
                if (minecraft != null) {
                    minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    minecraft.gui.setScreen(new EmberModulesScreen());
                }
                return true;
            }
            if (isInside(event.x(), event.y(), shirtX, shirtY, shirtSize, shirtSize)) {
                if (minecraft != null) {
                    minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    minecraft.gui.setScreen(new EmberWardrobeScreen());
                }
                return true;
            }
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        int keyCode = event.key();
        if (keyCode == InputConstants.KEY_ESCAPE || keyCode == InputConstants.KEY_RSHIFT) {
            onClose();
            return true;
        }
        return super.keyPressed(event);
    }

    /**
     * Draws a crisp translucent rounded rectangle (2px corner radius) with a 1px outline.
     */
    private static void drawRoundedGlassButton(
            GuiGraphicsExtractor g,
            int x,
            int y,
            int w,
            int h,
            int fillColor,
            int borderColor
    ) {
        // Interior fill inset by 2px at top/bottom corners for clean rounded silhouette
        g.fill(x + 2, y + 1, x + w - 2, y + 2, fillColor);
        g.fill(x + 1, y + 2, x + w - 1, y + h - 2, fillColor);
        g.fill(x + 2, y + h - 2, x + w - 2, y + h - 1, fillColor);

        // 1px rounded border
        g.fill(x + 2, y, x + w - 2, y + 1, borderColor);                 // top edge
        g.fill(x + 2, y + h - 1, x + w - 2, y + h, borderColor);         // bottom edge
        g.fill(x, y + 2, x + 1, y + h - 2, borderColor);                 // left edge
        g.fill(x + w - 1, y + 2, x + w, y + h - 2, borderColor);         // right edge

        // 4 diagonal corner pixels
        g.fill(x + 1, y + 1, x + 2, y + 2, borderColor);
        g.fill(x + w - 2, y + 1, x + w - 1, y + 2, borderColor);
        g.fill(x + 1, y + h - 2, x + 2, y + h - 1, borderColor);
        g.fill(x + w - 2, y + h - 2, x + w - 1, y + h - 1, borderColor);
    }

    /**
     * Draws a crisp symmetrical white T-shirt silhouette centered at (cx, cy).
     */
    private static void drawShirtIcon(GuiGraphicsExtractor g, int cx, int cy, int color) {
        // Upper collar shoulders (leaving a clean 6px center neck cutout)
        g.fill(cx - 6, cy - 8, cx - 3, cy - 6, color);
        g.fill(cx + 3, cy - 8, cx + 6, cy - 6, color);

        // Lower collar curve
        g.fill(cx - 8, cy - 6, cx - 2, cy - 5, color);
        g.fill(cx + 2, cy - 6, cx + 8, cy - 5, color);

        // Full upper chest + angled sleeves
        g.fill(cx - 9, cy - 5, cx + 9, cy - 2, color);
        g.fill(cx - 9, cy - 2, cx - 5, cy - 1, color);
        g.fill(cx + 5, cy - 2, cx + 9, cy - 1, color);

        // Main shirt torso
        g.fill(cx - 5, cy - 5, cx + 5, cy + 8, color);
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
