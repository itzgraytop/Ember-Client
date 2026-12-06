package com.emberclient.hud;

import com.emberclient.EmberClientMod;
import com.emberclient.config.EmberConfig;
import com.emberclient.module.CpsTracker;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.option.GameOptions;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.item.ItemStack;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

/**
 * Renders modular client-side Ember Client HUD widgets in the signature
 * near-black & deep crimson visual style.
 */
public final class EmberHudRenderer {
    private static final int BG_DARK = 0xCC11090B;
    private static final int BORDER_CRIMSON = 0xFF5C1D24;
    private static final int ACTIVE_CRIMSON = 0xCCDC2626;
    private static final int TEXT_LIGHT = 0xFFF6EFEF;
    private static final int TEXT_MUTED = 0xFFBCA8AB;

    private EmberHudRenderer() {}

    public static void render(DrawContext ctx, RenderTickCounter tickCounter) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.player == null || mc.options.hudHidden || mc.getDebugHud().shouldShowDebugHud()) {
            return;
        }

        EmberConfig cfg = EmberClientMod.getConfig();
        TextRenderer tr = mc.textRenderer;
        int sw = mc.getWindow().getScaledWidth();
        int sh = mc.getWindow().getScaledHeight();

        // 1. FPS Display
        if (cfg.modules.fps.enabled) {
            int x = (int) (cfg.modules.fps.hud.x * sw);
            int y = (int) (cfg.modules.fps.hud.y * sh);
            String text = mc.getCurrentFps() + " " + cfg.modules.fps.label;
            drawScaledBoxText(ctx, tr, x, y, (float) cfg.modules.fps.hud.scale, text, cfg.modules.fps.showBackground);
        }

        // 2. Keystrokes Display
        if (cfg.modules.keystrokes.enabled) {
            int x = (int) (cfg.modules.keystrokes.hud.x * sw);
            int y = (int) (cfg.modules.keystrokes.hud.y * sh);
            renderKeystrokes(ctx, tr, mc.options, x, y, (float) cfg.modules.keystrokes.hud.scale, cfg.modules.keystrokes);
        }

        // 3. CPS Display
        if (cfg.modules.cps.enabled) {
            int x = (int) (cfg.modules.cps.hud.x * sw);
            int y = (int) (cfg.modules.cps.hud.y * sh);
            String text = cfg.modules.cps.showRightClick
                    ? CpsTracker.getLeftCps() + " | " + CpsTracker.getRightCps() + " CPS"
                    : CpsTracker.getLeftCps() + " CPS";
            drawScaledBoxText(ctx, tr, x, y, (float) cfg.modules.cps.hud.scale, text, cfg.modules.cps.showBackground);
        }

        // 4. Coordinates & Direction Display
        if (cfg.modules.coordinates.enabled) {
            int x = (int) (cfg.modules.coordinates.hud.x * sw);
            int y = (int) (cfg.modules.coordinates.hud.y * sh);
            BlockPos pos = mc.player.getBlockPos();
            Direction facing = mc.player.getHorizontalFacing();
            String text = String.format("XYZ %d, %d, %d", pos.getX(), pos.getY(), pos.getZ());
            if (cfg.modules.coordinates.showDirection) {
                text += " • " + facing.getName().toUpperCase().charAt(0);
            }
            drawScaledBoxText(ctx, tr, x, y, (float) cfg.modules.coordinates.hud.scale, text, cfg.modules.coordinates.showBackground);
        }

        // 5. Armor & Status Effects Display
        if (cfg.modules.armorStatus.enabled) {
            int x = (int) (cfg.modules.armorStatus.hud.x * sw);
            int y = (int) (cfg.modules.armorStatus.hud.y * sh);
            renderArmorAndEffects(ctx, tr, mc, x, y, (float) cfg.modules.armorStatus.hud.scale, cfg.modules.armorStatus);
        }

        // 6. Waypoints Distance Indicator List (current dimension only)
        if (cfg.modules.waypoints.enabled && cfg.modules.waypoints.items != null && !cfg.modules.waypoints.items.isEmpty()) {
            String currentDim = mc.world != null ? mc.world.getRegistryKey().getValue().toString() : "minecraft:overworld";
            int wy = 8;
            for (EmberConfig.Waypoint wp : cfg.modules.waypoints.items) {
                if (!wp.enabled || !currentDim.equals(wp.dimension)) continue;
                double dist = Math.sqrt(mc.player.squaredDistanceTo(wp.x + 0.5, wp.y + 0.5, wp.z + 0.5));
                if (dist > cfg.modules.waypoints.maxRenderDistance) continue;
                String line = cfg.modules.waypoints.showDistance
                        ? String.format("%s (%dm)", wp.name, (int) Math.round(dist))
                        : wp.name;
                int w = tr.getWidth(line) + 10;
                int wx = sw - w - 8;
                drawPanel(ctx, wx, wy, w, 14);
                ctx.drawTextWithShadow(tr, line, wx + 5, wy + 3, TEXT_LIGHT);
                wy += 17;
            }
        }
    }

    private static void renderKeystrokes(
            DrawContext ctx,
            TextRenderer tr,
            GameOptions opts,
            int x,
            int y,
            float scale,
            EmberConfig.KeystrokesConfig cfg
    ) {
        ctx.getMatrices().push();
        ctx.getMatrices().translate(x, y, 0);
        ctx.getMatrices().scale(scale, scale, 1.0f);

        int k = 20;
        int g = 2;
        drawKey(ctx, tr, k + g, 0, k, k, "W", opts.forwardKey.isPressed());
        drawKey(ctx, tr, 0, k + g, k, k, "A", opts.leftKey.isPressed());
        drawKey(ctx, tr, k + g, k + g, k, k, "S", opts.backKey.isPressed());
        drawKey(ctx, tr, (k + g) * 2, k + g, k, k, "D", opts.rightKey.isPressed());

        int rowY = (k + g) * 2;
        int fullW = k * 3 + g * 2;
        if (cfg.showMouseButtons) {
            int halfW = (fullW - g) / 2;
            String lLabel = cfg.showCpsInMouse ? "LMB " + CpsTracker.getLeftCps() : "LMB";
            String rLabel = cfg.showCpsInMouse ? "RMB " + CpsTracker.getRightCps() : "RMB";
            drawKey(ctx, tr, 0, rowY, halfW, 16, lLabel, opts.attackKey.isPressed());
            drawKey(ctx, tr, halfW + g, rowY, halfW, 16, rLabel, opts.useKey.isPressed());
            rowY += 16 + g;
        }
        if (cfg.showSpace) {
            drawKey(ctx, tr, 0, rowY, fullW, 14, "SPACE", opts.jumpKey.isPressed());
        }

        ctx.getMatrices().pop();
    }

    private static void renderArmorAndEffects(
            DrawContext ctx,
            TextRenderer tr,
            MinecraftClient mc,
            int x,
            int y,
            float scale,
            EmberConfig.ArmorStatusConfig cfg
    ) {
        if (mc.player == null) return;
        ctx.getMatrices().push();
        ctx.getMatrices().translate(x, y, 0);
        ctx.getMatrices().scale(scale, scale, 1.0f);

        int offsetY = 0;
        for (ItemStack stack : mc.player.getArmorItems()) {
            if (stack.isEmpty()) continue;
            ctx.drawItem(stack, 0, offsetY);
            if (cfg.showDurabilityPercent && stack.isDamageable()) {
                int max = stack.getMaxDamage();
                int pct = Math.max(0, Math.round(((max - stack.getDamage()) * 100f) / max));
                ctx.drawTextWithShadow(tr, pct + "%", 20, offsetY + 4, TEXT_LIGHT);
            }
            offsetY += 18;
        }

        if (cfg.showStatusEffects) {
            for (StatusEffectInstance effect : mc.player.getStatusEffects()) {
                int sec = effect.getDuration() / 20;
                String name = effect.getEffectType().value().getName().getString();
                String line = String.format("%s %d:%02d", name, sec / 60, sec % 60);
                ctx.drawTextWithShadow(tr, line, 0, offsetY + 2, TEXT_MUTED);
                offsetY += 11;
            }
        }

        ctx.getMatrices().pop();
    }

    private static void drawKey(DrawContext ctx, TextRenderer tr, int x, int y, int w, int h, String label, boolean pressed) {
        ctx.fill(x, y, x + w, y + h, pressed ? ACTIVE_CRIMSON : BG_DARK);
        ctx.drawBorder(x, y, w, h, BORDER_CRIMSON);
        int tw = tr.getWidth(label);
        ctx.drawTextWithShadow(tr, label, x + (w - tw) / 2, y + (h - 8) / 2, TEXT_LIGHT);
    }

    private static void drawScaledBoxText(DrawContext ctx, TextRenderer tr, int x, int y, float scale, String text, boolean bg) {
        ctx.getMatrices().push();
        ctx.getMatrices().translate(x, y, 0);
        ctx.getMatrices().scale(scale, scale, 1.0f);
        int w = tr.getWidth(text) + 10;
        if (bg) drawPanel(ctx, 0, 0, w, 15);
        ctx.drawTextWithShadow(tr, text, 5, 4, TEXT_LIGHT);
        ctx.getMatrices().pop();
    }

    private static void drawPanel(DrawContext ctx, int x, int y, int w, int h) {
        ctx.fill(x, y, x + w, y + h, BG_DARK);
        ctx.drawBorder(x, y, w, h, BORDER_CRIMSON);
    }
}
