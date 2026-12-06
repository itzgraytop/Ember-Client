package com.emberclient.module;

import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Purely observational clicks-per-second counter over a rolling 1-second window.
 * Does not modify or automate any player input.
 */
public final class CpsTracker {
    private static final Deque<Long> LEFT_CLICKS = new ArrayDeque<>();
    private static final Deque<Long> RIGHT_CLICKS = new ArrayDeque<>();

    private CpsTracker() {}

    public static void recordLeftClick() {
        LEFT_CLICKS.addLast(System.currentTimeMillis());
    }

    public static void recordRightClick() {
        RIGHT_CLICKS.addLast(System.currentTimeMillis());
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
        long cutoff = System.currentTimeMillis() - 1000L;
        while (!deque.isEmpty() && deque.peekFirst() < cutoff) {
            deque.removeFirst();
        }
    }
}
