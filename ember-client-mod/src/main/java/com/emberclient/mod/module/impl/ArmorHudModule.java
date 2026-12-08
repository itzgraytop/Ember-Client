package com.emberclient.mod.module.impl;

import com.emberclient.mod.module.EmberModule;
import com.emberclient.mod.module.ModuleCategory;
import com.emberclient.mod.module.setting.ChoiceSetting;
import com.emberclient.mod.module.setting.ColorSetting;
import com.emberclient.mod.module.setting.HudPositionSetting;
import com.emberclient.mod.module.setting.ScaleSetting;
import com.emberclient.mod.module.setting.ToggleSetting;
import com.emberclient.mod.ui.EmberMenuScreen;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.entity.EquipmentSlot;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;

import java.util.ArrayList;
import java.util.List;

/**
 * Informational Armor HUD module showing equipped armor icons and live durability.
 * Strictly client-side and read-only; never modifies armor stats or gameplay behavior.
 */
public final class ArmorHudModule extends EmberModule {
    public static final String LAYOUT_VERTICAL = "Vertical";
    public static final String LAYOUT_HORIZONTAL = "Horizontal";

    public static final String FORMAT_PERCENT = "Percentage";
    public static final String FORMAT_REMAINING = "Remaining";
    public static final String FORMAT_FRACTION = "Remaining / Max";

    private static final EquipmentSlot[] ARMOR_SLOTS = {
            EquipmentSlot.HEAD,
            EquipmentSlot.CHEST,
            EquipmentSlot.LEGS,
            EquipmentSlot.FEET
    };

    private final ToggleSetting showIcons;
    private final ToggleSetting showDurability;
    private final ChoiceSetting durabilityFormat;
    private final ToggleSetting onlyWhenEquipped;
    private final ChoiceSetting layoutDirection;
    private final ToggleSetting showBackground;
    private final ColorSetting accentColor;
    private final HudPositionSetting hudPosition;
    private final ScaleSetting hudScale;

    public ArmorHudModule() {
        super(
                "armor_hud",
                "Armor HUD",
                "Displays your equipped armor pieces and live durability on screen.",
                ModuleCategory.HUD,
                true
        );

        this.showIcons = registerSetting(new ToggleSetting(
                "show_icons",
                "Show Armor Icons",
                "Render item icons for equipped armor pieces.",
                true
        ));
        this.showDurability = registerSetting(new ToggleSetting(
                "show_durability",
                "Show Durability",
                "Display durability numbers beside each equipped armor piece.",
                true
        ));
        this.durabilityFormat = registerSetting(new ChoiceSetting(
                "durability_format",
                "Durability Format",
                "How armor durability values are formatted.",
                FORMAT_PERCENT,
                List.of(FORMAT_PERCENT, FORMAT_REMAINING, FORMAT_FRACTION)
        ));
        this.onlyWhenEquipped = registerSetting(new ToggleSetting(
                "only_when_equipped",
                "Only When Equipped",
                "Hide the Armor HUD when no armor is equipped.",
                true
        ));
        this.layoutDirection = registerSetting(new ChoiceSetting(
                "layout_direction",
                "Layout Direction",
                "Arrange armor pieces vertically or horizontally.",
                LAYOUT_VERTICAL,
                List.of(LAYOUT_VERTICAL, LAYOUT_HORIZONTAL)
        ));
        this.showBackground = registerSetting(new ToggleSetting(
                "show_background",
                "Show Panel Background",
                "Draw a dark charcoal backdrop with a crimson border behind the HUD.",
                true
        ));
        this.accentColor = registerSetting(new ColorSetting(
                "accent_color",
                "Accent Border Color",
                "Border highlight color for the Armor HUD panel.",
                0xDC2626
        ));
        this.hudPosition = registerSetting(new HudPositionSetting(
                "hud_position",
                "HUD Position",
                "Screen position (X / Y) for the Armor HUD.",
                0.015f,
                0.38f
        ));
        this.hudScale = registerSetting(new ScaleSetting(
                "hud_scale",
                "HUD Scale",
                "Scale factor for the Armor HUD overlay.",
                1.0,
                0.6,
                2.0
        ));
    }

    @Override
    public void renderHud(DrawContext context, RenderTickCounter tickCounter) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.player == null) return;

        List<ArmorEntry> entries = collectEquippedArmor(mc);
        if (entries.isEmpty()) {
            if (mc.currentScreen instanceof EmberMenuScreen) {
                entries = buildPreviewEntries();
            } else {
                if (onlyWhenEquipped.getValue()) {
                    return;
                }
                renderEmptyPlaceholder(context, mc);
                return;
            }
        }

        boolean icons = showIcons.getValue();
        boolean durability = showDurability.getValue();
        if (!icons && !durability) {
            return;
        }

        TextRenderer tr = mc.textRenderer;
        int screenW = mc.getWindow().getScaledWidth();
        int screenH = mc.getWindow().getScaledHeight();
        float scale = hudScale.getScaleFloat();

        int x = Math.round(hudPosition.getX() * screenW);
        int y = Math.round(hudPosition.getY() * screenH);

        boolean horizontal = LAYOUT_HORIZONTAL.equals(layoutDirection.getValue());
        int pad = 5;

        context.getMatrices().push();
        context.getMatrices().translate(x, y, 0);
        context.getMatrices().scale(scale, scale, 1.0f);

        if (horizontal) {
            renderHorizontal(context, tr, entries, icons, durability, pad);
        } else {
            renderVertical(context, tr, entries, icons, durability, pad);
        }

        context.getMatrices().pop();
    }

    private void renderVertical(
            DrawContext ctx,
            TextRenderer tr,
            List<ArmorEntry> entries,
            boolean icons,
            boolean durability,
            int pad
    ) {
        int maxTextW = 0;
        if (durability) {
            for (ArmorEntry entry : entries) {
                maxTextW = Math.max(maxTextW, tr.getWidth(entry.label));
            }
        }
        int rowHeight = icons ? 18 : 12;
        int iconW = icons ? 18 : 0;
        int gap = (icons && durability) ? 4 : 0;
        int panelW = pad * 2 + iconW + gap + maxTextW;
        int panelH = pad * 2 + entries.size() * rowHeight - 2;

        if (showBackground.getValue()) {
            drawPanel(ctx, 0, 0, panelW, panelH);
        }

        int curY = pad;
        for (ArmorEntry entry : entries) {
            int curX = pad;
            if (icons) {
                ctx.drawItem(entry.stack, curX, curY);
                curX += iconW + gap;
            }
            if (durability && !entry.label.isEmpty()) {
                int textY = icons ? curY + 4 : curY + 1;
                ctx.drawTextWithShadow(tr, entry.label, curX, textY, entry.color);
            }
            curY += rowHeight;
        }
    }

    private void renderHorizontal(
            DrawContext ctx,
            TextRenderer tr,
            List<ArmorEntry> entries,
            boolean icons,
            boolean durability,
            int pad
    ) {
        int cellGap = 6;
        int totalW = pad * 2 - cellGap;
        int[] cellWidths = new int[entries.size()];

        for (int i = 0; i < entries.size(); i++) {
            ArmorEntry e = entries.get(i);
            int tw = durability ? tr.getWidth(e.label) : 0;
            int w = Math.max(icons ? 18 : 0, tw);
            cellWidths[i] = w;
            totalW += w + cellGap;
        }

        int panelH = pad * 2 + (icons ? 18 : 0) + (durability ? 10 : 0);
        if (showBackground.getValue()) {
            drawPanel(ctx, 0, 0, totalW, panelH);
        }

        int curX = pad;
        for (int i = 0; i < entries.size(); i++) {
            ArmorEntry e = entries.get(i);
            int cellW = cellWidths[i];
            if (icons) {
                ctx.drawItem(e.stack, curX + (cellW - 16) / 2, pad);
            }
            if (durability && !e.label.isEmpty()) {
                int tw = tr.getWidth(e.label);
                int ty = icons ? pad + 18 : pad + 1;
                ctx.drawTextWithShadow(tr, e.label, curX + (cellW - tw) / 2, ty, e.color);
            }
            curX += cellW + cellGap;
        }
    }

    private void renderEmptyPlaceholder(DrawContext ctx, MinecraftClient mc) {
        TextRenderer tr = mc.textRenderer;
        int screenW = mc.getWindow().getScaledWidth();
        int screenH = mc.getWindow().getScaledHeight();
        float scale = hudScale.getScaleFloat();
        int x = Math.round(hudPosition.getX() * screenW);
        int y = Math.round(hudPosition.getY() * screenH);

        String text = "No Armor";
        int w = tr.getWidth(text) + 12;
        int h = 16;

        ctx.getMatrices().push();
        ctx.getMatrices().translate(x, y, 0);
        ctx.getMatrices().scale(scale, scale, 1.0f);
        if (showBackground.getValue()) {
            drawPanel(ctx, 0, 0, w, h);
        }
        ctx.drawTextWithShadow(tr, text, 6, 4, 0xFFBCA8AB);
        ctx.getMatrices().pop();
    }

    private void drawPanel(DrawContext ctx, int x, int y, int w, int h) {
        ctx.fill(x, y, x + w, y + h, 0xCC110D10);
        ctx.drawBorder(x, y, w, h, accentColor.getArgb(0xB8));
    }

    private List<ArmorEntry> buildPreviewEntries() {
        ItemStack[] previewStacks = {
                new ItemStack(Items.NETHERITE_HELMET),
                new ItemStack(Items.NETHERITE_CHESTPLATE),
                new ItemStack(Items.NETHERITE_LEGGINGS),
                new ItemStack(Items.NETHERITE_BOOTS)
        };
        int[] sampleDamage = {40, 120, 210, 320};
        List<ArmorEntry> list = new ArrayList<>(4);
        for (int i = 0; i < previewStacks.length; i++) {
            ItemStack st = previewStacks[i];
            st.setDamage(Math.min(st.getMaxDamage() - 1, sampleDamage[i]));
            list.add(new ArmorEntry(st, formatDurability(st), pickDurabilityColor(st)));
        }
        return list;
    }

    private List<ArmorEntry> collectEquippedArmor(MinecraftClient mc) {
        List<ArmorEntry> list = new ArrayList<>(4);
        if (mc.player == null) return list;
        for (EquipmentSlot slot : ARMOR_SLOTS) {
            ItemStack stack = mc.player.getEquippedStack(slot);
            if (stack == null || stack.isEmpty()) continue;
            String label = formatDurability(stack);
            int color = pickDurabilityColor(stack);
            list.add(new ArmorEntry(stack, label, color));
        }
        return list;
    }

    private String formatDurability(ItemStack stack) {
        if (!stack.isDamageable()) {
            return "--";
        }
        int max = Math.max(1, stack.getMaxDamage());
        int remaining = Math.max(0, max - stack.getDamage());
        String fmt = durabilityFormat.getValue();
        if (FORMAT_REMAINING.equals(fmt)) {
            return String.valueOf(remaining);
        }
        if (FORMAT_FRACTION.equals(fmt)) {
            return remaining + "/" + max;
        }
        int pct = Math.max(0, Math.min(100, Math.round((remaining * 100f) / max)));
        return pct + "%";
    }

    private int pickDurabilityColor(ItemStack stack) {
        if (!stack.isDamageable()) return 0xFFF4F0F0;
        int max = Math.max(1, stack.getMaxDamage());
        float ratio = Math.max(0f, (max - stack.getDamage()) / (float) max);
        if (ratio > 0.60f) return 0xFF86EFAC; // Clean green
        if (ratio > 0.25f) return 0xFFFDE68A; // Warm amber
        return 0xFFFCA5A5; // Low durability crimson warning
    }

    private record ArmorEntry(ItemStack stack, String label, int color) {}
}
