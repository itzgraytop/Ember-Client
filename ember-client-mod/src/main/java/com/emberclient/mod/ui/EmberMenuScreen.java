package com.emberclient.mod.ui;

import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;

/**
 * Minimal, non-pausing floating Ember Client launcher overlay opened with Right Shift.
 * Displays the centered Ember Client logo above a translucent "Mods" button and a
 * square wardrobe/cosmetics shirt icon button.
 */
public final class EmberMenuScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.of("emberclient", "icon.png");

    private static final int COL_BTN_BG = 0x7A24262C;
    private static final int COL_BTN_BG_HOVER = 0xA8321A1F;
    private static final int COL_BTN_BORDER = 0xA89CA3AF;
    private static final int COL_BTN_BORDER_HOVER = 0xE6F87171;
    private static final int COL_WHITE = 0xFFFFFFFF;

    private int modsX, modsY, modsW, modsH;
    private int shirtX, shirtY, shirtSize;

    public EmberMenuScreen() {
        super(Text.literal("Ember Client"));
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void renderBackground(DrawContext ctx, int mouseX, int mouseY, float delta) {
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
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        computeLayout();

        // Centered Ember Client logo floating directly above the button bar
        int logoSize = Math.min(96, Math.max(64, height / 3));
        int logoX = (width - logoSize) / 2;
        int logoY = Math.max(8, modsY - logoSize - 10);
        ctx.drawTexture(LOGO_TEX, logoX, logoY, 0, 0, logoSize, logoSize, logoSize, logoSize);

        // Left wide translucent "Mods" button
        boolean modsHovered = isInside(mouseX, mouseY, modsX, modsY, modsW, modsH);
        drawRoundedGlassButton(
                ctx,
                modsX,
                modsY,
                modsW,
                modsH,
                modsHovered ? COL_BTN_BG_HOVER : COL_BTN_BG,
                modsHovered ? COL_BTN_BORDER_HOVER : COL_BTN_BORDER
        );
        ctx.drawCenteredTextWithShadow(textRenderer, "Mods", modsX + modsW / 2, modsY + (modsH - 8) / 2, COL_WHITE);

        // Right square translucent T-shirt (Cosmetics) icon button
        boolean shirtHovered = isInside(mouseX, mouseY, shirtX, shirtY, shirtSize, shirtSize);
        drawRoundedGlassButton(
                ctx,
                shirtX,
                shirtY,
                shirtSize,
                shirtSize,
                shirtHovered ? COL_BTN_BG_HOVER : COL_BTN_BG,
                shirtHovered ? COL_BTN_BORDER_HOVER : COL_BTN_BORDER
        );
        drawShirtIcon(ctx, shirtX + shirtSize / 2, shirtY + shirtSize / 2, COL_WHITE);

        super.render(ctx, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button == 0) {
            if (isInside(mouseX, mouseY, modsX, modsY, modsW, modsH)) {
                if (client != null) {
                    client.getSoundManager().play(PositionedSoundInstance.master(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    client.setScreen(new EmberModulesScreen());
                }
                return true;
            }
            if (isInside(mouseX, mouseY, shirtX, shirtY, shirtSize, shirtSize)) {
                if (client != null) {
                    client.getSoundManager().play(PositionedSoundInstance.master(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    client.setScreen(new EmberWardrobeScreen());
                }
                return true;
            }
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_ESCAPE || keyCode == GLFW.GLFW_KEY_RIGHT_SHIFT) {
            close();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    private static void drawRoundedGlassButton(
            DrawContext ctx,
            int x,
            int y,
            int w,
            int h,
            int fillColor,
            int borderColor
    ) {
        ctx.fill(x + 2, y + 1, x + w - 2, y + 2, fillColor);
        ctx.fill(x + 1, y + 2, x + w - 1, y + h - 2, fillColor);
        ctx.fill(x + 2, y + h - 2, x + w - 2, y + h - 1, fillColor);

        ctx.fill(x + 2, y, x + w - 2, y + 1, borderColor);
        ctx.fill(x + 2, y + h - 1, x + w - 2, y + h, borderColor);
        ctx.fill(x, y + 2, x + 1, y + h - 2, borderColor);
        ctx.fill(x + w - 1, y + 2, x + w, y + h - 2, borderColor);

        ctx.fill(x + 1, y + 1, x + 2, y + 2, borderColor);
        ctx.fill(x + w - 2, y + 1, x + w - 1, y + 2, borderColor);
        ctx.fill(x + 1, y + h - 2, x + 2, y + h - 1, borderColor);
        ctx.fill(x + w - 2, y + h - 2, x + w - 1, y + h - 1, borderColor);
    }

    private static void drawShirtIcon(DrawContext ctx, int cx, int cy, int color) {
        ctx.fill(cx - 6, cy - 8, cx - 3, cy - 6, color);
        ctx.fill(cx + 3, cy - 8, cx + 6, cy - 6, color);

        ctx.fill(cx - 8, cy - 6, cx - 2, cy - 5, color);
        ctx.fill(cx + 2, cy - 6, cx + 8, cy - 5, color);

        ctx.fill(cx - 9, cy - 5, cx + 9, cy - 2, color);
        ctx.fill(cx - 9, cy - 2, cx - 5, cy - 1, color);
        ctx.fill(cx + 5, cy - 2, cx + 9, cy - 1, color);

        ctx.fill(cx - 5, cy - 5, cx + 5, cy + 8, color);
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
