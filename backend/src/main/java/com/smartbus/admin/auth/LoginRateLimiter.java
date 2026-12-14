package com.smartbus.admin.auth;

import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * Bounded per-account and instance-wide login backoff without permanent lockouts.
 */
@Component
public class LoginRateLimiter {

    private static final int ACCOUNT_WINDOW_MAX = 5;
    private static final long ACCOUNT_WINDOW_SECONDS = 300;
    private static final int GLOBAL_WINDOW_MAX = 25;
    private static final long GLOBAL_WINDOW_SECONDS = 300;

    private final ConcurrentHashMap<String, Deque<Instant>> accountFailures = new ConcurrentHashMap<>();
    private final Deque<Instant> globalFailures = new ConcurrentLinkedDeque<>();

    public void checkAllowed(String normalizedUsername) {
        Instant now = Instant.now();
        pruneOld(globalFailures, now.minusSeconds(GLOBAL_WINDOW_SECONDS));
        if (globalFailures.size() >= GLOBAL_WINDOW_MAX) {
            throw new TooManyAttemptsException("Too many authentication attempts. Please wait a few minutes.");
        }
        Deque<Instant> acct = accountFailures.computeIfAbsent(normalizedUsername, k -> new ConcurrentLinkedDeque<>());
        pruneOld(acct, now.minusSeconds(ACCOUNT_WINDOW_SECONDS));
        if (acct.size() >= ACCOUNT_WINDOW_MAX) {
            throw new TooManyAttemptsException("Too many failed attempts for this account. Wait 5 minutes before retrying.");
        }
    }

    public void recordFailure(String normalizedUsername) {
        Instant now = Instant.now();
        globalFailures.addLast(now);
        accountFailures.computeIfAbsent(normalizedUsername, k -> new ConcurrentLinkedDeque<>()).addLast(now);
    }

    public void recordSuccess(String normalizedUsername) {
        accountFailures.remove(normalizedUsername);
    }

    private void pruneOld(Deque<Instant> queue, Instant cutoff) {
        while (!queue.isEmpty()) {
            Instant head = queue.peekFirst();
            if (head == null || !head.isBefore(cutoff)) {
                break;
            }
            queue.pollFirst();
        }
    }

    public static class TooManyAttemptsException extends RuntimeException {
        public TooManyAttemptsException(String message) {
            super(message);
        }
    }
}
