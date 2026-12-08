package com.emberclient.mod.cosmetics;

public enum CosmeticOwnershipStatus {
    EQUIPPED("Equipped", 0xFF86EFAC),
    OWNED("Owned", 0xFF93C5FD),
    AVAILABLE("Available in Store", 0xFFFDE68A),
    UNAVAILABLE("Unavailable", 0xFFA1A1AA),
    LOADING("Loading...", 0xFFD4D4D8);

    private final String label;
    private final int color;

    CosmeticOwnershipStatus(String label, int color) {
        this.label = label;
        this.color = color;
    }

    public String getLabel() {
        return label;
    }

    public int getColor() {
        return color;
    }
}
