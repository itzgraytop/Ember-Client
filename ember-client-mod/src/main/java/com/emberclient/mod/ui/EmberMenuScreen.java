package com.emberclient.mod.ui;

import com.emberclient.mod.EmberClientMod;
import com.emberclient.mod.config.ConfigManager;
import com.emberclient.mod.cosmetics.CosmeticItem;
import com.emberclient.mod.cosmetics.CosmeticOwnershipStatus;
import com.emberclient.mod.cosmetics.CosmeticsRepository;
import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import com.emberclient.mod.module.EmberModule;
import com.emberclient.mod.module.Setting;
import com.emberclient.mod.module.setting.ChoiceSetting;
import com.emberclient.mod.module.setting.ColorSetting;
import com.emberclient.mod.module.setting.HudPositionSetting;
import com.emberclient.mod.module.setting.KeybindSetting;
import com.emberclient.mod.module.setting.SliderSetting;
import com.emberclient.mod.module.setting.ToggleSetting;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.sound.SoundEvents;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.List;

/**
 * Client-side, non-pausing Ember Client in-game menu.
 * Original dark charcoal, near-black, and crimson styling designed to adapt cleanly
 * across window sizes, resolutions, and Minecraft GUI scales.
 */
public final class EmberMenuScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.of("emberclient", "icon.png");

    // Ember Client palette
    private static final int COL_BG_PANEL = 0xF0110E11;
    private static final int COL_BG_HEADER = 0xF50B090B;
    private static final int COL_BG_CARD = 0xE6181418;
    private static final int COL_BG_CARD_ACTIVE = 0xE6261418;
    private static final int COL_BORDER = 0xFF3A1B20;
    private static final int COL_BORDER_SUBTLE = 0xFF282228;
    private static final int COL_CRIMSON = 0xFFDC2626;
    private static final int COL_CRIMSON_SOFT = 0x44DC2626;
    private static final int COL_GREEN = 0xFF22C55E;
    private static final int COL_GREEN_SOFT = 0x3322C55E;
    private static final int COL_TEXT_PRIMARY = 0xFFF5F0F1;
    private static final int COL_TEXT_SECONDARY = 0xFFB8A9AC;
    private static final int COL_TEXT_MUTED = 0xFF837377;

    private enum Tab {
        MODULES("Modules"),
        COSMETICS("Cosmetics"),
        SETTINGS("Settings");

        final String label;

        Tab(String label) {
            this.label = label;
        }
    }

    private Tab activeTab = Tab.MODULES;
    private long openedAtMs;

    // Modules tab state
    private String selectedModuleId;
    private int settingsScroll = 0;
    private SliderDragTarget activeSliderDrag = null;
    private KeybindSetting capturingKeybind = null;

    // Cosmetics tab state
    private int cosmeticScroll = 0;
    private String selectedCosmeticId = null;
    private volatile String cosmeticActionFeedback = "";
    private volatile boolean cosmeticBusy = false;

    // Settings tab state
    private boolean confirmResetAll = false;
    private String settingsFeedback = "";

    // Dynamic layout bounds recalculated on every frame for responsive resizing
    private int panelX, panelY, panelW, panelH;
    private int contentX, contentY, contentW, contentH;

    // Clickable hitboxes collected each render pass (clean & immune to scale drift)
    private final List<HitRect> hitRects = new ArrayList<>();

    public EmberMenuScreen() {
        super(Text.literal("Ember Client"));
    }

    @Override
    protected void init() {
        this.openedAtMs = System.currentTimeMillis();
        List<EmberModule> modules = EmberClientMod.getModuleManager().getModules();
        if (selectedModuleId == null && !modules.isEmpty()) {
            selectedModuleId = modules.get(0).getId();
        }
        EmberClientMod.getCosmeticsService().refreshAsync();
    }

    @Override
    public boolean shouldPause() {
        return false;
    }

    private void computeLayout() {
        int margin = Math.max(8, Math.min(18, Math.min(width, height) / 24));
        panelW = Math.max(280, Math.min(width - margin * 2, 540));
        panelH = Math.max(210, Math.min(height - margin * 2, 340));
        panelX = (width - panelW) / 2;
        panelY = (height - panelH) / 2;

        contentX = panelX + 12;
        contentY = panelY + 46;
        contentW = panelW - 24;
        contentH = panelH - 58;
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        computeLayout();
        hitRects.clear();

        ConfigManager cfg = EmberClientMod.getConfigManager();
        float progress = 1.0f;
        if (cfg.isMenuTransitionsEnabled()) {
            progress = Math.min(1.0f, (System.currentTimeMillis() - openedAtMs) / 140.0f);
        }

        // Subtle dark backdrop
        int backdropAlpha = Math.round(cfg.getMenuBackdropOpacity() * 255f * progress);
        ctx.fill(0, 0, width, height, (backdropAlpha << 24) | 0x060507);

        int slideOffset = cfg.isMenuTransitionsEnabled() ? Math.round((1.0f - progress) * 8f) : 0;
        ctx.getMatrices().push();
        ctx.getMatrices().translate(0, slideOffset, 0);

        // Main panel frame
        ctx.fill(panelX, panelY, panelX + panelW, panelY + panelH, COL_BG_PANEL);
        ctx.drawBorder(panelX, panelY, panelW, panelH, COL_BORDER);

        // Top header bar
        renderHeader(ctx, mouseX, mouseY);

        // Active tab body
        switch (activeTab) {
            case MODULES -> renderModulesTab(ctx, mouseX, mouseY);
            case COSMETICS -> renderCosmeticsTab(ctx, mouseX, mouseY);
            case SETTINGS -> renderSettingsTab(ctx, mouseX, mouseY);
        }

        ctx.getMatrices().pop();
        super.render(ctx, mouseX, mouseY, delta);
    }

    private void renderHeader(DrawContext ctx, int mouseX, int mouseY) {
        int headerH = 38;
        ctx.fill(panelX + 1, panelY + 1, panelX + panelW - 1, panelY + headerH, COL_BG_HEADER);
        ctx.fill(panelX + 1, panelY + headerH, panelX + panelW - 1, panelY + headerH + 1, COL_BORDER_SUBTLE);

        // Ember Client logo & brand title
        int logoX = panelX + 10;
        int logoY = panelY + 9;
        ctx.drawTexture(LOGO_TEX, logoX, logoY, 0, 0, 20, 20, 20, 20);
        ctx.drawTextWithShadow(textRenderer, "EMBER CLIENT", logoX + 26, panelY + 11, COL_TEXT_PRIMARY);
        ctx.drawTextWithShadow(textRenderer, "v" + EmberClientMod.MOD_VERSION, logoX + 26, panelY + 22, COL_TEXT_MUTED);

        // Close button (top right)
        int closeSize = 20;
        int closeX = panelX + panelW - closeSize - 9;
        int closeY = panelY + 9;
        boolean closeHover = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        ctx.fill(closeX, closeY, closeX + closeSize, closeY + closeSize, closeHover ? COL_CRIMSON : COL_BG_CARD);
        ctx.drawBorder(closeX, closeY, closeSize, closeSize, closeHover ? COL_CRIMSON : COL_BORDER_SUBTLE);
        ctx.drawCenteredTextWithShadow(textRenderer, "X", closeX + closeSize / 2, closeY + 6, COL_TEXT_PRIMARY);
        addHit(closeX, closeY, closeSize, closeSize, this::close);

        // 3 Navigation Tabs
        Tab[] tabs = Tab.values();
        int tabGap = 6;
        int tabH = 22;
        int tabY = panelY + 8;
        int totalTabW = 0;
        int[] tabWidths = new int[tabs.length];
        for (int i = 0; i < tabs.length; i++) {
            tabWidths[i] = Math.max(58, textRenderer.getWidth(tabs[i].label) + 18);
            totalTabW += tabWidths[i];
        }
        totalTabW += tabGap * (tabs.length - 1);

        int tabStartX = Math.max(logoX + 108, closeX - totalTabW - 10);
        int curX = tabStartX;
        for (int i = 0; i < tabs.length; i++) {
            Tab tab = tabs[i];
            int tw = tabWidths[i];
            boolean selected = activeTab == tab;
            boolean hovered = isInside(mouseX, mouseY, curX, tabY, tw, tabH);

            int bg = selected ? COL_CRIMSON_SOFT : (hovered ? COL_BG_CARD : 0x00000000);
            int border = selected ? COL_CRIMSON : (hovered ? COL_BORDER : COL_BORDER_SUBTLE);
            ctx.fill(curX, tabY, curX + tw, tabY + tabH, bg);
            ctx.drawBorder(curX, tabY, tw, tabH, border);
            ctx.drawCenteredTextWithShadow(
                    textRenderer,
                    tab.label,
                    curX + tw / 2,
                    tabY + 7,
                    selected ? COL_TEXT_PRIMARY : COL_TEXT_SECONDARY
            );
            final Tab target = tab;
            addHit(curX, tabY, tw, tabH, () -> {
                activeTab = target;
                capturingKeybind = null;
                confirmResetAll = false;
            });
            curX += tw + tabGap;
        }
    }

    // ==================== TAB 1: MODULES ====================

    private void renderModulesTab(DrawContext ctx, int mouseX, int mouseY) {
        int leftW = Math.min(180, Math.max(125, contentW / 3));
        int rightX = contentX + leftW + 10;
        int rightW = contentW - leftW - 10;

        // Left: Module List
        ctx.drawTextWithShadow(textRenderer, "MODULES", contentX + 2, contentY, COL_TEXT_MUTED);
        int cardY = contentY + 13;
        List<EmberModule> modules = EmberClientMod.getModuleManager().getModules();

        for (EmberModule mod : modules) {
            int cardH = 44;
            boolean selected = mod.getId().equals(selectedModuleId);
            boolean hovered = isInside(mouseX, mouseY, contentX, cardY, leftW, cardH);

            ctx.fill(contentX, cardY, contentX + leftW, cardY + cardH,
                    selected ? COL_BG_CARD_ACTIVE : (hovered ? 0xE61E181E : COL_BG_CARD));
            ctx.drawBorder(contentX, cardY, leftW, cardH, selected ? COL_CRIMSON : COL_BORDER_SUBTLE);

            ctx.drawTextWithShadow(textRenderer, trimText(mod.getDisplayName(), leftW - 46),
                    contentX + 8, cardY + 8, COL_TEXT_PRIMARY);
            ctx.drawTextWithShadow(textRenderer, mod.getCategory().getDisplayName(),
                    contentX + 8, cardY + 21, COL_TEXT_MUTED);

            // Toggle pill on right side of module card
            int pillW = 30;
            int pillH = 15;
            int pillX = contentX + leftW - pillW - 7;
            int pillY = cardY + 14;
            drawTogglePill(ctx, pillX, pillY, pillW, pillH, mod.isEnabled());
            addHit(pillX, pillY, pillW, pillH, () -> {
                mod.toggle();
                EmberClientMod.getConfigManager().save();
            });

            // Selecting card (outside toggle pill)
            addHit(contentX, cardY, leftW - pillW - 10, cardH, () -> {
                selectedModuleId = mod.getId();
                settingsScroll = 0;
                capturingKeybind = null;
            });

            cardY += cardH + 6;
        }

        // Honest coming soon note
        if (cardY + 34 <= contentY + contentH) {
            ctx.fill(contentX, cardY + 2, contentX + leftW, cardY + 34, 0xAA120F12);
            ctx.drawBorder(contentX, cardY + 2, leftW, 32, COL_BORDER_SUBTLE);
            ctx.drawTextWithShadow(textRenderer, "More Modules", contentX + 8, cardY + 8, COL_TEXT_SECONDARY);
            ctx.drawTextWithShadow(textRenderer, "Coming soon", contentX + 8, cardY + 19, COL_TEXT_MUTED);
        }

        // Right: Selected Module Settings Panel
        EmberModule selected = EmberClientMod.getModuleManager().getById(selectedModuleId);
        ctx.fill(rightX, contentY, rightX + rightW, contentY + contentH, COL_BG_CARD);
        ctx.drawBorder(rightX, contentY, rightW, contentH, COL_BORDER_SUBTLE);

        if (selected == null) {
            ctx.drawCenteredTextWithShadow(textRenderer, "Select a module to configure.",
                    rightX + rightW / 2, contentY + contentH / 2 - 4, COL_TEXT_MUTED);
            return;
        }

        int pad = 10;
        int curY = contentY + pad;
        ctx.drawTextWithShadow(textRenderer, selected.getDisplayName(), rightX + pad, curY, COL_TEXT_PRIMARY);

        // Reset button top-right
        int resetW = 46;
        int resetH = 16;
        int resetX = rightX + rightW - pad - resetW;
        int resetY = curY - 2;
        boolean resetHover = isInside(mouseX, mouseY, resetX, resetY, resetW, resetH);
        ctx.fill(resetX, resetY, resetX + resetW, resetY + resetH, resetHover ? COL_CRIMSON_SOFT : COL_BG_HEADER);
        ctx.drawBorder(resetX, resetY, resetW, resetH, resetHover ? COL_CRIMSON : COL_BORDER_SUBTLE);
        ctx.drawCenteredTextWithShadow(textRenderer, "Reset", resetX + resetW / 2, resetY + 4, COL_TEXT_SECONDARY);
        addHit(resetX, resetY, resetW, resetH, () -> {
            selected.resetDefaults();
            EmberClientMod.getConfigManager().save();
        });

        curY += 12;
        ctx.drawTextWithShadow(textRenderer, trimText(selected.getDescription(), rightW - pad * 2),
                rightX + pad, curY, COL_TEXT_SECONDARY);
        curY += 13;
        ctx.fill(rightX + pad, curY, rightX + rightW - pad, curY + 1, COL_BORDER_SUBTLE);
        curY += 7;

        // Scrollable setting list area
        int listTop = curY;
        int listBottom = contentY + contentH - 8;
        int innerW = rightW - pad * 2;

        ctx.enableScissor(rightX + 2, listTop, rightX + rightW - 2, listBottom);
        int drawY = listTop - settingsScroll;

        for (Setting<?> setting : selected.getSettings()) {
            int rowH = getSettingRowHeight(setting);
            if (drawY + rowH >= listTop - 4 && drawY <= listBottom + 4) {
                renderSettingRow(ctx, setting, rightX + pad, drawY, innerW, rowH, mouseX, mouseY, listTop, listBottom);
            }
            drawY += rowH + 6;
        }
        ctx.disableScissor();

        int totalContentH = Math.max(0, (drawY + settingsScroll) - listTop);
        int maxScroll = Math.max(0, totalContentH - (listBottom - listTop));
        if (settingsScroll > maxScroll) settingsScroll = maxScroll;
        if (maxScroll > 0) {
            drawScrollbar(ctx, rightX + rightW - 5, listTop, 3, listBottom - listTop, settingsScroll, maxScroll);
        }
    }

    private int getSettingRowHeight(Setting<?> setting) {
        return switch (setting.getType()) {
            case TOGGLE, CHOICE, KEYBIND -> 26;
            case SLIDER, SCALE -> 34;
            case COLOR -> 38;
            case HUD_POSITION -> 62;
        };
    }

    private void renderSettingRow(
            DrawContext ctx,
            Setting<?> setting,
            int x,
            int y,
            int w,
            int h,
            int mouseX,
            int mouseY,
            int clipTop,
            int clipBottom
    ) {
        boolean rowHovered = isInside(mouseX, mouseY, x, Math.max(y, clipTop), w, Math.max(0, Math.min(y + h, clipBottom) - Math.max(y, clipTop)));
        boolean isWholeRowAction = setting instanceof ToggleSetting || setting instanceof ChoiceSetting || setting instanceof KeybindSetting;
        ctx.fill(x, y, x + w, y + h, (isWholeRowAction && rowHovered) ? 0xF5191216 : COL_BG_HEADER);
        ctx.drawBorder(x, y, w, h, (isWholeRowAction && rowHovered) ? COL_BORDER : COL_BORDER_SUBTLE);

        if (setting instanceof ToggleSetting toggle) {
            ctx.drawTextWithShadow(textRenderer, trimText(toggle.getDisplayName(), w - 50), x + 8, y + 9, COL_TEXT_PRIMARY);
            int pillW = 32;
            int pillH = 14;
            int px = x + w - pillW - 8;
            int py = y + 6;
            drawTogglePill(ctx, px, py, pillW, pillH, toggle.getValue());
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> {
                toggle.toggle();
                EmberClientMod.getConfigManager().save();
            });
        } else if (setting instanceof ChoiceSetting choice) {
            ctx.drawTextWithShadow(textRenderer, trimText(choice.getDisplayName(), w - 108), x + 8, y + 9, COL_TEXT_PRIMARY);
            int btnW = Math.min(98, Math.max(66, textRenderer.getWidth(choice.getValue()) + 16));
            int btnH = 16;
            int bx = x + w - btnW - 8;
            int by = y + 5;
            ctx.fill(bx, by, bx + btnW, by + btnH, rowHovered ? COL_CRIMSON_SOFT : COL_BG_CARD);
            ctx.drawBorder(bx, by, btnW, btnH, rowHovered ? COL_CRIMSON : COL_BORDER);
            ctx.drawCenteredTextWithShadow(textRenderer, trimText(choice.getValue(), btnW - 8),
                    bx + btnW / 2, by + 4, COL_TEXT_PRIMARY);
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> {
                choice.cycleNext();
                EmberClientMod.getConfigManager().save();
            });
        } else if (setting instanceof SliderSetting slider) {
            ctx.drawTextWithShadow(textRenderer, slider.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String valStr = slider.formatValue();
            ctx.drawTextWithShadow(textRenderer, valStr, x + w - textRenderer.getWidth(valStr) - 8, y + 6, COL_CRIMSON);

            int trackX = x + 8;
            int trackY = y + 21;
            int trackW = w - 16;
            int trackH = 6;
            drawSliderTrack(ctx, trackX, trackY, trackW, trackH, slider.getNormalized());
            addClippedHit(trackX - 2, trackY - 4, trackW + 4, trackH + 8, clipTop, clipBottom, (mx, my) -> {
                double norm = (mx - trackX) / (double) Math.max(1, trackW);
                slider.setFromNormalized(norm);
                EmberClientMod.getConfigManager().save();
                activeSliderDrag = new SliderDragTarget(trackX, trackW, value -> {
                    slider.setFromNormalized(value);
                    EmberClientMod.getConfigManager().save();
                });
            });
        } else if (setting instanceof ColorSetting color) {
            ctx.drawTextWithShadow(textRenderer, color.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String hex = color.toHex();
            ctx.drawTextWithShadow(textRenderer, hex, x + w - textRenderer.getWidth(hex) - 8, y + 6, COL_TEXT_SECONDARY);

            int sx = x + 8;
            int sy = y + 20;
            int sw = 14;
            for (int rgb : ColorSetting.PRESET_SWATCHES) {
                if (sx + sw > x + w - 6) break;
                boolean active = (color.getValue() & 0xFFFFFF) == (rgb & 0xFFFFFF);
                boolean hov = isInside(mouseX, mouseY, sx, sy, sw, 12);
                ctx.fill(sx, sy, sx + sw, sy + 12, 0xFF000000 | rgb);
                ctx.drawBorder(sx, sy, sw, 12, active ? 0xFFFFFFFF : (hov ? COL_CRIMSON : COL_BORDER_SUBTLE));
                final int pick = rgb;
                addClippedHit(sx, sy, sw, 12, clipTop, clipBottom, (mx, my) -> {
                    color.setValue(pick);
                    EmberClientMod.getConfigManager().save();
                });
                sx += sw + 5;
            }
        } else if (setting instanceof KeybindSetting kb) {
            ctx.drawTextWithShadow(textRenderer, trimText(kb.getDisplayName(), w - 92), x + 8, y + 9, COL_TEXT_PRIMARY);
            boolean capturing = capturingKeybind == kb;
            String label = capturing ? "Press key..." : kb.getKeyLabel();
            int btnW = Math.max(66, textRenderer.getWidth(label) + 14);
            int bx = x + w - btnW - 8;
            int by = y + 5;
            ctx.fill(bx, by, bx + btnW, by + 16, capturing ? COL_CRIMSON : (rowHovered ? COL_CRIMSON_SOFT : COL_BG_CARD));
            ctx.drawBorder(bx, by, btnW, 16, capturing ? 0xFFFFFFFF : (rowHovered ? COL_CRIMSON : COL_BORDER));
            ctx.drawCenteredTextWithShadow(textRenderer, label, bx + btnW / 2, by + 4, COL_TEXT_PRIMARY);
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> capturingKeybind = capturing ? null : kb);
        } else if (setting instanceof HudPositionSetting pos) {
            ctx.drawTextWithShadow(textRenderer, pos.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String[] labels = {"TL", "TR", "BL", "BR"};
            float[][] coords = {{0.015f, 0.03f}, {0.82f, 0.03f}, {0.015f, 0.72f}, {0.82f, 0.72f}};
            int px = x + w - 8 - (labels.length * 24);
            for (int i = 0; i < labels.length; i++) {
                int bx = px + i * 24;
                int by = y + 4;
                boolean hov = isInside(mouseX, mouseY, bx, by, 21, 13);
                ctx.fill(bx, by, bx + 21, by + 13, hov ? COL_CRIMSON_SOFT : COL_BG_CARD);
                ctx.drawBorder(bx, by, 21, 13, hov ? COL_CRIMSON : COL_BORDER_SUBTLE);
                ctx.drawCenteredTextWithShadow(textRenderer, labels[i], bx + 10, by + 3, COL_TEXT_SECONDARY);
                final float tx = coords[i][0];
                final float ty = coords[i][1];
                addClippedHit(bx, by, 21, 13, clipTop, clipBottom, (mx, my) -> {
                    pos.setPosition(tx, ty);
                    EmberClientMod.getConfigManager().save();
                });
            }

            int trackX = x + 28;
            int trackW = w - 68;
            ctx.drawTextWithShadow(textRenderer, "X", x + 10, y + 23, COL_TEXT_MUTED);
            String xPct = Math.round(pos.getX() * 100f) + "%";
            ctx.drawTextWithShadow(textRenderer, xPct, x + w - textRenderer.getWidth(xPct) - 8, y + 23, COL_TEXT_SECONDARY);
            drawSliderTrack(ctx, trackX, y + 24, trackW, 6, pos.getX() / 0.95f);
            addClippedHit(trackX - 2, y + 20, trackW + 4, 14, clipTop, clipBottom, (mx, my) -> {
                double norm = Math.max(0.0, Math.min(1.0, (mx - trackX) / (double) Math.max(1, trackW)));
                pos.setPosition((float) (norm * 0.95), pos.getY());
                EmberClientMod.getConfigManager().save();
                activeSliderDrag = new SliderDragTarget(trackX, trackW, v -> {
                    pos.setPosition((float) (v * 0.95), pos.getY());
                    EmberClientMod.getConfigManager().save();
                });
            });

            ctx.drawTextWithShadow(textRenderer, "Y", x + 10, y + 43, COL_TEXT_MUTED);
            String yPct = Math.round(pos.getY() * 100f) + "%";
            ctx.drawTextWithShadow(textRenderer, yPct, x + w - textRenderer.getWidth(yPct) - 8, y + 43, COL_TEXT_SECONDARY);
            drawSliderTrack(ctx, trackX, y + 44, trackW, 6, pos.getY() / 0.95f);
            addClippedHit(trackX - 2, y + 40, trackW + 4, 14, clipTop, clipBottom, (mx, my) -> {
                double norm = Math.max(0.0, Math.min(1.0, (mx - trackX) / (double) Math.max(1, trackW)));
                pos.setPosition(pos.getX(), (float) (norm * 0.95));
                EmberClientMod.getConfigManager().save();
                activeSliderDrag = new SliderDragTarget(trackX, trackW, v -> {
                    pos.setPosition(pos.getX(), (float) (v * 0.95));
                    EmberClientMod.getConfigManager().save();
                });
            });
        }
    }

    // ==================== TAB 2: COSMETICS ====================

    private void renderCosmeticsTab(DrawContext ctx, int mouseX, int mouseY) {
        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        CosmeticsRepository.ServiceState state = repo.getServiceState();

        // Top connection / mode status strip
        int stripH = 24;
        int statusBorder = switch (state) {
            case CONNECTED -> COL_GREEN;
            case OFFLINE_ERROR, SIGNED_OUT -> COL_CRIMSON;
            case DEV_OFFLINE_CATALOG, LOADING -> 0xFFF59E0B;
        };
        ctx.fill(contentX, contentY, contentX + contentW, contentY + stripH, COL_BG_HEADER);
        ctx.drawBorder(contentX, contentY, contentW, stripH, statusBorder);

        int refW = 54;
        int refX = contentX + contentW - refW - 5;
        int refY = contentY + 4;
        boolean refHov = isInside(mouseX, mouseY, refX, refY, refW, 16);
        ctx.fill(refX, refY, refX + refW, refY + 16, refHov ? COL_CRIMSON_SOFT : COL_BG_CARD);
        ctx.drawBorder(refX, refY, refW, 16, refHov ? COL_CRIMSON : COL_BORDER_SUBTLE);
        ctx.drawCenteredTextWithShadow(textRenderer, "Refresh", refX + refW / 2, refY + 4, COL_TEXT_PRIMARY);
        addHit(refX, refY, refW, 16, () -> {
            cosmeticActionFeedback = "";
            repo.refreshAsync();
        });

        ctx.drawTextWithShadow(textRenderer, trimText(repo.getStatusMessage(), contentW - refW - 18),
                contentX + 8, contentY + 8, COL_TEXT_PRIMARY);

        // Split: Left catalog list | Right preview & equip inspector
        int bodyY = contentY + stripH + 8;
        int bodyH = contentH - stripH - 8;
        int listW = Math.max(150, (int) (contentW * 0.54));
        int prevX = contentX + listW + 10;
        int prevW = contentW - listW - 10;

        List<CosmeticItem> items = repo.getCatalog();
        if (selectedCosmeticId == null && !items.isEmpty()) {
            selectedCosmeticId = items.get(0).id();
        }
        CosmeticItem selected = null;
        for (CosmeticItem item : items) {
            if (item.id().equals(selectedCosmeticId)) {
                selected = item;
                break;
            }
        }
        if (selected == null && !items.isEmpty()) {
            selected = items.get(0);
            selectedCosmeticId = selected.id();
        }

        // Left list background
        ctx.fill(contentX, bodyY, contentX + listW, bodyY + bodyH, COL_BG_CARD);
        ctx.drawBorder(contentX, bodyY, listW, bodyH, COL_BORDER_SUBTLE);

        if (items.isEmpty()) {
            ctx.drawCenteredTextWithShadow(
                    textRenderer,
                    state == CosmeticsRepository.ServiceState.LOADING ? "Loading cosmetics..." : "No cosmetics available.",
                    contentX + listW / 2,
                    bodyY + bodyH / 2 - 4,
                    COL_TEXT_MUTED
            );
        } else {
            ctx.enableScissor(contentX + 2, bodyY + 2, contentX + listW - 2, bodyY + bodyH - 2);
            int rowY = bodyY + 6 - cosmeticScroll;
            for (CosmeticItem item : items) {
                int rowH = 38;
                boolean isSel = selected != null && item.id().equals(selected.id());
                boolean hov = isInside(mouseX, mouseY, contentX + 6, rowY, listW - 12, rowH);
                if (rowY + rowH >= bodyY && rowY <= bodyY + bodyH) {
                    ctx.fill(contentX + 6, rowY, contentX + listW - 6, rowY + rowH,
                            isSel ? COL_BG_CARD_ACTIVE : (hov ? 0xE6201920 : COL_BG_HEADER));
                    ctx.drawBorder(contentX + 6, rowY, listW - 12, rowH,
                            isSel ? COL_CRIMSON : COL_BORDER_SUBTLE);

                    // Color swatch
                    ctx.fill(contentX + 12, rowY + 8, contentX + 34, rowY + 30, 0xFF000000 | item.previewColor());
                    ctx.drawBorder(contentX + 12, rowY + 8, 22, 22, 0x88FFFFFF);

                    ctx.drawTextWithShadow(textRenderer, trimText(item.name(), listW - 56),
                            contentX + 40, rowY + 7, COL_TEXT_PRIMARY);
                    String meta = item.category().toUpperCase() + " • " + item.status().getLabel();
                    ctx.drawTextWithShadow(textRenderer, trimText(meta, listW - 56),
                            contentX + 40, rowY + 20, item.status().getColor());

                    addClippedHit(contentX + 6, rowY, listW - 12, rowH, bodyY + 2, bodyY + bodyH - 2, (mx, my) -> {
                        selectedCosmeticId = item.id();
                        cosmeticActionFeedback = "";
                    });
                }
                rowY += rowH + 5;
            }
            ctx.disableScissor();

            int totalH = items.size() * 43 + 8;
            int maxScroll = Math.max(0, totalH - bodyH);
            if (cosmeticScroll > maxScroll) cosmeticScroll = maxScroll;
            if (maxScroll > 0) {
                drawScrollbar(ctx, contentX + listW - 5, bodyY + 4, 3, bodyH - 8, cosmeticScroll, maxScroll);
            }
        }

        // Right Preview Area
        ctx.fill(prevX, bodyY, prevX + prevW, bodyY + bodyH, COL_BG_CARD);
        ctx.drawBorder(prevX, bodyY, prevW, bodyH, COL_BORDER_SUBTLE);

        if (selected == null) {
            ctx.drawCenteredTextWithShadow(textRenderer, "Select a cosmetic to preview",
                    prevX + prevW / 2, bodyY + bodyH / 2 - 4, COL_TEXT_MUTED);
            return;
        }

        int pad = 10;
        int boxH = Math.max(66, Math.min(96, bodyH / 3));
        int boxX = prevX + pad;
        int boxY = bodyY + pad;
        int boxW = prevW - pad * 2;

        // Preview viewport
        ctx.fill(boxX, boxY, boxX + boxW, boxY + boxH, 0xFF0B080A);
        ctx.drawBorder(boxX, boxY, boxW, boxH, 0xFF000000 | selected.previewColor());

        String previewSrc = selected.catalogPhotoDataUrl() != null
                ? selected.catalogPhotoDataUrl()
                : selected.textureDataUrl();
        Identifier previewTex = EmberCapeTextureCache.getOrLoadPreviewTexture(selected.id(), previewSrc);
        if (previewTex != null) {
            int texSize = Math.min(boxW - 16, boxH - 12);
            int tx = boxX + (boxW - texSize) / 2;
            int ty = boxY + (boxH - texSize) / 2;
            ctx.drawTexture(previewTex, tx, ty, 0, 0, texSize, texSize, texSize, texSize);
        } else {
            int badgeSize = Math.min(44, boxH - 22);
            int bx = boxX + (boxW - badgeSize) / 2;
            int by = boxY + (boxH - badgeSize) / 2 - 5;
            ctx.fill(bx, by, bx + badgeSize, by + badgeSize, 0xFF000000 | selected.previewColor());
            ctx.drawBorder(bx, by, badgeSize, badgeSize, 0xAAFFFFFF);
            ctx.drawCenteredTextWithShadow(textRenderer, selected.category().toUpperCase(),
                    boxX + boxW / 2, boxY + boxH - 13, COL_TEXT_SECONDARY);
        }

        int infoY = boxY + boxH + 8;
        ctx.drawTextWithShadow(textRenderer, trimText(selected.name(), boxW), boxX, infoY, COL_TEXT_PRIMARY);
        infoY += 12;

        String badgeLine = selected.rarityLabel() + " • " + selected.status().getLabel() + " • " + selected.formattedPrice();
        ctx.drawTextWithShadow(textRenderer, trimText(badgeLine, boxW), boxX, infoY, selected.status().getColor());
        infoY += 13;

        List<String> descLines = wrapText(selected.description(), boxW, 3);
        for (String line : descLines) {
            if (infoY + 10 > bodyY + bodyH - 54) break;
            ctx.drawTextWithShadow(textRenderer, line, boxX, infoY, COL_TEXT_SECONDARY);
            infoY += 10;
        }

        // Honest visibility disclosure
        int visY = bodyY + bodyH - 44;
        String visNote = "Synced in-world to opted-in Ember players.";
        ctx.drawTextWithShadow(textRenderer, trimText(visNote, boxW), boxX, visY, COL_TEXT_MUTED);

        if (!cosmeticActionFeedback.isBlank()) {
            ctx.drawTextWithShadow(textRenderer, trimText(cosmeticActionFeedback, boxW),
                    boxX, visY - 11, 0xFFFDE68A);
        }

        // Equip / Unequip / Store Info button
        int btnY = bodyY + bodyH - 28;
        int btnH = 20;
        boolean canToggleEquip = selected.isOwnedOrEquipped() && !selected.devPreviewOnly() && !cosmeticBusy;
        boolean isEquipped = selected.status() == CosmeticOwnershipStatus.EQUIPPED;
        String btnLabel;
        if (cosmeticBusy) {
            btnLabel = "Updating...";
        } else if (selected.devPreviewOnly()) {
            btnLabel = "Dev Preview (Connect Backend)";
        } else if (isEquipped) {
            btnLabel = "Unequip";
        } else if (selected.status() == CosmeticOwnershipStatus.OWNED) {
            btnLabel = "Equip Cosmetic";
        } else {
            btnLabel = "Acquire in Launcher Store";
        }

        boolean btnHov = canToggleEquip && isInside(mouseX, mouseY, boxX, btnY, boxW, btnH);
        int btnBg = !canToggleEquip
                ? 0xAA1C181C
                : (isEquipped ? (btnHov ? COL_CRIMSON : COL_CRIMSON_SOFT) : (btnHov ? COL_GREEN : COL_GREEN_SOFT));
        int btnBorder = !canToggleEquip ? COL_BORDER_SUBTLE : (isEquipped ? COL_CRIMSON : COL_GREEN);

        ctx.fill(boxX, btnY, boxX + boxW, btnY + btnH, btnBg);
        ctx.drawBorder(boxX, btnY, boxW, btnH, btnBorder);
        ctx.drawCenteredTextWithShadow(textRenderer, trimText(btnLabel, boxW - 10),
                boxX + boxW / 2, btnY + 6, canToggleEquip ? COL_TEXT_PRIMARY : COL_TEXT_MUTED);

        final CosmeticItem targetItem = selected;
        if (canToggleEquip) {
            addHit(boxX, btnY, boxW, btnH, () -> {
                cosmeticBusy = true;
                cosmeticActionFeedback = "Syncing with Ember backend...";
                repo.setEquippedAsync(targetItem, !isEquipped).thenAccept(msg -> {
                    cosmeticBusy = false;
                    cosmeticActionFeedback = msg;
                });
            });
        }
    }

    // ==================== TAB 3: SETTINGS ====================

    private void renderSettingsTab(DrawContext ctx, int mouseX, int mouseY) {
        ConfigManager cfg = EmberClientMod.getConfigManager();
        int curY = contentY;

        // Card 1: Menu & Keybind
        int c1H = 74;
        ctx.fill(contentX, curY, contentX + contentW, curY + c1H, COL_BG_CARD);
        ctx.drawBorder(contentX, curY, contentW, c1H, COL_BORDER_SUBTLE);
        ctx.drawTextWithShadow(textRenderer, "MENU & CONTROLS", contentX + 10, curY + 8, COL_TEXT_MUTED);

        String bindName = EmberClientMod.getOpenMenuKey().getBoundKeyLocalizedText().getString();
        ctx.drawTextWithShadow(textRenderer, "Open Menu Keybind: " + bindName + "  (change in Options -> Controls -> Ember Client)",
                contentX + 10, curY + 22, COL_TEXT_PRIMARY);

        // Transitions toggle
        ctx.drawTextWithShadow(textRenderer, "Lightweight Menu Transitions", contentX + 10, curY + 40, COL_TEXT_SECONDARY);
        int tX = contentX + contentW - 44;
        int tY = curY + 37;
        drawTogglePill(ctx, tX, tY, 32, 14, cfg.isMenuTransitionsEnabled());
        addHit(contentX + 8, curY + 35, contentW - 16, 18, () -> {
            cfg.setMenuTransitionsEnabled(!cfg.isMenuTransitionsEnabled());
            cfg.save();
        });

        // Backdrop opacity slider
        ctx.drawTextWithShadow(textRenderer, "Backdrop Darkness", contentX + 10, curY + 57, COL_TEXT_SECONDARY);
        int sX = contentX + 130;
        int sW = Math.max(80, contentW - 184);
        float opNorm = (cfg.getMenuBackdropOpacity() - 0.35f) / 0.60f;
        drawSliderTrack(ctx, sX, curY + 58, sW, 6, opNorm);
        String opPct = Math.round(cfg.getMenuBackdropOpacity() * 100f) + "%";
        ctx.drawTextWithShadow(textRenderer, opPct, contentX + contentW - textRenderer.getWidth(opPct) - 10, curY + 57, COL_TEXT_PRIMARY);
        addHit(sX - 2, curY + 53, sW + 4, 16, (mx, my) -> {
            double norm = Math.max(0.0, Math.min(1.0, (mx - sX) / (double) Math.max(1, sW)));
            cfg.setMenuBackdropOpacity((float) (0.35 + norm * 0.60));
            cfg.save();
            activeSliderDrag = new SliderDragTarget(sX, sW, v -> {
                cfg.setMenuBackdropOpacity((float) (0.35 + v * 0.60));
                cfg.save();
            });
        });

        curY += c1H + 10;

        // Card 2: Profile Configuration
        int c2H = 74;
        ctx.fill(contentX, curY, contentX + contentW, curY + c2H, COL_BG_CARD);
        ctx.drawBorder(contentX, curY, contentW, c2H, COL_BORDER_SUBTLE);
        ctx.drawTextWithShadow(textRenderer, "PROFILE CONFIGURATION", contentX + 10, curY + 8, COL_TEXT_MUTED);
        ctx.drawTextWithShadow(textRenderer,
                trimText("Config file: " + cfg.getConfigPath().toString(), contentW - 20),
                contentX + 10, curY + 22, COL_TEXT_SECONDARY);

        int btnY = curY + 40;
        int reloadW = 92;
        boolean relHov = isInside(mouseX, mouseY, contentX + 10, btnY, reloadW, 20);
        ctx.fill(contentX + 10, btnY, contentX + 10 + reloadW, btnY + 20, relHov ? COL_BG_CARD_ACTIVE : COL_BG_HEADER);
        ctx.drawBorder(contentX + 10, btnY, reloadW, 20, relHov ? COL_CRIMSON : COL_BORDER);
        ctx.drawCenteredTextWithShadow(textRenderer, "Reload Config", contentX + 10 + reloadW / 2, btnY + 6, COL_TEXT_PRIMARY);
        addHit(contentX + 10, btnY, reloadW, 20, () -> {
            cfg.load();
            confirmResetAll = false;
            settingsFeedback = "Reloaded config from profile directory.";
        });

        String resetText = confirmResetAll ? "Click Again to Reset All" : "Reset All Defaults";
        int resetW = Math.max(110, textRenderer.getWidth(resetText) + 18);
        int resetX = contentX + 10 + reloadW + 8;
        boolean resHov = isInside(mouseX, mouseY, resetX, btnY, resetW, 20);
        ctx.fill(resetX, btnY, resetX + resetW, btnY + 20,
                confirmResetAll ? COL_CRIMSON : (resHov ? COL_CRIMSON_SOFT : COL_BG_HEADER));
        ctx.drawBorder(resetX, btnY, resetW, 20, COL_CRIMSON);
        ctx.drawCenteredTextWithShadow(textRenderer, resetText, resetX + resetW / 2, btnY + 6, COL_TEXT_PRIMARY);
        addHit(resetX, btnY, resetW, 20, () -> {
            if (!confirmResetAll) {
                confirmResetAll = true;
                settingsFeedback = "Press again to reset all module and menu settings.";
            } else {
                cfg.resetToDefaults();
                cfg.save();
                confirmResetAll = false;
                settingsFeedback = "All Ember Client settings reset to safe defaults.";
            }
        });

        if (!settingsFeedback.isBlank()) {
            ctx.drawTextWithShadow(textRenderer, trimText(settingsFeedback, contentW - 20),
                    contentX + 10, curY + 63, COL_GREEN);
        }

        curY += c2H + 10;

        // Card 3: About
        int remainH = Math.max(46, (contentY + contentH) - curY);
        ctx.fill(contentX, curY, contentX + contentW, curY + remainH, COL_BG_CARD);
        ctx.drawBorder(contentX, curY, contentW, remainH, COL_BORDER_SUBTLE);
        ctx.drawTextWithShadow(textRenderer, "ABOUT EMBER CLIENT MOD", contentX + 10, curY + 8, COL_TEXT_MUTED);
        ctx.drawTextWithShadow(textRenderer,
                "Ember Client v" + EmberClientMod.MOD_VERSION + " • Minecraft 1.21.1 (Fabric) • Java 21+ • Config v" + ConfigManager.SCHEMA_VERSION,
                contentX + 10, curY + 22, COL_TEXT_PRIMARY);
        if (remainH >= 48) {
            ctx.drawTextWithShadow(textRenderer,
                    "Keyboard shortcuts: [1] Modules  [2] Cosmetics  [3] Settings  [Tab] Next Tab  [Esc] Close",
                    contentX + 10, curY + 35, COL_TEXT_SECONDARY);
        }
    }

    // ==================== INPUT HANDLING ====================

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button == 0) {
            // Iterate in reverse so topmost elements win
            for (int i = hitRects.size() - 1; i >= 0; i--) {
                HitRect rect = hitRects.get(i);
                if (isInside(mouseX, mouseY, rect.x, rect.y, rect.w, rect.h)) {
                    if (client != null) {
                        client.getSoundManager().play(PositionedSoundInstance.master(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    }
                    rect.onClick.accept(mouseX, mouseY);
                    return true;
                }
            }
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean mouseDragged(double mouseX, double mouseY, int button, double deltaX, double deltaY) {
        if (button == 0 && activeSliderDrag != null) {
            double norm = Math.max(0.0, Math.min(1.0, (mouseX - activeSliderDrag.trackX) / (double) Math.max(1, activeSliderDrag.trackW)));
            activeSliderDrag.onChange.accept(norm);
            return true;
        }
        return super.mouseDragged(mouseX, mouseY, button, deltaX, deltaY);
    }

    @Override
    public boolean mouseReleased(double mouseX, double mouseY, int button) {
        if (button == 0) {
            activeSliderDrag = null;
        }
        return super.mouseReleased(mouseX, mouseY, button);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        int step = (int) Math.round(-verticalAmount * 18.0);
        if (activeTab == Tab.MODULES) {
            settingsScroll = Math.max(0, settingsScroll + step);
            return true;
        }
        if (activeTab == Tab.COSMETICS) {
            cosmeticScroll = Math.max(0, cosmeticScroll + step);
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (capturingKeybind != null) {
            if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
                capturingKeybind.setValue(GLFW.GLFW_KEY_UNKNOWN);
            } else {
                capturingKeybind.setValue(keyCode);
            }
            EmberClientMod.getConfigManager().save();
            capturingKeybind = null;
            return true;
        }

        if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
            close();
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_1) {
            activeTab = Tab.MODULES;
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_2) {
            activeTab = Tab.COSMETICS;
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_3) {
            activeTab = Tab.SETTINGS;
            return true;
        }
        if (keyCode == GLFW.GLFW_KEY_TAB) {
            Tab[] tabs = Tab.values();
            activeTab = tabs[(activeTab.ordinal() + 1) % tabs.length];
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    // ==================== DRAWING HELPERS ====================

    private void drawTogglePill(DrawContext ctx, int x, int y, int w, int h, boolean on) {
        ctx.fill(x, y, x + w, y + h, on ? COL_GREEN_SOFT : 0xFF1F1B20);
        ctx.drawBorder(x, y, w, h, on ? COL_GREEN : COL_BORDER_SUBTLE);
        int knobSize = h - 4;
        int knobX = on ? (x + w - knobSize - 2) : (x + 2);
        ctx.fill(knobX, y + 2, knobX + knobSize, y + 2 + knobSize, on ? COL_GREEN : COL_TEXT_SECONDARY);
    }

    private void drawSliderTrack(DrawContext ctx, int x, int y, int w, int h, float norm) {
        float clamped = Math.max(0f, Math.min(1f, norm));
        ctx.fill(x, y, x + w, y + h, 0xFF221D22);
        int fillW = Math.round(w * clamped);
        if (fillW > 0) {
            ctx.fill(x, y, x + fillW, y + h, COL_CRIMSON);
        }
        ctx.drawBorder(x, y, w, h, COL_BORDER_SUBTLE);
        int thumbX = x + Math.max(0, Math.min(w - 4, fillW - 2));
        ctx.fill(thumbX, y - 2, thumbX + 4, y + h + 2, COL_TEXT_PRIMARY);
    }

    private String trimText(String text, int maxWidth) {
        if (text == null) return "";
        if (maxWidth <= 8 || textRenderer.getWidth(text) <= maxWidth) return text;
        return textRenderer.trimToWidth(text, Math.max(4, maxWidth - 8)) + "...";
    }

    private List<String> wrapText(String text, int maxWidth, int maxLines) {
        List<String> lines = new ArrayList<>();
        if (text == null || text.isBlank() || maxWidth <= 20) return lines;
        String[] words = text.split("\\s+");
        StringBuilder cur = new StringBuilder();
        for (String word : words) {
            String candidate = cur.isEmpty() ? word : cur + " " + word;
            if (textRenderer.getWidth(candidate) <= maxWidth) {
                cur = new StringBuilder(candidate);
            } else {
                if (!cur.isEmpty()) {
                    lines.add(cur.toString());
                    if (lines.size() >= maxLines) return lines;
                }
                cur = new StringBuilder(word);
            }
        }
        if (!cur.isEmpty() && lines.size() < maxLines) {
            lines.add(cur.toString());
        }
        return lines;
    }

    private void drawScrollbar(DrawContext ctx, int x, int y, int w, int h, int scroll, int maxScroll) {
        if (h <= 8 || maxScroll <= 0) return;
        ctx.fill(x, y, x + w, y + h, 0x661C181C);
        int thumbH = Math.max(18, Math.round(h * (h / (float) (h + maxScroll))));
        int thumbY = y + Math.round((h - thumbH) * (scroll / (float) maxScroll));
        ctx.fill(x, thumbY, x + w, thumbY + thumbH, COL_CRIMSON);
    }

    private void addHit(int x, int y, int w, int h, Runnable action) {
        hitRects.add(new HitRect(x, y, w, h, (mx, my) -> action.run()));
    }

    private void addHit(int x, int y, int w, int h, ClickHandler action) {
        hitRects.add(new HitRect(x, y, w, h, action));
    }

    private void addClippedHit(int x, int y, int w, int h, int clipTop, int clipBottom, ClickHandler action) {
        int top = Math.max(y, clipTop);
        int bottom = Math.min(y + h, clipBottom);
        if (bottom > top) {
            hitRects.add(new HitRect(x, top, w, bottom - top, action));
        }
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }

    @FunctionalInterface
    private interface ClickHandler {
        void accept(double mx, double my);
    }

    private record HitRect(int x, int y, int w, int h, ClickHandler onClick) {}

    private record SliderDragTarget(int trackX, int trackW, java.util.function.DoubleConsumer onChange) {}
}
