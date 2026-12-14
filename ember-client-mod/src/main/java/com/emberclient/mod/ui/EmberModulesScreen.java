package com.emberclient.mod.ui;

import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.StringHelper;
import org.lwjgl.glfw.GLFW;

/**
 * Ember Client Modules GUI (Minecraft 1.21.1 / Fabric).
 * Opened from the "Mods" button on the Right-Shift floating overlay.
 */
public final class EmberModulesScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.of("emberclient", "icon.png");

    private static final int COL_PANEL_BG = 0xDE0E0709;
    private static final int COL_PANEL_BORDER = 0xFFDC2626;
    private static final int COL_PANEL_GLOW = 0x44DC2626;
    private static final int COL_DIVIDER = 0x55DC2626;
    private static final int COL_SUB_DIVIDER = 0x33FFFFFF;
    private static final int COL_SEARCH_BG = 0xBB140E11;
    private static final int COL_SEARCH_BORDER = 0x88524A4E;
    private static final int COL_SEARCH_BORDER_FOCUS = 0xFFEF4444;
    private static final int COL_CLOSE_BG = 0xCC180E11;
    private static final int COL_CLOSE_BG_HOVER = 0xFF7F1D1D;
    private static final int COL_KEYCAP_BG = 0x66450A0A;
    private static final int COL_WHITE = 0xFFFFFFFF;
    private static final int COL_TEXT_SUB = 0xFFA8A0A4;
    private static final int COL_PLACEHOLDER = 0xFF8C8286;

    private final long openedAtMs = System.currentTimeMillis();
    private String searchQuery = "";
    private boolean searchFocused = false;

    private int px, py, pw, ph;
    private int closeX, closeY, closeSize;
    private int searchX, searchY, searchW, searchH;
    private int footerBtnX, footerBtnY, footerBtnW, footerBtnH;

    public EmberModulesScreen() {
        super(Text.literal("Ember Client Modules"));
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    @Override
    public void renderBackground(DrawContext ctx, int mouseX, int mouseY, float delta) {
        // Keep the live Minecraft world visible behind the translucent panel
    }

    private void computeLayout() {
        pw = Math.min(width - 24, 440);
        ph = Math.min(height - 24, 256);
        px = (width - pw) / 2;
        py = (height - ph) / 2;

        closeSize = 18;
        closeX = px + pw - closeSize - 10;
        closeY = py + 6;

        searchW = Math.min(148, Math.max(96, pw / 3));
        searchH = 16;
        searchX = px + pw - searchW - 12;
        searchY = py + 37;

        footerBtnW = 112;
        footerBtnH = 16;
        footerBtnX = px + (pw - footerBtnW) / 2;
        footerBtnY = py + ph - 20;
    }

    @Override
    public void render(DrawContext g, int mouseX, int mouseY, float delta) {
        computeLayout();

        g.fill(0, 0, width, height, 0x55050304);

        drawRoundedPanel(g, px - 1, py - 1, pw + 2, ph + 2, 0x00000000, COL_PANEL_GLOW);
        drawRoundedPanel(g, px, py, pw, ph, COL_PANEL_BG, COL_PANEL_BORDER);
        drawEmbers(g);

        // --- Header Bar ---
        int logoX = px + 12;
        int logoY = py + 7;
        g.drawTexture(LOGO_TEX, logoX, logoY, 0f, 0f, 16, 16, 16, 16);
        g.fill(logoX + 21, py + 9, logoX + 22, py + 21, 0x66FFFFFF);

        g.getMatrices().push();
        g.getMatrices().translate(logoX + 28, py + 10, 0);
        g.getMatrices().scale(1.15f, 1.15f, 1.0f);
        g.drawTextWithShadow(textRenderer, "EMBER CLIENT", 0, 0, COL_WHITE);
        g.getMatrices().pop();

        boolean closeHover = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        drawRoundedPanel(g, closeX, closeY, closeSize, closeSize,
                closeHover ? COL_CLOSE_BG_HOVER : COL_CLOSE_BG,
                closeHover ? 0xFFEF4444 : 0x99DC2626);
        g.drawCenteredTextWithShadow(textRenderer, "\u2715", closeX + closeSize / 2, closeY + 5, COL_WHITE);

        int headerBottom = py + 30;
        g.fill(px + 2, headerBottom, px + pw - 2, headerBottom + 1, COL_DIVIDER);

        // --- Subheader Bar ---
        int gridIconX = px + 12;
        int gridIconY = py + 40;
        drawModulesGridIcon(g, gridIconX, gridIconY, COL_WHITE);

        g.getMatrices().push();
        g.getMatrices().translate(gridIconX + 16, py + 40, 0);
        g.getMatrices().scale(1.2f, 1.2f, 1.0f);
        g.drawTextWithShadow(textRenderer, "Modules", 0, 0, COL_WHITE);
        g.getMatrices().pop();

        boolean searchHover = isInside(mouseX, mouseY, searchX, searchY, searchW, searchH);
        int sBorder = searchFocused ? COL_SEARCH_BORDER_FOCUS : (searchHover ? 0xBB8A7E84 : COL_SEARCH_BORDER);
        drawRoundedPanel(g, searchX, searchY, searchW, searchH, COL_SEARCH_BG, sBorder);
        drawSearchIcon(g, searchX + 6, searchY + 5, COL_PLACEHOLDER);

        String displayText;
        int displayColor;
        if (searchQuery.isEmpty() && !searchFocused) {
            displayText = "Search modules...";
            displayColor = COL_PLACEHOLDER;
        } else {
            boolean blink = searchFocused && ((System.currentTimeMillis() / 500L) % 2L == 0L);
            displayText = trim(searchQuery, searchW - 24) + (blink ? "_" : "");
            displayColor = COL_WHITE;
        }
        g.drawTextWithShadow(textRenderer, displayText, searchX + 16, searchY + 4, displayColor);

        int subBottom = py + 60;
        g.fill(px + 10, subBottom, px + pw - 10, subBottom + 1, COL_SUB_DIVIDER);

        // --- Center Empty State ---
        int footerTop = py + ph - 26;
        int bodyMidY = subBottom + (footerTop - subBottom) / 2;

        String emptyTitle = "No modules yet";
        float titleScale = 1.25f;
        float titleW = textRenderer.getWidth(emptyTitle) * titleScale;
        g.getMatrices().push();
        g.getMatrices().translate(px + (pw - titleW) / 2f, bodyMidY - 12, 0);
        g.getMatrices().scale(titleScale, titleScale, 1.0f);
        g.drawTextWithShadow(textRenderer, emptyTitle, 0, 0, COL_WHITE);
        g.getMatrices().pop();

        String emptySub = searchQuery.isBlank()
                ? "Modules you add will appear here."
                : "No modules match \"" + trim(searchQuery, 120) + "\".";
        g.drawCenteredTextWithShadow(textRenderer, emptySub, px + pw / 2, bodyMidY + 5, COL_TEXT_SUB);

        // --- Footer Bar ---
        g.fill(px + 2, footerTop, px + pw - 2, footerTop + 1, COL_DIVIDER);

        String keyText = "RIGHT SHIFT";
        String closeLabel = "CLOSE";
        int keyCapW = textRenderer.getWidth(keyText) + 12;
        int keyCapH = 14;
        int dotGap = 14;
        int closeTextW = textRenderer.getWidth(closeLabel);
        int totalFooterW = keyCapW + dotGap + closeTextW;
        int startX = px + (pw - totalFooterW) / 2;
        int keyCapY = footerTop + 6;

        boolean footerHover = isInside(mouseX, mouseY, startX - 2, keyCapY - 1, totalFooterW + 4, keyCapH + 2);
        footerBtnX = startX - 2;
        footerBtnY = keyCapY - 1;
        footerBtnW = totalFooterW + 4;
        footerBtnH = keyCapH + 2;

        drawRoundedPanel(g, startX, keyCapY, keyCapW, keyCapH,
                footerHover ? 0xAA6B1111 : COL_KEYCAP_BG,
                footerHover ? 0xFFEF4444 : COL_PANEL_BORDER);
        g.drawCenteredTextWithShadow(textRenderer, keyText, startX + keyCapW / 2, keyCapY + 3, COL_WHITE);

        int dotX = startX + keyCapW + dotGap / 2 - 1;
        g.fill(dotX, keyCapY + 6, dotX + 2, keyCapY + 8, COL_WHITE);

        g.drawTextWithShadow(textRenderer, closeLabel, startX + keyCapW + dotGap, keyCapY + 3, footerHover ? COL_WHITE : 0xFFE5E0E2);

        super.render(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            if (isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize)
                    || isInside(mouseX, mouseY, footerBtnX, footerBtnY, footerBtnW, footerBtnH)) {
                playClick();
                close();
                return true;
            }
            if (isInside(mouseX, mouseY, searchX, searchY, searchW, searchH)) {
                searchFocused = true;
                return true;
            }
            searchFocused = false;
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean charTyped(char chr, int modifiers) {
        if (searchFocused && StringHelper.isValidChar(chr) && searchQuery.length() < 32) {
            searchQuery += chr;
            return true;
        }
        return super.charTyped(chr, modifiers);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (searchFocused) {
            if (keyCode == GLFW.GLFW_KEY_BACKSPACE && !searchQuery.isEmpty()) {
                searchQuery = searchQuery.substring(0, searchQuery.length() - 1);
                return true;
            }
            if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
                if (!searchQuery.isEmpty()) {
                    searchQuery = "";
                }
                searchFocused = false;
                return true;
            }
        }
        if (keyCode == GLFW.GLFW_KEY_ESCAPE || keyCode == GLFW.GLFW_KEY_RIGHT_SHIFT) {
            close();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    private void playClick() {
        if (client != null) {
            client.getSoundManager().play(PositionedSoundInstance.master(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        }
    }

    private void drawEmbers(DrawContext g) {
        long t = System.currentTimeMillis() - openedAtMs;
        int[][] seeds = {
                {4, 18}, {14, 88}, {36, 6}, {68, 92}, {92, 22}, {95, 76},
                {3, 66}, {58, 95}, {84, 5}, {28, 94}, {96, 44}, {9, 82}
        };
        for (int i = 0; i < seeds.length; i++) {
            int ex = px + (pw * seeds[i][0]) / 100;
            int ey = py + (ph * seeds[i][1]) / 100;
            double phase = (t / 700.0) + i * 1.6;
            int alpha = (int) (95 + 110 * Math.sin(phase));
            int drift = (int) (Math.sin(phase * 0.7) * 2);
            int color = (Math.max(0, Math.min(255, alpha)) << 24) | (i % 3 == 0 ? 0xFB923C : 0xEF4444);
            g.fill(ex, ey + drift, ex + 2, ey + drift + 2, color);
        }
    }

    private static void drawModulesGridIcon(DrawContext g, int x, int y, int color) {
        drawHollowSquare(g, x, y, 4, color);
        drawHollowSquare(g, x + 6, y, 4, color);
        drawHollowSquare(g, x, y + 6, 4, color);
        drawHollowSquare(g, x + 6, y + 6, 4, color);
    }

    private static void drawHollowSquare(DrawContext g, int x, int y, int s, int color) {
        g.fill(x, y, x + s, y + 1, color);
        g.fill(x, y + s - 1, x + s, y + s, color);
        g.fill(x, y, x + 1, y + s, color);
        g.fill(x + s - 1, y, x + s, y + s, color);
    }

    private static void drawSearchIcon(DrawContext g, int x, int y, int color) {
        g.fill(x + 1, y, x + 4, y + 1, color);
        g.fill(x + 1, y + 4, x + 4, y + 5, color);
        g.fill(x, y + 1, x + 1, y + 4, color);
        g.fill(x + 4, y + 1, x + 5, y + 4, color);
        g.fill(x + 4, y + 4, x + 5, y + 5, color);
        g.fill(x + 5, y + 5, x + 6, y + 6, color);
    }

    private static void drawRoundedPanel(DrawContext g, int x, int y, int w, int h, int fill, int border) {
        if ((fill >>> 24) != 0) {
            g.fill(x + 2, y + 1, x + w - 2, y + 2, fill);
            g.fill(x + 1, y + 2, x + w - 1, y + h - 2, fill);
            g.fill(x + 2, y + h - 2, x + w - 2, y + h - 1, fill);
        }
        g.fill(x + 2, y, x + w - 2, y + 1, border);
        g.fill(x + 2, y + h - 1, x + w - 2, y + h, border);
        g.fill(x, y + 2, x + 1, y + h - 2, border);
        g.fill(x + w - 1, y + 2, x + w, y + h - 2, border);
        g.fill(x + 1, y + 1, x + 2, y + 2, border);
        g.fill(x + w - 2, y + 1, x + w - 1, y + 2, border);
        g.fill(x + 1, y + h - 2, x + 2, y + h - 1, border);
        g.fill(x + w - 2, y + h - 2, x + w - 1, y + h - 1, border);
    }

    private String trim(String text, int maxWidth) {
        if (text == null) return "";
        if (maxWidth <= 8 || textRenderer.getWidth(text) <= maxWidth) return text;
        return textRenderer.trimToWidth(text, Math.max(4, maxWidth - 8)) + "...";
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
