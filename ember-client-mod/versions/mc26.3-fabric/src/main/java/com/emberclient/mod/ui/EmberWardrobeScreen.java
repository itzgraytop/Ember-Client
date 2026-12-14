package com.emberclient.mod.ui;

import com.emberclient.mod.EmberClientMod;
import com.emberclient.mod.cosmetics.CosmeticCategory;
import com.emberclient.mod.cosmetics.CosmeticItem;
import com.emberclient.mod.cosmetics.CosmeticOwnershipStatus;
import com.emberclient.mod.cosmetics.CosmeticsRepository;
import com.emberclient.mod.cosmetics.EmberCapeTextureCache;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.client.renderer.entity.state.LivingEntityRenderState;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.world.entity.LivingEntity;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.List;

/**
 * Ember Client Wardrobe (Minecraft 26.3): equip owned cosmetics from the launcher Locker,
 * browse Owner Studio categories (synced live from the backend), and buy/claim items in-game.
 */
public final class EmberWardrobeScreen extends Screen {
    private static final Identifier LOGO_TEX = Identifier.fromNamespaceAndPath("emberclient", "icon.png");

    private static final String TAB_WARDROBE = "__wardrobe";
    private static final String TAB_STORE = "__store";

    // Ember palette
    private static final int COL_PANEL_BG = 0xF0120A0C;
    private static final int COL_PANEL_BORDER = 0xFFE0522A;
    private static final int COL_PANEL_GLOW = 0x44E0522A;
    private static final int COL_DIVIDER = 0x55E0522A;
    private static final int COL_CARD_BG = 0xE61A1214;
    private static final int COL_CARD_BG_HOVER = 0xE6231619;
    private static final int COL_CARD_BORDER = 0xFF2E2124;
    private static final int COL_CARD_SELECTED = 0xFFF0642D;
    private static final int COL_TAB_ACTIVE_BG = 0xFF5A1414;
    private static final int COL_BTN_BG = 0xFF2A2326;
    private static final int COL_BTN_BORDER = 0xFF453A3E;
    private static final int COL_BTN_EQUIPPED_BG = 0xFF8E1B1B;
    private static final int COL_BTN_EQUIPPED_BORDER = 0xFFEF4444;
    private static final int COL_BTN_BUY_BG = 0xFF9A3412;
    private static final int COL_BTN_BUY_BORDER = 0xFFFB923C;
    private static final int COL_OWNED_BG = 0xCC0F2A16;
    private static final int COL_OWNED_BORDER = 0xFF22C55E;
    private static final int COL_OWNED_TEXT = 0xFF4ADE80;
    private static final int COL_PRICE_TEXT = 0xFFFBBF24;
    private static final int COL_WHITE = 0xFFFFFFFF;
    private static final int COL_TEXT = 0xFFF5F0F1;
    private static final int COL_TEXT_DIM = 0xFFB8A9AC;
    private static final int COL_TEXT_MUTED = 0xFF837377;
    private static final int COL_ACCENT = 0xFFF97316;

    private final long openedAtMs = System.currentTimeMillis();
    private final List<HitRect> hitRects = new ArrayList<>();

    private String activeTab = TAB_WARDROBE;
    private String selectedItemId = null;
    private int gridScroll = 0;
    private int sidebarScroll = 0;
    private float previewYaw = 0f;
    private boolean draggingPreview = false;

    private volatile boolean busy = false;
    private volatile String feedback = "";
    private volatile long pendingCheckoutSince = 0L;
    private long lastAutoRefreshMs = 0L;

    // Layout regions (recomputed every frame)
    private int px, py, pw, ph;
    private int sideX, sideY, sideW, sideH;
    private int gridX, gridY, gridW, gridH;
    private int prevX, prevY, prevW, prevH;
    private int previewAreaX, previewAreaY, previewAreaW, previewAreaH;

    public EmberWardrobeScreen() {
        super(Component.literal("Ember Wardrobe"));
    }

    @Override
    protected void init() {
        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        if (repo != null) repo.refreshAsync();
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void tick() {
        // While a browser checkout is pending, poll the backend so newly bought items appear automatically
        long now = System.currentTimeMillis();
        if (pendingCheckoutSince > 0L) {
            if (now - pendingCheckoutSince > 10 * 60_000L) {
                pendingCheckoutSince = 0L;
            } else if (now - lastAutoRefreshMs > 8_000L) {
                lastAutoRefreshMs = now;
                CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
                if (repo != null) repo.refreshAsync();
            }
        }
    }

    // ============================== LAYOUT ==============================

    private void computeLayout() {
        pw = Math.min(width - 16, 470);
        ph = Math.min(height - 16, 270);
        px = (width - pw) / 2;
        py = (height - ph) / 2;

        int headerH = 26;
        int pad = 8;
        int bodyY = py + headerH + 4;
        int bodyH = ph - headerH - 4 - pad;

        sideW = Math.max(78, Math.min(100, pw / 5));
        sideX = px + pad;
        sideY = bodyY;
        sideH = bodyH;

        prevW = Math.max(110, Math.min(150, pw / 3 - 10));
        prevX = px + pw - pad - prevW;
        prevY = bodyY;
        prevH = bodyH;

        gridX = sideX + sideW + 6;
        gridY = bodyY;
        gridW = prevX - 8 - gridX;
        gridH = bodyH;
    }

    // ============================== RENDER ==============================

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        computeLayout();
        hitRects.clear();

        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        List<CosmeticItem> catalog = repo != null ? repo.getCatalog() : List.of();
        List<CosmeticCategory> categories = repo != null ? repo.getCategories() : List.of();

        // Dim world backdrop for readability while keeping the world visible
        g.fill(0, 0, width, height, 0x66050304);

        drawChamferPanel(g, px - 1, py - 1, pw + 2, ph + 2, 9, 0x00000000, COL_PANEL_GLOW);
        drawChamferPanel(g, px, py, pw, ph, 8, COL_PANEL_BG, COL_PANEL_BORDER);
        drawEmbers(g);

        renderHeader(g, mouseX, mouseY, repo);
        renderSidebar(g, mouseX, mouseY, categories);

        List<CosmeticItem> visible = filterItems(catalog);
        CosmeticItem selected = resolveSelected(visible, catalog);
        renderGrid(g, mouseX, mouseY, visible, selected, repo);

        // Vertical divider before preview panel
        g.fill(prevX - 4, prevY + 4, prevX - 3, prevY + prevH - 4, COL_DIVIDER);
        renderPreview(g, mouseX, mouseY, selected);

        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        // Keep the live world visible (no blur) behind the wardrobe
    }

    private void renderHeader(GuiGraphicsExtractor g, int mouseX, int mouseY, CosmeticsRepository repo) {
        int hx = px + 10;
        int hy = py + 6;
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO_TEX, hx, hy - 1, 0f, 0f, 16, 16, 16, 16);

        int textX = hx + 22;
        g.fill(textX - 3, hy + 1, textX - 2, hy + 13, COL_DIVIDER);

        g.pose().pushMatrix();
        g.pose().translate(textX + 2, hy + 3);
        g.pose().scale(1.25f, 1.25f);
        g.text(font, "EMBER CLIENT", 0, 0, COL_WHITE);
        int titleW = font.width("EMBER CLIENT");
        String section = TAB_STORE.equals(activeTab) ? "STORE" : "WARDROBE";
        g.text(font, "|", titleW + 6, 0, COL_DIVIDER | 0xFF000000);
        g.text(font, section, titleW + 14, 0, COL_ACCENT);
        g.pose().popMatrix();

        // Close (X)
        int closeSize = 16;
        int closeX = px + pw - closeSize - 9;
        int closeY = py + 5;
        boolean closeHov = isInside(mouseX, mouseY, closeX, closeY, closeSize, closeSize);
        drawButton(g, closeX, closeY, closeSize, closeSize, closeHov ? 0xFF7F1D1D : 0xFF1F1416, closeHov ? COL_BTN_EQUIPPED_BORDER : COL_PANEL_BORDER);
        g.centeredText(font, "\u2715", closeX + closeSize / 2, closeY + 4, COL_WHITE);
        addHit(closeX, closeY, closeSize, closeSize, this::onClose);

        // Refresh
        int refX = closeX - closeSize - 5;
        boolean refHov = isInside(mouseX, mouseY, refX, closeY, closeSize, closeSize);
        drawButton(g, refX, closeY, closeSize, closeSize, refHov ? 0xFF3A2226 : 0xFF1F1416, refHov ? COL_CARD_SELECTED : COL_BTN_BORDER);
        g.centeredText(font, "\u21BB", refX + closeSize / 2, closeY + 4, COL_TEXT);
        addHit(refX, closeY, closeSize, closeSize, () -> {
            if (repo != null) {
                feedback = "Refreshing...";
                repo.refreshAsync().thenRun(() -> feedback = "");
            }
        });

        // Status line (owned count / connection)
        if (repo != null) {
            String status = trim(repo.getStatusMessage(), Math.max(40, refX - (px + pw / 2) - 6));
            int sw = font.width(status);
            g.text(font, status, refX - 8 - sw, closeY + 4, COL_TEXT_MUTED);
        }

        g.fill(px + 8, py + 25, px + pw - 8, py + 26, COL_DIVIDER);
    }

    private void renderSidebar(GuiGraphicsExtractor g, int mouseX, int mouseY, List<CosmeticCategory> categories) {
        List<String[]> tabs = new ArrayList<>();
        tabs.add(new String[]{TAB_WARDROBE, "Wardrobe"});
        for (CosmeticCategory c : categories) {
            tabs.add(new String[]{c.id(), c.label()});
        }

        int tabH = 20;
        int gap = 4;
        int storeH = 22;
        int listBottom = sideY + sideH - storeH - 6;
        int totalH = tabs.size() * (tabH + gap);
        int maxScroll = Math.max(0, totalH - (listBottom - sideY));
        sidebarScroll = Math.max(0, Math.min(sidebarScroll, maxScroll));

        g.enableScissor(sideX, sideY, sideX + sideW, listBottom);
        int ty = sideY - sidebarScroll;
        for (String[] tab : tabs) {
            String id = tab[0];
            String label = tab[1];
            boolean active = id.equals(activeTab);
            boolean hov = isInside(mouseX, mouseY, sideX, ty, sideW, tabH) && mouseY < listBottom && mouseY >= sideY;
            int bg = active ? COL_TAB_ACTIVE_BG : (hov ? COL_CARD_BG_HOVER : COL_CARD_BG);
            int border = active ? COL_CARD_SELECTED : COL_CARD_BORDER;
            drawButton(g, sideX, ty, sideW, tabH, bg, border);
            drawCategoryIcon(g, id, sideX + 11, ty + tabH / 2, active ? COL_WHITE : COL_TEXT_DIM);
            g.text(font, trim(label, sideW - 26), sideX + 22, ty + 6, active ? COL_WHITE : COL_TEXT_DIM);
            final String target = id;
            addClippedHit(sideX, ty, sideW, tabH, sideY, listBottom, () -> selectTab(target));
            ty += tabH + gap;
        }
        g.disableScissor();
        if (maxScroll > 0) {
            drawScrollbar(g, sideX + sideW - 2, sideY, 2, listBottom - sideY, sidebarScroll, maxScroll);
        }

        // Store tab pinned to the bottom of the sidebar
        int storeY = sideY + sideH - storeH;
        g.fill(sideX + 4, storeY - 4, sideX + sideW - 4, storeY - 3, COL_DIVIDER);
        boolean storeActive = TAB_STORE.equals(activeTab);
        boolean storeHov = isInside(mouseX, mouseY, sideX, storeY, sideW, storeH);
        drawButton(g, sideX, storeY, sideW, storeH,
                storeActive ? COL_BTN_BUY_BG : (storeHov ? 0xFF3A1E12 : 0xFF24160F),
                storeActive ? COL_BTN_BUY_BORDER : 0xFF7C2D12);
        drawCategoryIcon(g, TAB_STORE, sideX + 11, storeY + storeH / 2, COL_PRICE_TEXT);
        g.text(font, "Store", sideX + 22, storeY + 7, COL_WHITE);
        addHit(sideX, storeY, sideW, storeH, () -> selectTab(TAB_STORE));
    }

    private void renderGrid(
            GuiGraphicsExtractor g,
            int mouseX,
            int mouseY,
            List<CosmeticItem> visible,
            CosmeticItem selected,
            CosmeticsRepository repo
    ) {
        if (visible.isEmpty()) {
            String msg;
            if (repo == null) {
                msg = "Cosmetics service unavailable.";
            } else if (repo.getServiceState() == CosmeticsRepository.ServiceState.LOADING) {
                msg = "Loading cosmetics...";
            } else if (repo.getServiceState() != CosmeticsRepository.ServiceState.CONNECTED) {
                msg = repo.getStatusMessage();
            } else if (TAB_STORE.equals(activeTab)) {
                msg = "You own everything in the store!";
            } else if (TAB_WARDROBE.equals(activeTab)) {
                msg = "No cosmetics owned yet. Check the Store tab!";
            } else {
                msg = "No " + labelFor(activeTab) + " owned yet. Check the Store tab!";
            }
            List<String> lines = wrap(msg, gridW - 16, 3);
            int ly = gridY + gridH / 2 - lines.size() * 5;
            for (String line : lines) {
                g.centeredText(font, line, gridX + gridW / 2, ly, COL_TEXT_MUTED);
                ly += 10;
            }
            return;
        }

        int cols = Math.max(1, Math.min(4, (gridW + 6) / 92));
        int gap = 6;
        int cardW = (gridW - (cols - 1) * gap - 4) / cols;
        int cardH = 84;
        int rows = (visible.size() + cols - 1) / cols;
        int totalH = rows * (cardH + gap) - gap;
        int maxScroll = Math.max(0, totalH - gridH);
        gridScroll = Math.max(0, Math.min(gridScroll, maxScroll));

        g.enableScissor(gridX, gridY, gridX + gridW, gridY + gridH);
        for (int i = 0; i < visible.size(); i++) {
            CosmeticItem item = visible.get(i);
            int col = i % cols;
            int row = i / cols;
            int cx = gridX + col * (cardW + gap);
            int cy = gridY + row * (cardH + gap) - gridScroll;
            if (cy + cardH < gridY || cy > gridY + gridH) continue;
            renderCard(g, mouseX, mouseY, item, cx, cy, cardW, cardH, selected != null && selected.id().equals(item.id()));
        }
        g.disableScissor();

        if (maxScroll > 0) {
            drawScrollbar(g, gridX + gridW - 2, gridY, 2, gridH, gridScroll, maxScroll);
        }
    }

    private void renderCard(
            GuiGraphicsExtractor g,
            int mouseX,
            int mouseY,
            CosmeticItem item,
            int x,
            int y,
            int w,
            int h,
            boolean isSelected
    ) {
        boolean inGrid = mouseY >= gridY && mouseY <= gridY + gridH;
        boolean hov = inGrid && isInside(mouseX, mouseY, x, y, w, h);
        drawButton(g, x, y, w, h, hov ? COL_CARD_BG_HOVER : COL_CARD_BG, isSelected ? COL_CARD_SELECTED : COL_CARD_BORDER);
        if (isSelected) {
            g.fill(x + 1, y + 1, x + w - 1, y + 2, 0x66F0642D);
        }

        // Top-left badge
        boolean owned = item.isOwnedOrEquipped();
        boolean equipped = item.status() == CosmeticOwnershipStatus.EQUIPPED;
        if (equipped) {
            String badge = "\u2714 EQUIPPED";
            int bw = font.width(badge) + 6;
            g.fill(x + 4, y + 4, x + 4 + bw, y + 14, 0xCC3B0D0D);
            g.outline(x + 4, y + 4, bw, 10, COL_BTN_EQUIPPED_BORDER);
            g.text(font, badge, x + 7, y + 5, 0xFFFCA5A5);
        } else if (owned) {
            String badge = "\u2714 OWNED";
            int bw = font.width(badge) + 6;
            g.fill(x + 4, y + 4, x + 4 + bw, y + 14, COL_OWNED_BG);
            g.outline(x + 4, y + 4, bw, 10, COL_OWNED_BORDER);
            g.text(font, badge, x + 7, y + 5, COL_OWNED_TEXT);
        } else {
            String price = item.formattedPrice();
            int bw = font.width(price) + 6;
            g.fill(x + 4, y + 4, x + 4 + bw, y + 14, 0xCC2A1A06);
            g.outline(x + 4, y + 4, bw, 10, 0xFFB45309);
            g.text(font, price, x + 7, y + 5, COL_PRICE_TEXT);
        }

        // Rarity dot top-right
        g.fill(x + w - 9, y + 6, x + w - 5, y + 10, 0xFF000000 | item.rarityColor());

        // Thumbnail
        int thumb = 32;
        int tx = x + (w - thumb) / 2;
        int ty = y + 17;
        drawThumbnail(g, item, tx, ty, thumb);

        // Name
        g.centeredText(font, trim(item.name(), w - 8), x + w / 2, y + 53, COL_WHITE);

        // Action button
        int bx = x + 6;
        int by = y + h - 18;
        int bw = w - 12;
        int bh = 13;
        boolean btnHov = inGrid && isInside(mouseX, mouseY, bx, by, bw, bh);
        String label;
        int bg;
        int border;
        if (equipped) {
            label = "UNEQUIP";
            bg = btnHov ? 0xFFA82222 : COL_BTN_EQUIPPED_BG;
            border = COL_BTN_EQUIPPED_BORDER;
        } else if (owned) {
            label = "EQUIP";
            bg = btnHov ? 0xFF3A3135 : COL_BTN_BG;
            border = btnHov ? COL_CARD_SELECTED : COL_BTN_BORDER;
        } else {
            label = item.priceCents() <= 0 ? "CLAIM" : "BUY";
            bg = btnHov ? 0xFFB6461A : COL_BTN_BUY_BG;
            border = COL_BTN_BUY_BORDER;
        }
        if (busy) label = "...";
        drawButton(g, bx, by, bw, bh, bg, border);
        g.centeredText(font, label, bx + bw / 2, by + 3, COL_WHITE);

        final String id = item.id();
        // Register button first in list order; card body afterwards so button wins (reverse iteration)
        addClippedHit(x, y, w, h, gridY, gridY + gridH, () -> selectedItemId = id);
        addClippedHit(bx, by, bw, bh, gridY, gridY + gridH, () -> {
            selectedItemId = id;
            performPrimaryAction(item);
        });
    }

    private void renderPreview(GuiGraphicsExtractor g, int mouseX, int mouseY, CosmeticItem selected) {
        int actionH = 18;
        int nameBlockH = 24;
        int rotateH = 14;

        previewAreaX = prevX;
        previewAreaY = prevY;
        previewAreaW = prevW;
        previewAreaH = Math.max(50, prevH - actionH - nameBlockH - rotateH - 14);

        // Floor glow rings
        int ringY = previewAreaY + previewAreaH - 6;
        LivingEntity player = minecraft != null ? minecraft.player : null;
        if (player != null) {
            boolean twoViews = prevW >= 120;
            int scale = Math.max(18, Math.min(44, (int) (previewAreaH / 2.35f)));
            if (twoViews) {
                int halfW = prevW / 2;
                drawFloorRing(g, previewAreaX + halfW / 2, ringY, Math.min(26, halfW / 2 - 4));
                drawFloorRing(g, previewAreaX + halfW + halfW / 2, ringY, Math.min(26, halfW / 2 - 4));
                drawPlayer(g, player, previewAreaX, previewAreaY, previewAreaX + halfW, previewAreaY + previewAreaH, scale, previewYaw);
                drawPlayer(g, player, previewAreaX + halfW, previewAreaY, previewAreaX + prevW, previewAreaY + previewAreaH, scale, previewYaw + 180f);
            } else {
                drawFloorRing(g, previewAreaX + prevW / 2, ringY, 28);
                drawPlayer(g, player, previewAreaX, previewAreaY, previewAreaX + prevW, previewAreaY + previewAreaH, scale, previewYaw);
            }
        } else {
            g.centeredText(font, "Join a world to preview", prevX + prevW / 2, previewAreaY + previewAreaH / 2, COL_TEXT_MUTED);
        }

        // Rotate controls
        int ry = previewAreaY + previewAreaH + 4;
        int rbW = 18;
        int cx = prevX + prevW / 2;
        boolean lHov = isInside(mouseX, mouseY, cx - rbW - 6, ry, rbW, rotateH);
        boolean rHov = isInside(mouseX, mouseY, cx + 6, ry, rbW, rotateH);
        g.centeredText(font, "\u21BB", cx - rbW / 2 - 6, ry + 3, lHov ? COL_ACCENT : COL_TEXT_DIM);
        g.fill(cx, ry + 2, cx + 1, ry + rotateH - 2, COL_DIVIDER);
        g.centeredText(font, "\u21BA", cx + rbW / 2 + 6, ry + 3, rHov ? COL_ACCENT : COL_TEXT_DIM);
        addHit(cx - rbW - 6, ry, rbW, rotateH, () -> previewYaw -= 45f);
        addHit(cx + 6, ry, rbW, rotateH, () -> previewYaw += 45f);

        // Name + rarity
        int ny = ry + rotateH + 4;
        if (selected != null) {
            g.pose().pushMatrix();
            String name = trim(selected.name(), (int) ((prevW - 4) / 1.2f));
            float nameW = font.width(name) * 1.2f;
            g.pose().translate(prevX + (prevW - nameW) / 2f, ny);
            g.pose().scale(1.2f, 1.2f);
            g.text(font, name, 0, 0, COL_WHITE);
            g.pose().popMatrix();
            String meta = selected.rarityLabel() + " \u2022 " + labelFor(selected.category());
            g.centeredText(font, trim(meta, prevW - 4), prevX + prevW / 2, ny + 12, 0xFF000000 | selected.rarityColor());
        } else {
            g.centeredText(font, "Select a cosmetic", prevX + prevW / 2, ny + 4, COL_TEXT_MUTED);
        }

        // Big action button
        int by = prevY + prevH - actionH;
        int bx = prevX + 4;
        int bw = prevW - 8;
        if (selected != null) {
            boolean owned = selected.isOwnedOrEquipped();
            boolean hov = isInside(mouseX, mouseY, bx, by, bw, actionH);
            String label;
            int bg;
            int border;
            if (busy) {
                label = "UPDATING...";
                bg = COL_BTN_BG;
                border = COL_BTN_BORDER;
            } else if (selected.status() == CosmeticOwnershipStatus.EQUIPPED) {
                label = "UNEQUIP";
                bg = hov ? 0xFFA82222 : COL_BTN_EQUIPPED_BG;
                border = COL_BTN_EQUIPPED_BORDER;
            } else if (owned) {
                label = "EQUIP";
                bg = hov ? 0xFFA82222 : 0xFF7A1A1A;
                border = COL_BTN_EQUIPPED_BORDER;
            } else {
                label = selected.priceCents() <= 0 ? "CLAIM FREE" : "BUY " + selected.formattedPrice();
                bg = hov ? 0xFFB6461A : COL_BTN_BUY_BG;
                border = COL_BTN_BUY_BORDER;
            }
            drawButton(g, bx, by, bw, actionH, bg, border);
            g.pose().pushMatrix();
            float lw = font.width(label) * 1.15f;
            g.pose().translate(bx + (bw - lw) / 2f, by + 5);
            g.pose().scale(1.15f, 1.15f);
            g.text(font, label, 0, 0, COL_WHITE);
            g.pose().popMatrix();
            final CosmeticItem target = selected;
            addHit(bx, by, bw, actionH, () -> performPrimaryAction(target));
        }

        // Feedback line just above action button
        String fb = feedback;
        if (fb != null && !fb.isBlank()) {
            List<String> lines = wrap(fb, prevW - 4, 2);
            int fy = by - 3 - lines.size() * 9;
            for (String line : lines) {
                g.centeredText(font, line, prevX + prevW / 2, fy, 0xFFFDE68A);
                fy += 9;
            }
        }
    }

    // ============================== ACTIONS ==============================

    private void selectTab(String tabId) {
        if (!tabId.equals(activeTab)) {
            activeTab = tabId;
            gridScroll = 0;
            selectedItemId = null;
        }
    }

    private void performPrimaryAction(CosmeticItem item) {
        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        if (repo == null || item == null || busy) return;
        busy = true;
        if (item.isOwnedOrEquipped()) {
            boolean equip = item.status() != CosmeticOwnershipStatus.EQUIPPED;
            feedback = equip ? "Equipping " + item.name() + "..." : "Unequipping...";
            repo.setEquippedAsync(item, equip).whenComplete((msg, err) -> {
                busy = false;
                feedback = err != null ? "Error: " + err.getMessage() : msg;
            });
        } else {
            feedback = item.priceCents() <= 0 ? "Claiming " + item.name() + "..." : "Opening checkout...";
            repo.purchaseOrClaimAsync(item).whenComplete((res, err) -> {
                busy = false;
                if (err != null || res == null) {
                    feedback = "Error: " + (err != null ? err.getMessage() : "no response");
                    return;
                }
                if (res.unlocked()) {
                    feedback = res.message();
                    activeTab = item.category();
                    selectedItemId = item.id();
                    gridScroll = 0;
                } else if (res.checkoutRequired() && res.checkoutUrl() != null && !res.checkoutUrl().isBlank()) {
                    if (BrowserOpener.open(res.checkoutUrl())) {
                        pendingCheckoutSince = System.currentTimeMillis();
                        feedback = "Checkout opened in your browser. It'll appear here once paid!";
                    } else {
                        feedback = "Could not open browser. Buy it in the Ember launcher Store.";
                    }
                } else {
                    feedback = res.message();
                }
            });
        }
    }

    // ============================== DATA ==============================

    private List<CosmeticItem> filterItems(List<CosmeticItem> catalog) {
        List<CosmeticItem> out = new ArrayList<>();
        for (CosmeticItem item : catalog) {
            if (item.devPreviewOnly()) continue;
            if (TAB_STORE.equals(activeTab)) {
                if (item.status() == CosmeticOwnershipStatus.AVAILABLE) out.add(item);
            } else if (TAB_WARDROBE.equals(activeTab)) {
                if (item.isOwnedOrEquipped()) out.add(item);
            } else if (item.isOwnedOrEquipped() && activeTab.equalsIgnoreCase(item.category())) {
                out.add(item);
            }
        }
        if (pendingCheckoutSince > 0L) {
            // Stop polling once nothing is left pending in the store
            boolean anyAvailable = false;
            for (CosmeticItem item : catalog) {
                if (item.status() == CosmeticOwnershipStatus.AVAILABLE) {
                    anyAvailable = true;
                    break;
                }
            }
            if (!anyAvailable) pendingCheckoutSince = 0L;
        }
        return out;
    }

    private CosmeticItem resolveSelected(List<CosmeticItem> visible, List<CosmeticItem> catalog) {
        if (selectedItemId != null) {
            for (CosmeticItem item : catalog) {
                if (item.id().equals(selectedItemId)) return item;
            }
        }
        if (!visible.isEmpty()) {
            CosmeticItem first = visible.get(0);
            selectedItemId = first.id();
            return first;
        }
        return null;
    }

    private String labelFor(String categoryId) {
        if (TAB_WARDROBE.equals(categoryId)) return "Wardrobe";
        if (TAB_STORE.equals(categoryId)) return "Store";
        CosmeticsRepository repo = EmberClientMod.getCosmeticsService();
        if (repo != null) {
            for (CosmeticCategory c : repo.getCategories()) {
                if (c.id().equalsIgnoreCase(categoryId)) return c.label();
            }
        }
        return categoryId == null || categoryId.isBlank() ? "Cosmetics"
                : Character.toUpperCase(categoryId.charAt(0)) + categoryId.substring(1);
    }

    // ============================== INPUT ==============================

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            for (int i = hitRects.size() - 1; i >= 0; i--) {
                HitRect r = hitRects.get(i);
                if (isInside(event.x(), event.y(), r.x, r.y, r.w, r.h)) {
                    if (minecraft != null) {
                        minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
                    }
                    r.action.run();
                    return true;
                }
            }
            if (isInside(event.x(), event.y(), previewAreaX, previewAreaY, previewAreaW, previewAreaH)) {
                draggingPreview = true;
                return true;
            }
        }
        return super.mouseClicked(event, isDoubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (draggingPreview && event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            previewYaw += (float) dx * 2.5f;
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) draggingPreview = false;
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        int step = (int) Math.round(-verticalAmount * 20.0);
        if (isInside(mouseX, mouseY, sideX, sideY, sideW, sideH)) {
            sidebarScroll = Math.max(0, sidebarScroll + step);
            return true;
        }
        if (isInside(mouseX, mouseY, gridX, gridY, gridW, gridH)) {
            gridScroll = Math.max(0, gridScroll + step);
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (event.key() == InputConstants.KEY_RSHIFT) {
            onClose();
            return true;
        }
        return super.keyPressed(event);
    }

    // ============================== DRAW HELPERS ==============================

    private void drawPlayer(GuiGraphicsExtractor g, LivingEntity entity, int x0, int y0, int x1, int y1, int scale, float yawDeg) {
        if (minecraft == null) return;
        try {
            EntityRenderState state = minecraft.getEntityRenderDispatcher().extractEntity(entity, 1.0F);
            state.shadowPieces.clear();
            state.outlineColor = 0;
            Quaternionf rotation = new Quaternionf().rotateZ((float) Math.PI);
            Quaternionf camera = new Quaternionf();
            if (state instanceof LivingEntityRenderState living) {
                living.bodyRot = 180.0F + yawDeg;
                living.yRot = 0.0F;
                living.xRot = 0.0F;
                if (living.scale != 0.0F) {
                    living.boundingBoxWidth = living.boundingBoxWidth / living.scale;
                    living.boundingBoxHeight = living.boundingBoxHeight / living.scale;
                }
                living.scale = 1.0F;
            }
            Vector3f translation = new Vector3f(0.0F, state.boundingBoxHeight / 2.0F + 0.0625F, 0.0F);
            g.entity(state, (float) scale, translation, rotation, camera, x0, y0, x1, y1);
        } catch (Exception ex) {
            // Never crash the GUI if a render state can't be built
        }
    }

    private void drawThumbnail(GuiGraphicsExtractor g, CosmeticItem item, int x, int y, int size) {
        String src = item.catalogPhotoDataUrl() != null ? item.catalogPhotoDataUrl() : item.textureDataUrl();
        Identifier tex = src != null ? EmberCapeTextureCache.getOrLoadPreviewTexture(item.id(), src) : null;
        if (tex != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 0f, 0f, size, size, size, size);
        } else {
            int color = 0xFF000000 | item.previewColor();
            g.fill(x + 2, y + 2, x + size - 2, y + size - 2, (color & 0x00FFFFFF) | 0x55000000);
            g.outline(x + 2, y + 2, size - 4, size - 4, color);
            drawCategoryIcon(g, item.category(), x + size / 2, y + size / 2, color);
        }
    }

    private static void drawFloorRing(GuiGraphicsExtractor g, int cx, int cy, int r) {
        g.fill(cx - r, cy, cx + r, cy + 1, 0xCCE0522A);
        g.fill(cx - r + 3, cy - 1, cx + r - 3, cy, 0x66E0522A);
        g.fill(cx - r + 3, cy + 1, cx + r - 3, cy + 2, 0x66E0522A);
        g.fill(cx - r + 6, cy - 2, cx + r - 6, cy + 3, 0x22F97316);
    }

    private void drawEmbers(GuiGraphicsExtractor g) {
        long t = System.currentTimeMillis() - openedAtMs;
        int[][] seeds = {
                {6, 12}, {18, 90}, {40, 4}, {72, 96}, {94, 18}, {97, 70}, {3, 60},
                {60, 99}, {85, 2}, {30, 97}, {99, 40}, {12, 2}, {50, 1}, {1, 85}
        };
        for (int i = 0; i < seeds.length; i++) {
            int ex = px + (pw * seeds[i][0]) / 100;
            int ey = py + (ph * seeds[i][1]) / 100;
            double phase = (t / 650.0) + i * 1.7;
            int alpha = (int) (110 + 110 * Math.sin(phase));
            int drift = (int) (Math.sin(phase * 0.7) * 2);
            int color = (Math.max(0, Math.min(255, alpha)) << 24) | (i % 3 == 0 ? 0xFBBF24 : 0xF97316);
            g.fill(ex, ey + drift, ex + 2, ey + drift + 2, color);
        }
    }

    private static void drawChamferPanel(GuiGraphicsExtractor g, int x, int y, int w, int h, int c, int fill, int border) {
        if ((fill >>> 24) != 0) {
            for (int i = 0; i < c; i++) {
                g.fill(x + c - i, y + i, x + w - c + i, y + i + 1, fill);
                g.fill(x + c - i, y + h - i - 1, x + w - c + i, y + h - i, fill);
            }
            g.fill(x, y + c, x + w, y + h - c, fill);
        }
        g.fill(x + c, y, x + w - c, y + 1, border);
        g.fill(x + c, y + h - 1, x + w - c, y + h, border);
        g.fill(x, y + c, x + 1, y + h - c, border);
        g.fill(x + w - 1, y + c, x + w, y + h - c, border);
        for (int i = 0; i < c; i++) {
            g.fill(x + c - i - 1, y + i, x + c - i, y + i + 1, border);
            g.fill(x + w - c + i, y + i, x + w - c + i + 1, y + i + 1, border);
            g.fill(x + c - i - 1, y + h - i - 1, x + c - i, y + h - i, border);
            g.fill(x + w - c + i, y + h - i - 1, x + w - c + i + 1, y + h - i, border);
        }
    }

    private static void drawButton(GuiGraphicsExtractor g, int x, int y, int w, int h, int fill, int border) {
        g.fill(x + 1, y + 1, x + w - 1, y + h - 1, fill);
        g.fill(x + 1, y, x + w - 1, y + 1, border);
        g.fill(x + 1, y + h - 1, x + w - 1, y + h, border);
        g.fill(x, y + 1, x + 1, y + h - 1, border);
        g.fill(x + w - 1, y + 1, x + w, y + h - 1, border);
    }

    private static void drawScrollbar(GuiGraphicsExtractor g, int x, int y, int w, int h, int scroll, int maxScroll) {
        if (h <= 8 || maxScroll <= 0) return;
        g.fill(x, y, x + w, y + h, 0x551C181C);
        int thumbH = Math.max(14, Math.round(h * (h / (float) (h + maxScroll))));
        int thumbY = y + Math.round((h - thumbH) * (scroll / (float) maxScroll));
        g.fill(x, thumbY, x + w, thumbY + thumbH, COL_PANEL_BORDER);
    }

    /** Small pixel-art glyphs for sidebar tabs and placeholders. */
    private static void drawCategoryIcon(GuiGraphicsExtractor g, String id, int cx, int cy, int color) {
        String key = id == null ? "" : id.toLowerCase();
        if (key.equals(TAB_WARDROBE) || key.contains("shirt")) {
            g.fill(cx - 4, cy - 4, cx - 1, cy - 3, color);
            g.fill(cx + 1, cy - 4, cx + 4, cy - 3, color);
            g.fill(cx - 5, cy - 3, cx + 5, cy - 1, color);
            g.fill(cx - 5, cy - 1, cx - 3, cy, color);
            g.fill(cx + 3, cy - 1, cx + 5, cy, color);
            g.fill(cx - 3, cy - 1, cx + 3, cy + 5, color);
        } else if (key.equals(TAB_STORE)) {
            g.fill(cx - 3, cy - 5, cx + 3, cy - 4, color);
            g.fill(cx - 4, cy - 4, cx + 4, cy + 4, color);
            g.fill(cx - 3, cy + 4, cx + 3, cy + 5, color);
            g.fill(cx - 1, cy - 3, cx + 1, cy + 3, 0xFF3A2206);
            g.fill(cx - 2, cy - 2, cx + 2, cy - 1, 0xFF3A2206);
            g.fill(cx - 2, cy + 1, cx + 2, cy + 2, 0xFF3A2206);
        } else if (key.contains("cape") || key.contains("cloak") || key.contains("banner")) {
            g.fill(cx - 4, cy - 5, cx + 4, cy + 3, color);
            g.fill(cx - 4, cy + 3, cx - 1, cy + 5, color);
            g.fill(cx + 1, cy + 3, cx + 4, cy + 5, color);
        } else if (key.contains("hat") || key.contains("crown") || key.contains("head")) {
            g.fill(cx - 3, cy - 4, cx + 3, cy + 1, color);
            g.fill(cx - 6, cy + 1, cx + 6, cy + 3, color);
        } else if (key.contains("wing")) {
            for (int i = 0; i < 5; i++) {
                g.fill(cx - 6 + i, cy - 4 + i, cx - 1, cy - 3 + i, color);
                g.fill(cx + 1, cy - 4 + i, cx + 6 - i, cy - 3 + i, color);
            }
            g.fill(cx - 5, cy + 1, cx - 2, cy + 3, color);
            g.fill(cx + 2, cy + 1, cx + 5, cy + 3, color);
        } else if (key.contains("aura") || key.contains("trail") || key.contains("particle") || key.contains("effect")) {
            g.fill(cx - 3, cy - 5, cx - 2, cy + 1, color);
            g.fill(cx - 5, cy - 3, cx, cy - 2, color);
            g.fill(cx + 3, cy, cx + 4, cy + 5, color);
            g.fill(cx + 1, cy + 2, cx + 6, cy + 3, color);
            g.fill(cx + 3, cy - 5, cx + 4, cy - 4, color);
        } else if (key.contains("badge") || key.contains("pin")) {
            g.fill(cx - 4, cy - 5, cx + 4, cy + 2, color);
            g.fill(cx - 3, cy + 2, cx + 3, cy + 4, color);
            g.fill(cx - 1, cy + 4, cx + 1, cy + 5, color);
        } else {
            g.fill(cx - 1, cy - 5, cx + 1, cy + 5, color);
            g.fill(cx - 3, cy - 3, cx + 3, cy + 3, color);
            g.fill(cx - 5, cy - 1, cx + 5, cy + 1, color);
        }
    }

    private String trim(String text, int maxWidth) {
        if (text == null) return "";
        if (maxWidth <= 8 || font.width(text) <= maxWidth) return text;
        return font.plainSubstrByWidth(text, Math.max(4, maxWidth - 8)) + "...";
    }

    private List<String> wrap(String text, int maxWidth, int maxLines) {
        List<String> lines = new ArrayList<>();
        if (text == null || text.isBlank() || maxWidth <= 20) return lines;
        StringBuilder cur = new StringBuilder();
        for (String word : text.split("\\s+")) {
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

    private void addHit(int x, int y, int w, int h, Runnable action) {
        hitRects.add(new HitRect(x, y, w, h, action));
    }

    private void addClippedHit(int x, int y, int w, int h, int clipTop, int clipBottom, Runnable action) {
        int top = Math.max(y, clipTop);
        int bottom = Math.min(y + h, clipBottom);
        if (bottom > top) hitRects.add(new HitRect(x, top, w, bottom - top, action));
    }

    private static boolean isInside(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }

    private record HitRect(int x, int y, int w, int h, Runnable action) {}
}
