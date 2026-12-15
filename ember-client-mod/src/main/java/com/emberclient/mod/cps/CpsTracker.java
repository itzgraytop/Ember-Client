package com.emberclient.mod.cps;

import java.util.Deque;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * Tracks real-time Left Click (LMB) and Right Click (RMB) clicks-per-second
 * over a rolling 1,000ms window.
 */
public final class CpsTracker {
    private static final long WINDOW_MS = 1000L;
    private static final Deque<Long> LEFT_CLICKS = new ConcurrentLinkedDeque<>();
    private static final Deque<Long> RIGHT_CLICKS = new ConcurrentLinkedDeque<>();

    private CpsTracker() {}

    public static void recordLeftClick() {
        LEFT_CLICKS.addLast(System.currentTimeMillis());
        prune(LEFT_CLICKS);
    }

    public static void recordRightClick() {
        RIGHT_CLICKS.addLast(System.currentTimeMillis());
        prune(RIGHT_CLICKS);
    }

    public static int getLeftCps() {
        prune(LEFT_CLICKS);
        return LEFT_CLICKS.size();
    }

    public static int getRightCps() {
        prune(RIGHT_CLICKS);
        return RIGHT_CLICKS.size();
    }

    private static void prune(Deque<Long> deque) {
        long cutoff = System.currentTimeMillis() - WINDOW_MS;
        while (true) {
            Long head = deque.peekFirst();
            if (head == null || head >= cutoff) break;
            deque.pollFirst();
        }
    }
}
