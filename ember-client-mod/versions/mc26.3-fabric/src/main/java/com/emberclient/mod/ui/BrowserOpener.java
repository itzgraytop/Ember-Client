package com.emberclient.mod.ui;

import java.util.Locale;

/**
 * Opens HTTPS checkout links in the player's default browser without relying on AWT.
 */
public final class BrowserOpener {
    private BrowserOpener() {}

    public static boolean open(String url) {
        if (url == null) return false;
        String clean = url.trim();
        if (!clean.toLowerCase(Locale.ROOT).startsWith("https://")) return false;
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        try {
            ProcessBuilder pb;
            if (os.contains("win")) {
                pb = new ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", clean);
            } else if (os.contains("mac")) {
                pb = new ProcessBuilder("open", clean);
            } else {
                pb = new ProcessBuilder("xdg-open", clean);
            }
            pb.start();
            return true;
        } catch (Exception ex) {
            return false;
        }
    }
}
