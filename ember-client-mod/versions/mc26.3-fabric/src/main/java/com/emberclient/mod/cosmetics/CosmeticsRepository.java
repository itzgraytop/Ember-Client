package com.emberclient.mod.cosmetics;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Clean abstraction for reading Ember Client cosmetics and updating equipped slots.
 * Implementations must never store private payment secrets or unlock unowned paid items locally.
 */
public interface CosmeticsRepository {
    enum ServiceState {
        LOADING,
        CONNECTED,
        DEV_OFFLINE_CATALOG,
        SIGNED_OUT,
        OFFLINE_ERROR
    }

    ServiceState getServiceState();

    String getStatusMessage();

    List<CosmeticItem> getCatalog();

    CompletableFuture<Void> refreshAsync();

    CompletableFuture<String> setEquippedAsync(CosmeticItem item, boolean equip);
}
