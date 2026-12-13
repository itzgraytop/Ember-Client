package com.emberclient.mod.cosmetics;

public record CosmeticItem(
        String id,
        String name,
        String category,
        String rarityLabel,
        int rarityColor,
        String description,
        int priceCents,
        int previewColor,
        String textureDataUrl,
        String catalogPhotoDataUrl,
        String checkoutUrl,
        CosmeticOwnershipStatus status,
        boolean devPreviewOnly
) {
    public String formattedPrice() {
        if (priceCents <= 0) return "FREE";
        return String.format("$%.2f", priceCents / 100.0);
    }

    public boolean isOwnedOrEquipped() {
        return status == CosmeticOwnershipStatus.OWNED || status == CosmeticOwnershipStatus.EQUIPPED;
    }
}
