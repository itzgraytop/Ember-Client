package com.emberclient.mod.ui;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;

/**
 * Ember Client Modules GUI (Minecraft 26.3 / Fabric).
 * Opened from the "Mods" button on the Right-Shift floating overlay.
 */
public final class EmberModulesScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.fromNamespaceAndPath("emberclient", "icon.png");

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

    // Responsive bounds updated each frame
    private int px, py, pw, ph;
    private int closeX, closeY, closeSize;
    private int searchX, searchY, searchW, searchH;
    private int footerBtnX, footerBtnY, footerBtnW, footerBtnH;

    public EmberModulesScreen() {
        super(Component.literal("Ember Client Modules"));
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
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
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        computeLayout();

        // Soft world dimming
        g.fill(0, 0, width, height, 0x55050304);

        // Outer glowing Ember frame + rounded dark translucent panel
        drawRoundedPanel(g, px - 1, py - 1, pw + 2, ph + 2, 0x00000000, COL_PANEL_GLOW);
        drawRoundedPanel(g, px, py, pw, ph, COL_PANEL_BG, COL_PANEL_BORDER);
        drawEmbers(g);

        // --- Header Bar ---
        int logoX = px + 12;
        int logoY = py + 7;
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO_TEX, logoX, logoY, 0f, 0f, 16, 16, 16, 16);
        g.fill(logoX + 21, py + 9, logoX + 22, py + 21, 0x66FFFFFF);

        g.pose().pushMatrix();
        g.pose().translate(logoX + 28, py + 10);
        g.pose().scale(1.15f, 1.15f);
        g.text(font, "EMBER CLIENT", 0, 0, COL_WHITE);
        g.pose().popMatrix();

        // Close [X] button
        boolean closeHover = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        drawRoundedPanel(g, closeX, closeY, closeSize, closeSize,
                closeHover ? COL_CLOSE_BG_HOVER : COL_CLOSE_BG,
                closeHover ? 0xFFEF4444 : 0x99DC2626);
        g.centeredText(font, "\u2715", closeX + closeSize / 2, closeY + 5, COL_WHITE);

        // Header divider
        int headerBottom = py + 30;
        g.fill(px + 2, headerBottom, px + pw - 2, headerBottom + 1, COL_DIVIDER);

        // --- Subheader Bar (2x2 Modules icon + "Modules" + Search bar) ---
        int gridIconX = px + 12;
        int gridIconY = py + 40;
        drawModulesGridIcon(g, gridIconX, gridIconY, COL_WHITE);

        g.pose().pushMatrix();
        g.pose().translate(gridIconX + 16, py + 40);
        g.pose().scale(1.2f, 1.2f);
        g.text(font, "Modules", 0, 0, COL_WHITE);
        g.pose().popMatrix();

        // Search input box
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
        g.text(font, displayText, searchX + 16, searchY + 4, displayColor);

        // Subheader divider
        int subBottom = py + 60;
        g.fill(px + 10, subBottom, px + pw - 10, subBottom + 1, COL_SUB_DIVIDER);

        // --- Center Empty State (no modules added yet) ---
        int footerTop = py + ph - 26;
        int bodyMidY = subBottom + (footerTop - subBottom) / 2;

        String emptyTitle = "No modules yet";
        g.pose().pushMatrix();
        float titleScale = 1.25f;
        float titleW = font.width(emptyTitle) * titleScale;
        g.pose().translate(px + (pw - titleW) / 2f, bodyMidY - 12);
        g.pose().scale(titleScale, titleScale);
        g.text(font, emptyTitle, 0, 0, COL_WHITE);
        g.pose().popMatrix();

        String emptySub = searchQuery.isBlank()
                ? "Modules you add will appear here."
                : "No modules match \"" + trim(searchQuery, 120) + "\".";
        g.centeredText(font, emptySub, px + pw / 2, bodyMidY + 5, COL_TEXT_SUB);

        // --- Footer Bar (RIGHT SHIFT • CLOSE) ---
        g.fill(px + 2, footerTop, px + pw - 2, footerTop + 1, COL_DIVIDER);

        String keyText = "RIGHT SHIFT";
        String closeLabel = "CLOSE";
        int keyCapW = font.width(keyText) + 12;
        int keyCapH = 14;
        int dotGap = 14;
        int closeTextW = font.width(closeLabel);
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
        g.centeredText(font, keyText, startX + keyCapW / 2, keyCapY + 3, COL_WHITE);

        // Dot separator
        int dotX = startX + keyCapW + dotGap / 2 - 1;
        g.fill(dotX, keyCapY + 6, dotX + 2, keyCapY + 8, COL_WHITE);

        g.text(font, closeLabel, startX + keyCapW + dotGap, keyCapY + 3, footerHover ? COL_WHITE : 0xFFE5E0E2);

        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            if (isInside(event.x(), event.y(), closeX, closeY, closeSize, closeSize)
                    || isInside(event.x(), event.y(), footerBtnX, footerBtnY, footerBtnW, footerBtnH)) {
                playClick();
                onClose();
                return true;
            }
            if (isInside(event.x(), event.y(), searchX, searchY, searchW, searchH)) {
                searchFocused = true;
                return true;
            }
            searchFocused = false;
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (searchFocused && event.isAllowedChatCharacter() && searchQuery.length() < 32) {
            searchQuery += event.codepointAsString();
            return true;
        }
        return super.charTyped(event);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        int key = event.key();
        if (searchFocused) {
            if (key == InputConstants.KEY_BACKSPACE && !searchQuery.isEmpty()) {
                searchQuery = searchQuery.substring(0, searchQuery.length() - 1);
                return true;
            }
            if (key == InputConstants.KEY_ESCAPE) {
                if (!searchQuery.isEmpty()) {
                    searchQuery = "";
                }
                searchFocused = false;
                return true;
            }
        }
        if (key == InputConstants.KEY_ESCAPE || key == InputConstants.KEY_RSHIFT) {
            onClose();
            return true;
        }
        return super.keyPressed(event);
    }

    private void playClick() {
        if (minecraft != null) {
            minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        }
    }

    private void drawEmbers(GuiGraphicsExtractor g) {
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

    private static void drawModulesGridIcon(GuiGraphicsExtractor g, int x, int y, int color) {
        // Crisp 2x2 hollow squares matching the Modules icon
        drawHollowSquare(g, x, y, 4, color);
        drawHollowSquare(g, x + 6, y, 4, color);
        drawHollowSquare(g, x, y + 6, 4, color);
        drawHollowSquare(g, x + 6, y + 6, 4, color);
    }

    private static void drawHollowSquare(GuiGraphicsExtractor g, int x, int y, int s, int color) {
        g.fill(x, y, x + s, y + 1, color);
        g.fill(x, y + s - 1, x + s, y + s, color);
        g.fill(x, y, x + 1, y + s, color);
        g.fill(x + s - 1, y, x + s, y + s, color);
    }

    private static void drawSearchIcon(GuiGraphicsExtractor g, int x, int y, int color) {
        g.fill(x + 1, y, x + 4, y + 1, color);
        g.fill(x + 1, y + 4, x + 4, y + 5, color);
        g.fill(x, y + 1, x + 1, y + 4, color);
        g.fill(x + 4, y + 1, x + 5, y + 4, color);
        g.fill(x + 4, y + 4, x + 5, y + 5, color);
        g.fill(x + 5, y + 5, x + 6, y + 6, color);
    }

    private static void drawRoundedPanel(GuiGraphicsExtractor g, int x, int y, int w, int h, int fill, int border) {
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
        if (maxWidth <= 8 || font.width(text) <= maxWidth) return text;
        return font.plainSubstrByWidth(text, Math.max(4, maxWidth - 8)) + "...";
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }
}
