package com.emberclient.mod.cosmetics;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Clean abstraction for reading Ember Client cosmetics, dynamic Owner Studio categories,
 * equipping owned items, and claiming/purchasing store items.
 */
public interface CosmeticsRepository {
    enum ServiceState {
        LOADING,
        CONNECTED,
        DEV_OFFLINE_CATALOG,
        SIGNED_OUT,
        OFFLINE_ERROR
    }

    record PurchaseResult(
            boolean unlocked,
            boolean checkoutRequired,
            String checkoutUrl,
            String message
    ) {}

    ServiceState getServiceState();

    String getStatusMessage();

    List<CosmeticItem> getCatalog();

    List<CosmeticCategory> getCategories();

    CompletableFuture<Void> refreshAsync();

    CompletableFuture<String> setEquippedAsync(CosmeticItem item, boolean equip);

    CompletableFuture<PurchaseResult> purchaseOrClaimAsync(CosmeticItem item);
}
