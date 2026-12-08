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

import java.util.ArrayList;
import java.util.List;

/**
 * Client-side, non-pausing Ember Client in-game menu for Minecraft 26.3 (Fabric).
 */
public final class EmberMenuScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.fromNamespaceAndPath("emberclient", "icon.png");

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
    private String selectedModuleId;
    private int settingsScroll = 0;
    private SliderDragTarget activeSliderDrag = null;
    private KeybindSetting capturingKeybind = null;

    private int cosmeticScroll = 0;
    private String selectedCosmeticId = null;
    private volatile String cosmeticActionFeedback = "";
    private volatile boolean cosmeticBusy = false;

    private boolean confirmResetAll = false;
    private String settingsFeedback = "";

    private int panelX, panelY, panelW, panelH;
    private int contentX, contentY, contentW, contentH;
    private final List<HitRect> hitRects = new ArrayList<>();

    public EmberMenuScreen() {
        super(Component.literal("Ember Client"));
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
    public boolean isPauseScreen() {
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
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        computeLayout();
        hitRects.clear();

        ConfigManager cfg = EmberClientMod.getConfigManager();
        float progress = cfg.isMenuTransitionsEnabled()
                ? Math.min(1.0f, (System.currentTimeMillis() - openedAtMs) / 140.0f)
                : 1.0f;

        int backdropAlpha = Math.round(cfg.getMenuBackdropOpacity() * 255f * progress);
        g.fill(0, 0, width, height, (backdropAlpha << 24) | 0x060507);

        int slideOffset = cfg.isMenuTransitionsEnabled() ? Math.round((1.0f - progress) * 8f) : 0;
        g.pose().pushMatrix();
        g.pose().translate(0, slideOffset);

        g.fill(panelX, panelY, panelX + panelW, panelY + panelH, COL_BG_PANEL);
        g.outline(panelX, panelY, panelW, panelH, COL_BORDER);

        renderHeader(g, mouseX, mouseY);

        switch (activeTab) {
            case MODULES -> renderModulesTab(g, mouseX, mouseY);
            case COSMETICS -> renderCosmeticsTab(g, mouseX, mouseY);
            case SETTINGS -> renderSettingsTab(g, mouseX, mouseY);
        }

        g.pose().popMatrix();
        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    private void renderHeader(GuiGraphicsExtractor g, int mouseX, int mouseY) {
        int headerH = 38;
        g.fill(panelX + 1, panelY + 1, panelX + panelW - 1, panelY + headerH, COL_BG_HEADER);
        g.fill(panelX + 1, panelY + headerH, panelX + panelW - 1, panelY + headerH + 1, COL_BORDER_SUBTLE);

        int logoX = panelX + 10;
        int logoY = panelY + 9;
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO_TEX, logoX, logoY, 0f, 0f, 20, 20, 20, 20);
        g.text(font, "EMBER CLIENT", logoX + 26, panelY + 11, COL_TEXT_PRIMARY);
        g.text(font, "v" + EmberClientMod.MOD_VERSION, logoX + 26, panelY + 22, COL_TEXT_MUTED);

        int closeSize = 20;
        int closeX = panelX + panelW - closeSize - 9;
        int closeY = panelY + 9;
        boolean closeHover = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        g.fill(closeX, closeY, closeX + closeSize, closeY + closeSize, closeHover ? COL_CRIMSON : COL_BG_CARD);
        g.outline(closeX, closeY, closeSize, closeSize, closeHover ? COL_CRIMSON : COL_BORDER_SUBTLE);
        g.centeredText(font, "X", closeX + closeSize / 2, closeY + 6, COL_TEXT_PRIMARY);
        addHit(closeX, closeY, closeSize, closeSize, this::onClose);

        Tab[] tabs = Tab.values();
        int tabGap = 6;
        int tabH = 22;
        int tabY = panelY + 8;
        int totalTabW = 0;
        int[] tabWidths = new int[tabs.length];
        for (int i = 0; i < tabs.length; i++) {
            tabWidths[i] = Math.max(58, font.width(tabs[i].label) + 18);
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

            g.fill(curX, tabY, curX + tw, tabY + tabH, selected ? COL_CRIMSON_SOFT : (hovered ? COL_BG_CARD : 0x00000000));
            g.outline(curX, tabY, tw, tabH, selected ? COL_CRIMSON : (hovered ? COL_BORDER : COL_BORDER_SUBTLE));
            g.centeredText(font, tab.label, curX + tw / 2, tabY + 7, selected ? COL_TEXT_PRIMARY : COL_TEXT_SECONDARY);
            final Tab target = tab;
            addHit(curX, tabY, tw, tabH, () -> {
                activeTab = target;
                capturingKeybind = null;
                confirmResetAll = false;
            });
            curX += tw + tabGap;
        }
    }

    private void renderModulesTab(GuiGraphicsExtractor g, int mouseX, int mouseY) {
        int leftW = Math.min(180, Math.max(125, contentW / 3));
        int rightX = contentX + leftW + 10;
        int rightW = contentW - leftW - 10;

        g.text(font, "MODULES", contentX + 2, contentY, COL_TEXT_MUTED);
        int cardY = contentY + 13;
        List<EmberModule> modules = EmberClientMod.getModuleManager().getModules();

        for (EmberModule mod : modules) {
            int cardH = 44;
            boolean selected = mod.getId().equals(selectedModuleId);
            boolean hovered = isInside(mouseX, mouseY, contentX, cardY, leftW, cardH);

            g.fill(contentX, cardY, contentX + leftW, cardY + cardH,
                    selected ? COL_BG_CARD_ACTIVE : (hovered ? 0xE61E181E : COL_BG_CARD));
            g.outline(contentX, cardY, leftW, cardH, selected ? COL_CRIMSON : COL_BORDER_SUBTLE);

            g.text(font, trimText(mod.getDisplayName(), leftW - 46), contentX + 8, cardY + 8, COL_TEXT_PRIMARY);
            g.text(font, mod.getCategory().getDisplayName(), contentX + 8, cardY + 21, COL_TEXT_MUTED);

            int pillW = 30;
            int pillH = 15;
            int pillX = contentX + leftW - pillW - 7;
            int pillY = cardY + 14;
            drawTogglePill(g, pillX, pillY, pillW, pillH, mod.isEnabled());
            addHit(pillX, pillY, pillW, pillH, () -> {
                mod.toggle();
                EmberClientMod.getConfigManager().save();
            });
            addHit(contentX, cardY, leftW - pillW - 10, cardH, () -> {
                selectedModuleId = mod.getId();
                settingsScroll = 0;
                capturingKeybind = null;
            });

            cardY += cardH + 6;
        }

        if (cardY + 34 <= contentY + contentH) {
            g.fill(contentX, cardY + 2, contentX + leftW, cardY + 34, 0xAA120F12);
            g.outline(contentX, cardY + 2, leftW, 32, COL_BORDER_SUBTLE);
            g.text(font, "More Modules", contentX + 8, cardY + 8, COL_TEXT_SECONDARY);
            g.text(font, "Coming soon", contentX + 8, cardY + 19, COL_TEXT_MUTED);
        }

        EmberModule selected = EmberClientMod.getModuleManager().getById(selectedModuleId);
        g.fill(rightX, contentY, rightX + rightW, contentY + contentH, COL_BG_CARD);
        g.outline(rightX, contentY, rightW, contentH, COL_BORDER_SUBTLE);

        if (selected == null) {
            g.centeredText(font, "Select a module to configure.", rightX + rightW / 2, contentY + contentH / 2 - 4, COL_TEXT_MUTED);
            return;
        }

        int pad = 10;
        int curY = contentY + pad;
        g.text(font, selected.getDisplayName(), rightX + pad, curY, COL_TEXT_PRIMARY);

        int resetW = 46;
        int resetH = 16;
        int resetX = rightX + rightW - pad - resetW;
        int resetY = curY - 2;
        boolean resetHover = isInside(mouseX, mouseY, resetX, resetY, resetW, resetH);
        g.fill(resetX, resetY, resetX + resetW, resetY + resetH, resetHover ? COL_CRIMSON_SOFT : COL_BG_HEADER);
        g.outline(resetX, resetY, resetW, resetH, resetHover ? COL_CRIMSON : COL_BORDER_SUBTLE);
        g.centeredText(font, "Reset", resetX + resetW / 2, resetY + 4, COL_TEXT_SECONDARY);
        addHit(resetX, resetY, resetW, resetH, () -> {
            selected.resetDefaults();
            EmberClientMod.getConfigManager().save();
        });

        curY += 12;
        g.text(font, trimText(selected.getDescription(), rightW - pad * 2), rightX + pad, curY, COL_TEXT_SECONDARY);
        curY += 13;
        g.fill(rightX + pad, curY, rightX + rightW - pad, curY + 1, COL_BORDER_SUBTLE);
        curY += 7;

        int listTop = curY;
        int listBottom = contentY + contentH - 8;
        int innerW = rightW - pad * 2;

        g.enableScissor(rightX + 2, listTop, rightX + rightW - 2, listBottom);
        int drawY = listTop - settingsScroll;
        for (Setting<?> setting : selected.getSettings()) {
            int rowH = getSettingRowHeight(setting);
            if (drawY + rowH >= listTop - 4 && drawY <= listBottom + 4) {
                renderSettingRow(g, setting, rightX + pad, drawY, innerW, rowH, mouseX, mouseY, listTop, listBottom);
            }
            drawY += rowH + 6;
        }
        g.disableScissor();

        int totalContentH = Math.max(0, (drawY + settingsScroll) - listTop);
        int maxScroll = Math.max(0, totalContentH - (listBottom - listTop));
        if (settingsScroll > maxScroll) settingsScroll = maxScroll;
        if (maxScroll > 0) {
            drawScrollbar(g, rightX + rightW - 5, listTop, 3, listBottom - listTop, settingsScroll, maxScroll);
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
            GuiGraphicsExtractor g,
            Setting<?> setting,
            int x, int y, int w, int h,
            int mouseX, int mouseY,
            int clipTop, int clipBottom
    ) {
        boolean rowHovered = isInside(mouseX, mouseY, x, Math.max(y, clipTop), w, Math.max(0, Math.min(y + h, clipBottom) - Math.max(y, clipTop)));
        boolean isWholeRowInteractive = setting instanceof ToggleSetting
                || setting instanceof ChoiceSetting
                || setting instanceof KeybindSetting;
        g.fill(x, y, x + w, y + h, (isWholeRowInteractive && rowHovered) ? 0xF01C151A : COL_BG_HEADER);
        g.outline(x, y, w, h, (isWholeRowInteractive && rowHovered) ? COL_BORDER : COL_BORDER_SUBTLE);

        if (setting instanceof ToggleSetting toggle) {
            g.text(font, trimText(toggle.getDisplayName(), w - 50), x + 8, y + 9, COL_TEXT_PRIMARY);
            int px = x + w - 40;
            int py = y + 6;
            drawTogglePill(g, px, py, 32, 14, toggle.getValue());
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> {
                toggle.toggle();
                EmberClientMod.getConfigManager().save();
            });
        } else if (setting instanceof ChoiceSetting choice) {
            g.text(font, trimText(choice.getDisplayName(), w - 108), x + 8, y + 9, COL_TEXT_PRIMARY);
            int btnW = Math.min(98, Math.max(66, font.width(choice.getValue()) + 16));
            int bx = x + w - btnW - 8;
            int by = y + 5;
            g.fill(bx, by, bx + btnW, by + 16, rowHovered ? COL_CRIMSON_SOFT : COL_BG_CARD);
            g.outline(bx, by, btnW, 16, rowHovered ? COL_CRIMSON : COL_BORDER);
            g.centeredText(font, trimText(choice.getValue(), btnW - 8), bx + btnW / 2, by + 4, COL_TEXT_PRIMARY);
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> {
                choice.cycleNext();
                EmberClientMod.getConfigManager().save();
            });
        } else if (setting instanceof SliderSetting slider) {
            g.text(font, slider.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String valStr = slider.formatValue();
            g.text(font, valStr, x + w - font.width(valStr) - 8, y + 6, COL_CRIMSON);
            int trackX = x + 8;
            int trackY = y + 21;
            int trackW = w - 16;
            drawSliderTrack(g, trackX, trackY, trackW, 6, slider.getNormalized());
            addClippedHit(trackX - 2, trackY - 5, trackW + 4, 16, clipTop, clipBottom, (mx, my) -> {
                double norm = Math.max(0.0, Math.min(1.0, (mx - trackX) / (double) Math.max(1, trackW)));
                slider.setFromNormalized(norm);
                EmberClientMod.getConfigManager().save();
                activeSliderDrag = new SliderDragTarget(trackX, trackW, v -> {
                    slider.setFromNormalized(v);
                    EmberClientMod.getConfigManager().save();
                });
            });
        } else if (setting instanceof ColorSetting color) {
            g.text(font, color.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String hex = color.toHex();
            g.text(font, hex, x + w - font.width(hex) - 8, y + 6, COL_TEXT_SECONDARY);
            int sx = x + 8;
            int sy = y + 20;
            for (int rgb : ColorSetting.PRESET_SWATCHES) {
                if (sx + 14 > x + w - 6) break;
                boolean active = (color.getValue() & 0xFFFFFF) == (rgb & 0xFFFFFF);
                g.fill(sx, sy, sx + 14, sy + 12, 0xFF000000 | rgb);
                g.outline(sx, sy, 14, 12, active ? 0xFFFFFFFF : COL_BORDER_SUBTLE);
                final int pick = rgb;
                addClippedHit(sx - 1, sy - 1, 16, 14, clipTop, clipBottom, (mx, my) -> {
                    color.setValue(pick);
                    EmberClientMod.getConfigManager().save();
                });
                sx += 19;
            }
        } else if (setting instanceof KeybindSetting kb) {
            g.text(font, trimText(kb.getDisplayName(), w - 92), x + 8, y + 9, COL_TEXT_PRIMARY);
            boolean capturing = capturingKeybind == kb;
            String label = capturing ? "Press key..." : kb.getKeyLabel();
            int btnW = Math.max(66, font.width(label) + 14);
            int bx = x + w - btnW - 8;
            int by = y + 5;
            g.fill(bx, by, bx + btnW, by + 16, capturing ? COL_CRIMSON : (rowHovered ? COL_CRIMSON_SOFT : COL_BG_CARD));
            g.outline(bx, by, btnW, 16, capturing ? 0xFFFFFFFF : COL_BORDER);
            g.centeredText(font, label, bx + btnW / 2, by + 4, COL_TEXT_PRIMARY);
            addClippedHit(x, y, w, h, clipTop, clipBottom, (mx, my) -> capturingKeybind = capturing ? null : kb);
        } else if (setting instanceof HudPositionSetting pos) {
            g.text(font, pos.getDisplayName(), x + 8, y + 6, COL_TEXT_PRIMARY);
            String[] labels = {"TL", "TR", "BL", "BR"};
            float[][] coords = {{0.015f, 0.03f}, {0.82f, 0.03f}, {0.015f, 0.72f}, {0.82f, 0.72f}};
            int px = x + w - 8 - (labels.length * 24);
            for (int i = 0; i < labels.length; i++) {
                int bx = px + i * 24;
                int by = y + 4;
                boolean hov = isInside(mouseX, mouseY, bx, by, 21, 13);
                g.fill(bx, by, bx + 21, by + 13, hov ? COL_CRIMSON_SOFT : COL_BG_CARD);
                g.outline(bx, by, 21, 13, hov ? COL_CRIMSON : COL_BORDER_SUBTLE);
                g.centeredText(font, labels[i], bx + 10, by + 3, COL_TEXT_SECONDARY);
                final float tx = coords[i][0];
                final float ty = coords[i][1];
                addClippedHit(bx, by, 21, 13, clipTop, clipBottom, (mx, my) -> {
                    pos.setPosition(tx, ty);
                    EmberClientMod.getConfigManager().save();
                });
            }

            int trackX = x + 28;
            int trackW = w - 68;
            g.text(font, "X", x + 10, y + 23, COL_TEXT_MUTED);
            String xPct = Math.round(pos.getX() * 100f) + "%";
            g.text(font, xPct, x + w - font.width(xPct) - 8, y + 23, COL_TEXT_SECONDARY);
            drawSliderTrack(g, trackX, y + 24, trackW, 6, pos.getX() / 0.95f);
            addClippedHit(trackX - 2, y + 20, trackW + 4, 14, clipTop, clipBottom, (mx, my) -> {
                double norm = Math.max(0.0, Math.min(1.0, (mx - trackX) / (double) Math.max(1, trackW)));
                pos.setPosition((float) (norm * 0.95), pos.getY());
                EmberClientMod.getConfigManager().save();
                activeSliderDrag = new SliderDragTarget(trackX, trackW, v -> {
                    pos.setPosition((float) (v * 0.95), pos.getY());
                    EmberClientMod.getConfigManager().save();
                });
            });

            g.text(font, "Y", x + 10, y + 43, COL_TEXT_MUTED);
            String yPct = Math.round(pos.getY() * 100f) + "%";
            g.text(font, yPct, x + w - font.width(yPct) - 8, y + 43, COL_TEXT_SECONDARY);
            drawSliderTrack(g, trackX, y + 44, trackW, 6, pos.getY() / 0.95f);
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

    private void renderCosmeticsTab(GuiGraphicsExtractor g, int mouseX, int mouseY) {
        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        CosmeticsRepository.ServiceState state = repo.getServiceState();

        int stripH = 24;
        int statusBorder = switch (state) {
            case CONNECTED -> COL_GREEN;
            case OFFLINE_ERROR, SIGNED_OUT -> COL_CRIMSON;
            case DEV_OFFLINE_CATALOG, LOADING -> 0xFFF59E0B;
        };
        g.fill(contentX, contentY, contentX + contentW, contentY + stripH, COL_BG_HEADER);
        g.outline(contentX, contentY, contentW, stripH, statusBorder);

        int refW = 54;
        int refX = contentX + contentW - refW - 5;
        int refY = contentY + 4;
        boolean refHov = isInside(mouseX, mouseY, refX, refY, refW, 16);
        g.fill(refX, refY, refX + refW, refY + 16, refHov ? COL_CRIMSON_SOFT : COL_BG_CARD);
        g.outline(refX, refY, refW, 16, refHov ? COL_CRIMSON : COL_BORDER_SUBTLE);
        g.centeredText(font, "Refresh", refX + refW / 2, refY + 4, COL_TEXT_PRIMARY);
        addHit(refX, refY, refW, 16, () -> {
            cosmeticActionFeedback = "";
            repo.refreshAsync();
        });

        g.text(font, trimText(repo.getStatusMessage(), contentW - refW - 18), contentX + 8, contentY + 8, COL_TEXT_PRIMARY);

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

        g.fill(contentX, bodyY, contentX + listW, bodyY + bodyH, COL_BG_CARD);
        g.outline(contentX, bodyY, listW, bodyH, COL_BORDER_SUBTLE);

        if (items.isEmpty()) {
            g.centeredText(font, state == CosmeticsRepository.ServiceState.LOADING ? "Loading cosmetics..." : "No cosmetics available.",
                    contentX + listW / 2, bodyY + bodyH / 2 - 4, COL_TEXT_MUTED);
        } else {
            g.enableScissor(contentX + 2, bodyY + 2, contentX + listW - 2, bodyY + bodyH - 2);
            int rowY = bodyY + 6 - cosmeticScroll;
            for (CosmeticItem item : items) {
                int rowH = 38;
                boolean isSel = selected != null && item.id().equals(selected.id());
                boolean hov = isInside(mouseX, mouseY, contentX + 6, rowY, listW - 12, rowH);
                if (rowY + rowH >= bodyY && rowY <= bodyY + bodyH) {
                    g.fill(contentX + 6, rowY, contentX + listW - 6, rowY + rowH,
                            isSel ? COL_BG_CARD_ACTIVE : (hov ? 0xE6201920 : COL_BG_HEADER));
                    g.outline(contentX + 6, rowY, listW - 12, rowH, isSel ? COL_CRIMSON : COL_BORDER_SUBTLE);

                    g.fill(contentX + 12, rowY + 8, contentX + 34, rowY + 30, 0xFF000000 | item.previewColor());
                    g.outline(contentX + 12, rowY + 8, 22, 22, 0x88FFFFFF);

                    g.text(font, trimText(item.name(), listW - 56), contentX + 40, rowY + 7, COL_TEXT_PRIMARY);
                    String meta = item.category().toUpperCase() + " • " + item.status().getLabel();
                    g.text(font, trimText(meta, listW - 56), contentX + 40, rowY + 20, item.status().getColor());

                    addClippedHit(contentX + 6, rowY, listW - 12, rowH, bodyY + 2, bodyY + bodyH - 2, (mx, my) -> {
                        selectedCosmeticId = item.id();
                        cosmeticActionFeedback = "";
                    });
                }
                rowY += rowH + 5;
            }
            g.disableScissor();

            int maxScroll = Math.max(0, (items.size() * 43 + 8) - bodyH);
            if (cosmeticScroll > maxScroll) cosmeticScroll = maxScroll;
            if (maxScroll > 0) {
                drawScrollbar(g, contentX + listW - 5, bodyY + 4, 3, bodyH - 8, cosmeticScroll, maxScroll);
            }
        }

        g.fill(prevX, bodyY, prevX + prevW, bodyY + bodyH, COL_BG_CARD);
        g.outline(prevX, bodyY, prevW, bodyH, COL_BORDER_SUBTLE);

        if (selected == null) {
            g.centeredText(font, "Select a cosmetic to preview", prevX + prevW / 2, bodyY + bodyH / 2 - 4, COL_TEXT_MUTED);
            return;
        }

        int pad = 10;
        int boxH = Math.max(66, Math.min(96, bodyH / 3));
        int boxX = prevX + pad;
        int boxY = bodyY + pad;
        int boxW = prevW - pad * 2;

        g.fill(boxX, boxY, boxX + boxW, boxY + boxH, 0xFF0B080A);
        g.outline(boxX, boxY, boxW, boxH, 0xFF000000 | selected.previewColor());

        String previewSrc = selected.catalogPhotoDataUrl() != null ? selected.catalogPhotoDataUrl() : selected.textureDataUrl();
        Identifier previewTex = EmberCapeTextureCache.getOrLoadPreviewTexture(selected.id(), previewSrc);
        if (previewTex != null) {
            int texSize = Math.min(boxW - 16, boxH - 12);
            int tx = boxX + (boxW - texSize) / 2;
            int ty = boxY + (boxH - texSize) / 2;
            g.blit(RenderPipelines.GUI_TEXTURED, previewTex, tx, ty, 0f, 0f, texSize, texSize, texSize, texSize);
        } else {
            int badgeSize = Math.min(44, boxH - 22);
            int bx = boxX + (boxW - badgeSize) / 2;
            int by = boxY + (boxH - badgeSize) / 2 - 5;
            g.fill(bx, by, bx + badgeSize, by + badgeSize, 0xFF000000 | selected.previewColor());
            g.outline(bx, by, badgeSize, badgeSize, 0xAAFFFFFF);
            g.centeredText(font, selected.category().toUpperCase(), boxX + boxW / 2, boxY + boxH - 13, COL_TEXT_SECONDARY);
        }

        int infoY = boxY + boxH + 8;
        g.text(font, trimText(selected.name(), boxW), boxX, infoY, COL_TEXT_PRIMARY);
        infoY += 12;

        String badgeLine = selected.rarityLabel() + " • " + selected.status().getLabel() + " • " + selected.formattedPrice();
        g.text(font, trimText(badgeLine, boxW), boxX, infoY, selected.status().getColor());
        infoY += 13;

        for (String line : wrapText(selected.description(), boxW, 3)) {
            if (infoY + 10 > bodyY + bodyH - 54) break;
            g.text(font, line, boxX, infoY, COL_TEXT_SECONDARY);
            infoY += 10;
        }

        int visY = bodyY + bodyH - 44;
        g.text(font, trimText("Synced in-world to opted-in Ember players.", boxW), boxX, visY, COL_TEXT_MUTED);
        if (!cosmeticActionFeedback.isBlank()) {
            g.text(font, trimText(cosmeticActionFeedback, boxW), boxX, visY - 11, 0xFFFDE68A);
        }

        int btnY = bodyY + bodyH - 28;
        int btnH = 20;
        boolean canToggleEquip = selected.isOwnedOrEquipped() && !selected.devPreviewOnly() && !cosmeticBusy;
        boolean isEquipped = selected.status() == CosmeticOwnershipStatus.EQUIPPED;
        String btnLabel = cosmeticBusy ? "Updating..."
                : selected.devPreviewOnly() ? "Dev Preview (Connect Backend)"
                : isEquipped ? "Unequip"
                : selected.status() == CosmeticOwnershipStatus.OWNED ? "Equip Cosmetic"
                : "Acquire in Launcher Store";

        boolean btnHov = canToggleEquip && isInside(mouseX, mouseY, boxX, btnY, boxW, btnH);
        int btnBg = !canToggleEquip ? 0xAA1C181C
                : (isEquipped ? (btnHov ? COL_CRIMSON : COL_CRIMSON_SOFT) : (btnHov ? COL_GREEN : COL_GREEN_SOFT));
        int btnBorder = !canToggleEquip ? COL_BORDER_SUBTLE : (isEquipped ? COL_CRIMSON : COL_GREEN);

        g.fill(boxX, btnY, boxX + boxW, btnY + btnH, btnBg);
        g.outline(boxX, btnY, boxW, btnH, btnBorder);
        g.centeredText(font, trimText(btnLabel, boxW - 10), boxX + boxW / 2, btnY + 6,
                canToggleEquip ? COL_TEXT_PRIMARY : COL_TEXT_MUTED);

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

    private void renderSettingsTab(GuiGraphicsExtractor g, int mouseX, int mouseY) {
        ConfigManager cfg = EmberClientMod.getConfigManager();
        int curY = contentY;

        int c1H = 74;
        g.fill(contentX, curY, contentX + contentW, curY + c1H, COL_BG_CARD);
        g.outline(contentX, curY, contentW, c1H, COL_BORDER_SUBTLE);
        g.text(font, "MENU & CONTROLS", contentX + 10, curY + 8, COL_TEXT_MUTED);

        String bindName = EmberClientMod.getOpenMenuKey().getTranslatedKeyMessage().getString();
        g.text(font, "Open Menu Keybind: " + bindName + "  (change in Options -> Controls -> Ember Client)",
                contentX + 10, curY + 22, COL_TEXT_PRIMARY);

        g.text(font, "Lightweight Menu Transitions", contentX + 10, curY + 40, COL_TEXT_SECONDARY);
        int tX = contentX + contentW - 44;
        int tY = curY + 37;
        drawTogglePill(g, tX, tY, 32, 14, cfg.isMenuTransitionsEnabled());
        addHit(contentX + 8, curY + 35, contentW - 16, 18, () -> {
            cfg.setMenuTransitionsEnabled(!cfg.isMenuTransitionsEnabled());
            cfg.save();
        });

        g.text(font, "Backdrop Darkness", contentX + 10, curY + 57, COL_TEXT_SECONDARY);
        int sX = contentX + 130;
        int sW = Math.max(80, contentW - 184);
        drawSliderTrack(g, sX, curY + 58, sW, 6, (cfg.getMenuBackdropOpacity() - 0.35f) / 0.60f);
        String opPct = Math.round(cfg.getMenuBackdropOpacity() * 100f) + "%";
        g.text(font, opPct, contentX + contentW - font.width(opPct) - 10, curY + 57, COL_TEXT_PRIMARY);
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

        int c2H = 74;
        g.fill(contentX, curY, contentX + contentW, curY + c2H, COL_BG_CARD);
        g.outline(contentX, curY, contentW, c2H, COL_BORDER_SUBTLE);
        g.text(font, "PROFILE CONFIGURATION", contentX + 10, curY + 8, COL_TEXT_MUTED);
        g.text(font, trimText("Config file: " + cfg.getConfigPath().toString(), contentW - 20),
                contentX + 10, curY + 22, COL_TEXT_SECONDARY);

        int btnY = curY + 40;
        int reloadW = 92;
        boolean relHov = isInside(mouseX, mouseY, contentX + 10, btnY, reloadW, 20);
        g.fill(contentX + 10, btnY, contentX + 10 + reloadW, btnY + 20, relHov ? COL_BG_CARD_ACTIVE : COL_BG_HEADER);
        g.outline(contentX + 10, btnY, reloadW, 20, relHov ? COL_CRIMSON : COL_BORDER);
        g.centeredText(font, "Reload Config", contentX + 10 + reloadW / 2, btnY + 6, COL_TEXT_PRIMARY);
        addHit(contentX + 10, btnY, reloadW, 20, () -> {
            cfg.load();
            confirmResetAll = false;
            settingsFeedback = "Reloaded config from profile directory.";
        });

        String resetText = confirmResetAll ? "Click Again to Reset All" : "Reset All Defaults";
        int resetW = Math.max(110, font.width(resetText) + 18);
        int resetX = contentX + 10 + reloadW + 8;
        boolean resHov = isInside(mouseX, mouseY, resetX, btnY, resetW, 20);
        g.fill(resetX, btnY, resetX + resetW, btnY + 20,
                confirmResetAll ? COL_CRIMSON : (resHov ? COL_CRIMSON_SOFT : COL_BG_HEADER));
        g.outline(resetX, btnY, resetW, 20, COL_CRIMSON);
        g.centeredText(font, resetText, resetX + resetW / 2, btnY + 6, COL_TEXT_PRIMARY);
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
            g.text(font, trimText(settingsFeedback, contentW - 20), contentX + 10, curY + 63, COL_GREEN);
        }

        curY += c2H + 10;
        int remainH = Math.max(46, (contentY + contentH) - curY);
        g.fill(contentX, curY, contentX + contentW, curY + remainH, COL_BG_CARD);
        g.outline(contentX, curY, contentW, remainH, COL_BORDER_SUBTLE);
        g.text(font, "ABOUT EMBER CLIENT MOD", contentX + 10, curY + 8, COL_TEXT_MUTED);
        g.text(font, "Ember Client v" + EmberClientMod.MOD_VERSION + " • Minecraft 26.3 (Fabric) • Java 25+ • Config v" + ConfigManager.SCHEMA_VERSION,
                contentX + 10, curY + 22, COL_TEXT_PRIMARY);
        if (remainH >= 48) {
            g.text(font, "Keyboard shortcuts: [1] Modules  [2] Cosmetics  [3] Settings  [Tab] Next Tab  [Esc] Close",
                    contentX + 10, curY + 35, COL_TEXT_SECONDARY);
        }
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == 0) {
            for (int i = hitRects.size() - 1; i >= 0; i--) {
                HitRect rect = hitRects.get(i);
                if (isInside(event.x(), event.y(), rect.x, rect.y, rect.w, rect.h)) {
                    if (minecraft != null) {
                        minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    }
                    rect.onClick.accept(event.x(), event.y());
                    return true;
                }
            }
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (event.button() == 0 && activeSliderDrag != null) {
            double norm = Math.max(0.0, Math.min(1.0, (event.x() - activeSliderDrag.trackX) / (double) Math.max(1, activeSliderDrag.trackW)));
            activeSliderDrag.onChange.accept(norm);
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() == 0) {
            activeSliderDrag = null;
        }
        return super.mouseReleased(event);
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
    public boolean keyPressed(KeyEvent event) {
        int keyCode = event.key();
        if (capturingKeybind != null) {
            capturingKeybind.setValue(keyCode == InputConstants.KEY_ESCAPE ? KeybindSetting.KEY_UNBOUND : keyCode);
            EmberClientMod.getConfigManager().save();
            capturingKeybind = null;
            return true;
        }
        if (keyCode == InputConstants.KEY_ESCAPE) {
            onClose();
            return true;
        }
        if (keyCode == InputConstants.KEY_1) {
            activeTab = Tab.MODULES;
            return true;
        }
        if (keyCode == InputConstants.KEY_2) {
            activeTab = Tab.COSMETICS;
            return true;
        }
        if (keyCode == InputConstants.KEY_3) {
            activeTab = Tab.SETTINGS;
            return true;
        }
        if (keyCode == InputConstants.KEY_TAB) {
            Tab[] tabs = Tab.values();
            activeTab = tabs[(activeTab.ordinal() + 1) % tabs.length];
            return true;
        }
        return super.keyPressed(event);
    }

    private void drawTogglePill(GuiGraphicsExtractor g, int x, int y, int w, int h, boolean on) {
        g.fill(x, y, x + w, y + h, on ? COL_GREEN_SOFT : 0xFF1F1B20);
        g.outline(x, y, w, h, on ? COL_GREEN : COL_BORDER_SUBTLE);
        int knobSize = h - 4;
        int knobX = on ? (x + w - knobSize - 2) : (x + 2);
        g.fill(knobX, y + 2, knobX + knobSize, y + 2 + knobSize, on ? COL_GREEN : COL_TEXT_SECONDARY);
    }

    private void drawSliderTrack(GuiGraphicsExtractor g, int x, int y, int w, int h, float norm) {
        float clamped = Math.max(0f, Math.min(1f, norm));
        g.fill(x, y, x + w, y + h, 0xFF221D22);
        int fillW = Math.round(w * clamped);
        if (fillW > 0) g.fill(x, y, x + fillW, y + h, COL_CRIMSON);
        g.outline(x, y, w, h, COL_BORDER_SUBTLE);
        int thumbX = x + Math.max(0, Math.min(w - 4, fillW - 2));
        g.fill(thumbX, y - 2, thumbX + 4, y + h + 2, COL_TEXT_PRIMARY);
    }

    private String trimText(String text, int maxWidth) {
        if (text == null) return "";
        if (maxWidth <= 8 || font.width(text) <= maxWidth) return text;
        return font.plainSubstrByWidth(text, Math.max(4, maxWidth - 8)) + "...";
    }

    private List<String> wrapText(String text, int maxWidth, int maxLines) {
        List<String> lines = new ArrayList<>();
        if (text == null || text.isBlank() || maxWidth <= 20) return lines;
        String[] words = text.split("\\s+");
        StringBuilder cur = new StringBuilder();
        for (String word : words) {
            String candidate = cur.isEmpty() ? word : cur + " " + word;
            if (font.width(candidate) <= maxWidth) {
                cur = new StringBuilder(candidate);
            } else {
                if (!cur.isEmpty()) {
                    lines.add(cur.toString());
                    if (lines.size() >= maxLines) return lines;
                }
                cur = new StringBuilder(word);
            }
        }
        if (!cur.isEmpty() && lines.size() < maxLines) lines.add(cur.toString());
        return lines;
    }

    private void drawScrollbar(GuiGraphicsExtractor g, int x, int y, int w, int h, int scroll, int maxScroll) {
        if (h <= 8 || maxScroll <= 0) return;
        g.fill(x, y, x + w, y + h, 0x661C181C);
        int thumbH = Math.max(18, Math.round(h * (h / (float) (h + maxScroll))));
        int thumbY = y + Math.round((h - thumbH) * (scroll / (float) maxScroll));
        g.fill(x, thumbY, x + w, thumbY + thumbH, COL_CRIMSON);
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
