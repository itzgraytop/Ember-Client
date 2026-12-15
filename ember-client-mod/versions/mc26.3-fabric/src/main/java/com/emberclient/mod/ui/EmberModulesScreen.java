package com.emberclient.mod.ui;

import com.emberclient.mod.cps.CpsConfig;
import com.emberclient.mod.cps.CpsHudRenderer;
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

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.DoubleConsumer;

/**
 * Ember Client Modules GUI (Minecraft 26.3 / Fabric).
 * Displays the CPS module with ON/OFF toggle and full customization (position, size,
 * background color/opacity, text color, and LMB/RMB/label display toggles).
 */
public final class EmberModulesScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.fromNamespaceAndPath("emberclient", "icon.png");

    private static final int COL_PANEL_BG = 0xDE0E0709;
    private static final int COL_PANEL_BORDER = 0xFFDC2626;
    private static final int COL_PANEL_GLOW = 0x44DC2626;
    private static final int COL_DIVIDER = 0x55DC2626;
    private static final int COL_SUB_DIVIDER = 0x33FFFFFF;
    private static final int COL_CARD_BG = 0xD8160E11;
    private static final int COL_CARD_BG_HOVER = 0xE6201318;
    private static final int COL_CARD_BORDER = 0xFF3A2328;
    private static final int COL_ROW_BG = 0xCC140C0F;
    private static final int COL_SEARCH_BG = 0xBB140E11;
    private static final int COL_SEARCH_BORDER = 0x88524A4E;
    private static final int COL_SEARCH_BORDER_FOCUS = 0xFFEF4444;
    private static final int COL_CLOSE_BG = 0xCC180E11;
    private static final int COL_CLOSE_BG_HOVER = 0xFF7F1D1D;
    private static final int COL_KEYCAP_BG = 0x66450A0A;
    private static final int COL_GREEN = 0xFF22C55E;
    private static final int COL_GREEN_SOFT = 0x4422C55E;
    private static final int COL_WHITE = 0xFFFFFFFF;
    private static final int COL_TEXT_SUB = 0xFFA8A0A4;
    private static final int COL_PLACEHOLDER = 0xFF8C8286;

    private final long openedAtMs = System.currentTimeMillis();
    private final List<HitRect> hitRects = new ArrayList<>();

    private String searchQuery = "";
    private boolean searchFocused = false;
    private boolean editingCps = false;
    private int settingsScroll = 0;
    private SliderDrag activeSlider = null;

    private int px, py, pw, ph;
    private int closeX, closeY, closeSize;
    private int searchX, searchY, searchW, searchH;
    private int footerBtnX, footerBtnY, footerBtnW, footerBtnH;
    private int settingsListTop, settingsListBottom;

    public EmberModulesScreen() {
        this(false);
    }

    public EmberModulesScreen(boolean openCpsSettings) {
        super(Component.literal("Ember Client Modules"));
        this.editingCps = openCpsSettings;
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
        ph = Math.min(height - 24, 260);
        px = (width - pw) / 2;
        py = (height - ph) / 2;

        closeSize = 18;
        closeX = px + pw - closeSize - 10;
        closeY = py + 6;

        searchW = Math.min(148, Math.max(96, pw / 3));
        searchH = 16;
        searchX = px + pw - searchW - 12;
        searchY = py + 37;
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        computeLayout();
        hitRects.clear();

        g.fill(0, 0, width, height, 0x55050304);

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

        boolean closeHover = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        drawRoundedPanel(g, closeX, closeY, closeSize, closeSize,
                closeHover ? COL_CLOSE_BG_HOVER : COL_CLOSE_BG,
                closeHover ? 0xFFEF4444 : 0x99DC2626);
        g.centeredText(font, "\u2715", closeX + closeSize / 2, closeY + 5, COL_WHITE);
        addHit(closeX, closeY, closeSize, closeSize, (mx, my) -> onClose());

        int headerBottom = py + 30;
        g.fill(px + 2, headerBottom, px + pw - 2, headerBottom + 1, COL_DIVIDER);

        int footerTop = py + ph - 26;
        if (editingCps) {
            renderCpsSettingsView(g, mouseX, mouseY, headerBottom, footerTop);
        } else {
            renderModulesListView(g, mouseX, mouseY, headerBottom, footerTop);
        }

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

        footerBtnX = startX - 2;
        footerBtnY = keyCapY - 1;
        footerBtnW = totalFooterW + 4;
        footerBtnH = keyCapH + 2;
        boolean footerHover = isInside(mouseX, mouseY, footerBtnX, footerBtnY, footerBtnW, footerBtnH);

        drawRoundedPanel(g, startX, keyCapY, keyCapW, keyCapH,
                footerHover ? 0xAA6B1111 : COL_KEYCAP_BG,
                footerHover ? 0xFFEF4444 : COL_PANEL_BORDER);
        g.centeredText(font, keyText, startX + keyCapW / 2, keyCapY + 3, COL_WHITE);

        int dotX = startX + keyCapW + dotGap / 2 - 1;
        g.fill(dotX, keyCapY + 6, dotX + 2, keyCapY + 8, COL_WHITE);
        g.text(font, closeLabel, startX + keyCapW + dotGap, keyCapY + 3, footerHover ? COL_WHITE : 0xFFE5E0E2);
        addHit(footerBtnX, footerBtnY, footerBtnW, footerBtnH, (mx, my) -> onClose());

        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    // ============================== MODULES LIST VIEW ==============================

    private void renderModulesListView(GuiGraphicsExtractor g, int mouseX, int mouseY, int headerBottom, int footerTop) {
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

        int subBottom = py + 60;
        g.fill(px + 10, subBottom, px + pw - 10, subBottom + 1, COL_SUB_DIVIDER);

        String q = searchQuery.trim().toLowerCase(Locale.ROOT);
        boolean matchesCps = q.isEmpty() || "cps".contains(q) || "clicks per second".contains(q) || "hud".contains(q);

        if (!matchesCps) {
            int bodyMidY = subBottom + (footerTop - subBottom) / 2;
            g.centeredText(font, "No modules match \"" + trim(searchQuery, 120) + "\"", px + pw / 2, bodyMidY - 4, COL_TEXT_SUB);
            return;
        }

        // CPS Module Card
        CpsConfig cfg = CpsConfig.get();
        int cardX = px + 14;
        int cardY = subBottom + 12;
        int cardW = Math.min(196, pw - 28);
        int cardH = 74;
        boolean cardHov = isInside(mouseX, mouseY, cardX, cardY, cardW, cardH);

        drawRoundedPanel(g, cardX, cardY, cardW, cardH,
                cardHov ? COL_CARD_BG_HOVER : COL_CARD_BG,
                cfg.enabled ? COL_PANEL_BORDER : (cardHov ? 0xFF5A333A : COL_CARD_BORDER));

        // Mouse icon + CPS title + description
        drawMouseIcon(g, cardX + 10, cardY + 11, cfg.enabled ? 0xFFEF4444 : COL_WHITE);
        g.text(font, "CPS", cardX + 26, cardY + 10, COL_WHITE);
        g.text(font, trim("Live LMB / RMB counter", cardW - 76), cardX + 26, cardY + 22, COL_TEXT_SUB);

        // ON / OFF Toggle pill top-right of card
        int pillW = 34;
        int pillH = 14;
        int pillX = cardX + cardW - pillW - 10;
        int pillY = cardY + 12;
        drawTogglePill(g, pillX, pillY, pillW, pillH, cfg.enabled);
        addHit(pillX - 2, pillY - 2, pillW + 4, pillH + 4, (mx, my) -> {
            cfg.enabled = !cfg.enabled;
            CpsConfig.save();
        });

        // Bottom buttons inside card: Customize | Move HUD
        int btnY = cardY + cardH - 22;
        int btnH = 15;
        int editW = (cardW - 24) / 2;
        int moveW = cardW - 24 - editW;
        int editX = cardX + 10;
        int moveX = editX + editW + 4;

        boolean editHov = isInside(mouseX, mouseY, editX, btnY, editW, btnH);
        drawRoundedPanel(g, editX, btnY, editW, btnH,
                editHov ? 0xFF7F1D1D : 0xCC241519,
                editHov ? 0xFFEF4444 : 0xFF4D2B32);
        g.centeredText(font, "Customize", editX + editW / 2, btnY + 4, COL_WHITE);
        addHit(editX, btnY, editW, btnH, (mx, my) -> {
            editingCps = true;
            settingsScroll = 0;
            searchFocused = false;
        });

        boolean moveHov = isInside(mouseX, mouseY, moveX, btnY, moveW, btnH);
        drawRoundedPanel(g, moveX, btnY, moveW, btnH,
                moveHov ? 0xFF3A1D24 : 0xCC1E1417,
                moveHov ? 0xFFEF4444 : 0xFF453338);
        g.centeredText(font, "Move HUD", moveX + moveW / 2, btnY + 4, COL_WHITE);
        addHit(moveX, btnY, moveW, btnH, (mx, my) -> {
            if (!cfg.enabled) {
                cfg.enabled = true;
                CpsConfig.save();
            }
            if (minecraft != null) {
                minecraft.gui.setScreen(new EmberHudEditScreen(new EmberModulesScreen(false)));
            }
        });
    }

    // ============================== CPS SETTINGS VIEW ==============================

    private void renderCpsSettingsView(GuiGraphicsExtractor g, int mouseX, int mouseY, int headerBottom, int footerTop) {
        CpsConfig cfg = CpsConfig.get();

        // Subheader: [< Back]  CPS Settings   [Move on Screen] [Reset]
        int barY = headerBottom + 7;
        int backW = 46;
        int backH = 16;
        int backX = px + 12;
        boolean backHov = isInside(mouseX, mouseY, backX, barY, backW, backH);
        drawRoundedPanel(g, backX, barY, backW, backH, backHov ? 0xFF3A1D24 : COL_ROW_BG, backHov ? 0xFFEF4444 : COL_CARD_BORDER);
        g.centeredText(font, "< Back", backX + backW / 2, barY + 4, COL_WHITE);
        addHit(backX, barY, backW, backH, (mx, my) -> editingCps = false);

        g.text(font, "CPS Settings", backX + backW + 10, barY + 4, COL_WHITE);

        int resetW = 44;
        int resetX = px + pw - 12 - resetW;
        boolean resetHov = isInside(mouseX, mouseY, resetX, barY, resetW, backH);
        drawRoundedPanel(g, resetX, barY, resetW, backH, resetHov ? 0xFF3A1D24 : COL_ROW_BG, resetHov ? 0xFFEF4444 : COL_CARD_BORDER);
        g.centeredText(font, "Reset", resetX + resetW / 2, barY + 4, COL_TEXT_SUB);
        addHit(resetX, barY, resetW, backH, (mx, my) -> cfg.resetDefaults());

        int moveW = 86;
        int moveX = resetX - 6 - moveW;
        boolean moveHov = isInside(mouseX, mouseY, moveX, barY, moveW, backH);
        drawRoundedPanel(g, moveX, barY, moveW, backH, moveHov ? 0xFF991B1B : 0xFF7F1D1D, 0xFFEF4444);
        g.centeredText(font, "Move on Screen", moveX + moveW / 2, barY + 4, COL_WHITE);
        addHit(moveX, barY, moveW, backH, (mx, my) -> {
            if (!cfg.enabled) {
                cfg.enabled = true;
                CpsConfig.save();
            }
            if (minecraft != null) {
                minecraft.gui.setScreen(new EmberHudEditScreen(new EmberModulesScreen(true)));
            }
        });

        int subBottom = py + 58;
        g.fill(px + 10, subBottom, px + pw - 10, subBottom + 1, COL_SUB_DIVIDER);

        // Live Preview strip at top of settings
        int prevX = px + 12;
        int prevY = subBottom + 6;
        int prevW = pw - 24;
        int prevH = 34;
        drawRoundedPanel(g, prevX, prevY, prevW, prevH, 0xAA0A0608, 0x6640282C);
        g.text(font, "PREVIEW", prevX + 8, prevY + 5, COL_PLACEHOLDER);

        int[] sz = CpsHudRenderer.measureBox(font, cfg, true);
        int drawX = prevX + (prevW - sz[0]) / 2;
        int drawY = prevY + (prevH - sz[1]) / 2;
        g.enableScissor(prevX + 2, prevY + 2, prevX + prevW - 2, prevY + prevH - 2);
        CpsHudRenderer.renderAt(g, font, cfg, drawX, drawY, true, false);
        g.disableScissor();

        // Scrollable Settings List
        settingsListTop = prevY + prevH + 6;
        settingsListBottom = footerTop - 6;
        int rowX = px + 12;
        int rowW = pw - 28;
        int y = settingsListTop - settingsScroll;

        g.enableScissor(px + 8, settingsListTop, px + pw - 8, settingsListBottom);

        y = drawToggleRow(g, mouseX, mouseY, rowX, y, rowW, "Enabled", cfg.enabled, () -> {
            cfg.enabled = !cfg.enabled;
            CpsConfig.save();
        });
        y = drawToggleRow(g, mouseX, mouseY, rowX, y, rowW, "Show Left Click (LMB)", cfg.showLeftClick, () -> {
            cfg.showLeftClick = !cfg.showLeftClick;
            if (!cfg.showLeftClick && !cfg.showRightClick) cfg.showRightClick = true;
            CpsConfig.save();
        });
        y = drawToggleRow(g, mouseX, mouseY, rowX, y, rowW, "Show Right Click (RMB)", cfg.showRightClick, () -> {
            cfg.showRightClick = !cfg.showRightClick;
            if (!cfg.showLeftClick && !cfg.showRightClick) cfg.showLeftClick = true;
            CpsConfig.save();
        });
        y = drawToggleRow(g, mouseX, mouseY, rowX, y, rowW, "Show \"CPS\" Label", cfg.showLabel, () -> {
            cfg.showLabel = !cfg.showLabel;
            CpsConfig.save();
        });
        y = drawToggleRow(g, mouseX, mouseY, rowX, y, rowW, "Show Background", cfg.showBackground, () -> {
            cfg.showBackground = !cfg.showBackground;
            CpsConfig.save();
        });

        y = drawSliderRow(g, rowX, y, rowW, "Size",
                String.format(Locale.ROOT, "%.2fx", cfg.scale),
                (cfg.scale - 0.6f) / 1.9f,
                v -> {
                    cfg.scale = (float) (0.6 + v * 1.9);
                    CpsConfig.save();
                });

        y = drawSliderRow(g, rowX, y, rowW, "Background Opacity",
                Math.round(cfg.backgroundOpacity * 100f) + "%",
                cfg.backgroundOpacity,
                v -> {
                    cfg.backgroundOpacity = (float) v;
                    CpsConfig.save();
                });

        y = drawColorRow(g, mouseX, mouseY, rowX, y, rowW, "Background Color", cfg.backgroundColor,
                CpsConfig.BG_COLOR_PRESETS,
                rgb -> {
                    cfg.backgroundColor = rgb;
                    CpsConfig.save();
                });

        y = drawColorRow(g, mouseX, mouseY, rowX, y, rowW, "Text Color", cfg.textColor,
                CpsConfig.TEXT_COLOR_PRESETS,
                rgb -> {
                    cfg.textColor = rgb;
                    CpsConfig.save();
                });

        g.disableScissor();

        int totalH = (y + settingsScroll) - settingsListTop;
        int maxScroll = Math.max(0, totalH - (settingsListBottom - settingsListTop));
        if (settingsScroll > maxScroll) settingsScroll = maxScroll;
        if (maxScroll > 0) {
            drawScrollbar(g, px + pw - 11, settingsListTop, 3, settingsListBottom - settingsListTop, settingsScroll, maxScroll);
        }
    }

    private int drawToggleRow(
            GuiGraphicsExtractor g, int mouseX, int mouseY,
            int x, int y, int w, String label, boolean value, Runnable onToggle
    ) {
        int h = 22;
        if (y + h >= settingsListTop && y <= settingsListBottom) {
            boolean hov = mouseY >= settingsListTop && mouseY <= settingsListBottom && isInside(mouseX, mouseY, x, y, w, h);
            drawRoundedPanel(g, x, y, w, h, hov ? 0xDD1F1317 : COL_ROW_BG, hov ? 0xFF5A2A32 : COL_CARD_BORDER);
            g.text(font, label, x + 8, y + 7, COL_WHITE);
            drawTogglePill(g, x + w - 40, y + 4, 32, 14, value);
            addClippedHit(x, y, w, h, settingsListTop, settingsListBottom, (mx, my) -> onToggle.run());
        }
        return y + h + 5;
    }

    private int drawSliderRow(
            GuiGraphicsExtractor g, int x, int y, int w,
            String label, String valText, float norm, DoubleConsumer onChange
    ) {
        int h = 30;
        if (y + h >= settingsListTop && y <= settingsListBottom) {
            drawRoundedPanel(g, x, y, w, h, COL_ROW_BG, COL_CARD_BORDER);
            g.text(font, label, x + 8, y + 5, COL_WHITE);
            g.text(font, valText, x + w - font.width(valText) - 8, y + 5, 0xFFEF4444);

            int tx = x + 8;
            int ty = y + 19;
            int tw = w - 16;
            int th = 5;
            float clamped = Math.max(0f, Math.min(1f, norm));
            g.fill(tx, ty, tx + tw, ty + th, 0xFF281D22);
            int fillW = Math.round(tw * clamped);
            if (fillW > 0) g.fill(tx, ty, tx + fillW, ty + th, COL_PANEL_BORDER);
            g.outline(tx, ty, tw, th, COL_CARD_BORDER);
            int thumbX = tx + Math.max(0, Math.min(tw - 4, fillW - 2));
            g.fill(thumbX, ty - 2, thumbX + 4, ty + th + 2, COL_WHITE);

            addClippedHit(tx - 2, ty - 4, tw + 4, th + 8, settingsListTop, settingsListBottom, (mx, my) -> {
                double n = Math.max(0.0, Math.min(1.0, (mx - tx) / (double) Math.max(1, tw)));
                onChange.accept(n);
                activeSlider = new SliderDrag(tx, tw, onChange);
            });
        }
        return y + h + 5;
    }

    private int drawColorRow(
            GuiGraphicsExtractor g, int mouseX, int mouseY,
            int x, int y, int w, String label, int currentRgb, int[] presets, java.util.function.IntConsumer onPick
    ) {
        int h = 36;
        if (y + h >= settingsListTop && y <= settingsListBottom) {
            drawRoundedPanel(g, x, y, w, h, COL_ROW_BG, COL_CARD_BORDER);
            g.text(font, label, x + 8, y + 5, COL_WHITE);
            String hex = String.format("#%06X", currentRgb & 0xFFFFFF);
            g.text(font, hex, x + w - font.width(hex) - 8, y + 5, COL_TEXT_SUB);

            int sx = x + 8;
            int sy = y + 18;
            int sw = 16;
            int sh = 12;
            for (int rgb : presets) {
                if (sx + sw > x + w - 6) break;
                boolean active = (currentRgb & 0xFFFFFF) == (rgb & 0xFFFFFF);
                boolean hov = mouseY >= settingsListTop && mouseY <= settingsListBottom && isInside(mouseX, mouseY, sx, sy, sw, sh);
                g.fill(sx, sy, sx + sw, sy + sh, 0xFF000000 | rgb);
                g.outline(sx, sy, sw, sh, active ? COL_WHITE : (hov ? 0xFFEF4444 : 0xFF4A3C40));
                final int pick = rgb;
                addClippedHit(sx, sy, sw, sh, settingsListTop, settingsListBottom, (mx, my) -> onPick.accept(pick));
                sx += sw + 6;
            }
        }
        return y + h + 5;
    }

    // ============================== INPUT ==============================

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            if (!editingCps && isInside(event.x(), event.y(), searchX, searchY, searchW, searchH)) {
                searchFocused = true;
                return true;
            }
            searchFocused = false;
            for (int i = hitRects.size() - 1; i >= 0; i--) {
                HitRect r = hitRects.get(i);
                if (isInside(event.x(), event.y(), r.x, r.y, r.w, r.h)) {
                    playClick();
                    r.action.accept(event.x(), event.y());
                    return true;
                }
            }
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT && activeSlider != null) {
            double norm = Math.max(0.0, Math.min(1.0, (event.x() - activeSlider.trackX) / (double) Math.max(1, activeSlider.trackW)));
            activeSlider.onChange.accept(norm);
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            activeSlider = null;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        if (editingCps) {
            int step = (int) Math.round(-verticalAmount * 18.0);
            settingsScroll = Math.max(0, settingsScroll + step);
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (!editingCps && searchFocused && event.isAllowedChatCharacter() && searchQuery.length() < 32) {
            searchQuery += event.codepointAsString();
            return true;
        }
        return super.charTyped(event);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        int key = event.key();
        if (!editingCps && searchFocused) {
            if (key == InputConstants.KEY_BACKSPACE && !searchQuery.isEmpty()) {
                searchQuery = searchQuery.substring(0, searchQuery.length() - 1);
                return true;
            }
            if (key == InputConstants.KEY_ESCAPE) {
                if (!searchQuery.isEmpty()) searchQuery = "";
                searchFocused = false;
                return true;
            }
        }
        if (key == InputConstants.KEY_ESCAPE) {
            if (editingCps) {
                editingCps = false;
                return true;
            }
            onClose();
            return true;
        }
        if (key == InputConstants.KEY_RSHIFT) {
            onClose();
            return true;
        }
        return super.keyPressed(event);
    }

    // ============================== DRAW HELPERS ==============================

    private void playClick() {
        if (minecraft != null) {
            minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        }
    }

    private void drawTogglePill(GuiGraphicsExtractor g, int x, int y, int w, int h, boolean on) {
        g.fill(x, y, x + w, y + h, on ? COL_GREEN_SOFT : 0xFF1F191E);
        g.outline(x, y, w, h, on ? COL_GREEN : 0xFF4A3C40);
        int knob = h - 4;
        int kx = on ? (x + w - knob - 2) : (x + 2);
        g.fill(kx, y + 2, kx + knob, y + 2 + knob, on ? COL_GREEN : COL_TEXT_SUB);
    }

    private void drawScrollbar(GuiGraphicsExtractor g, int x, int y, int w, int h, int scroll, int maxScroll) {
        if (h <= 8 || maxScroll <= 0) return;
        g.fill(x, y, x + w, y + h, 0x551C181C);
        int thumbH = Math.max(16, Math.round(h * (h / (float) (h + maxScroll))));
        int thumbY = y + Math.round((h - thumbH) * (scroll / (float) maxScroll));
        g.fill(x, thumbY, x + w, thumbY + thumbH, COL_PANEL_BORDER);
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

    private static void drawMouseIcon(GuiGraphicsExtractor g, int x, int y, int color) {
        // Minimal 10x14 pixel mouse icon
        g.fill(x + 2, y, x + 8, y + 1, color);
        g.fill(x + 1, y + 1, x + 9, y + 11, color);
        g.fill(x + 2, y + 11, x + 8, y + 12, color);
        g.fill(x + 2, y + 2, x + 8, y + 10, 0xFF160E11);
        g.fill(x + 4, y + 2, x + 6, y + 6, color);
        g.fill(x + 2, y + 6, x + 8, y + 7, color);
    }

    private static void drawModulesGridIcon(GuiGraphicsExtractor g, int x, int y, int color) {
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

    private void addHit(int x, int y, int w, int h, ClickHandler action) {
        hitRects.add(new HitRect(x, y, w, h, action));
    }

    private void addClippedHit(int x, int y, int w, int h, int clipTop, int clipBottom, ClickHandler action) {
        int top = Math.max(y, clipTop);
        int bottom = Math.min(y + h, clipBottom);
        if (bottom > top) hitRects.add(new HitRect(x, top, w, bottom - top, action));
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }

    @FunctionalInterface
    private interface ClickHandler {
        void accept(double mx, double my);
    }

    private record HitRect(int x, int y, int w, int h, ClickHandler action) {}

    private record SliderDrag(int trackX, int trackW, DoubleConsumer onChange) {}
}
