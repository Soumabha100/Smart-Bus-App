package com.smartbus.ai.service;

import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Lightweight deterministic semantic vector embedder, fuzzy matcher, and PII/prompt-injection sanitizer.
 * Combines word unigrams, bigrams, and character 3-grams into a 256-dim L2-normalized embedding vector.
 */
@Component
public class TextVectorEmbedder {

    private static final int DIMENSIONS = 256;
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9\\s]");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern PHONE_PATTERN = Pattern.compile("(?:\\+?91[-\\s]?)?[6-9]\\d{9}\\b");

    public double[] embed(String text) {
        double[] vector = new double[DIMENSIONS];
        if (text == null || text.isBlank()) {
            return vector;
        }
        String normalized = normalize(text);
        String[] tokens = normalized.split("\\s+");

        for (int i = 0; i < tokens.length; i++) {
            String token = tokens[i];
            if (token.length() < 2) continue;

            addFeature(vector, "w:" + token, 1.5);

            if (i + 1 < tokens.length && tokens[i + 1].length() >= 2) {
                addFeature(vector, "b:" + token + "_" + tokens[i + 1], 1.2);
            }

            if (token.length() >= 3) {
                for (int c = 0; c <= token.length() - 3; c++) {
                    addFeature(vector, "c:" + token.substring(c, c + 3), 0.45);
                }
            }
        }

        double norm = 0.0;
        for (double v : vector) {
            norm += v * v;
        }
        if (norm > 0.0) {
            double inv = 1.0 / Math.sqrt(norm);
            for (int i = 0; i < DIMENSIONS; i++) {
                vector[i] *= inv;
            }
        }
        return vector;
    }

    public double cosineSimilarity(double[] a, double[] b) {
        if (a == null || b == null || a.length != b.length) {
            return 0.0;
        }
        double dot = 0.0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
        }
        return Math.max(0.0, Math.min(1.0, dot));
    }

    public double lexicalOverlap(String query, String documentText) {
        Set<String> qTokens = tokenizeSet(query);
        Set<String> dTokens = tokenizeSet(documentText);
        if (qTokens.isEmpty() || dTokens.isEmpty()) {
            return 0.0;
        }
        int matches = 0;
        for (String qt : qTokens) {
            if (dTokens.contains(qt)) {
                matches++;
            } else {
                for (String dt : dTokens) {
                    if (isFuzzyMatch(qt, dt)) {
                        matches++;
                        break;
                    }
                }
            }
        }
        return (double) matches / qTokens.size();
    }

    public Set<String> tokenizeSet(String text) {
        Set<String> tokens = new HashSet<>();
        if (text == null || text.isBlank()) {
            return tokens;
        }
        for (String token : normalize(text).split("\\s+")) {
            if (token.length() >= 2) {
                tokens.add(token);
            }
        }
        return tokens;
    }

    public boolean isFuzzyMatch(String input, String target) {
        if (input == null || target == null) return false;
        String a = normalize(input);
        String b = normalize(target);
        if (a.isEmpty() || b.isEmpty()) return false;
        if (a.equals(b)) return true;
        if (a.length() < 4 || b.length() < 4) return false;
        int maxDist = (Math.min(a.length(), b.length()) >= 7) ? 2 : 1;
        return levenshteinDistance(a, b) <= maxDist;
    }

    public int levenshteinDistance(String a, String b) {
        int m = a.length();
        int n = b.length();
        if (Math.abs(m - n) > 3) {
            return Math.abs(m - n);
        }
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            for (int j = 1; j <= n; j++) {
                int cost = (a.charAt(i - 1) == b.charAt(j - 1)) ? 0 : 1;
                curr[j] = Math.min(
                    Math.min(curr[j - 1] + 1, prev[j] + 1),
                    prev[j - 1] + cost
                );
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }

    public String normalize(String text) {
        if (text == null) return "";
        return NON_ALNUM.matcher(text.toLowerCase(Locale.ROOT)).replaceAll(" ").trim();
    }

    public String redactPii(String input) {
        if (input == null) return "";
        String noEmail = EMAIL_PATTERN.matcher(input).replaceAll("[redacted-email]");
        return PHONE_PATTERN.matcher(noEmail).replaceAll("[redacted-phone]");
    }

    public String sanitizeForPrompt(String input) {
        String redacted = redactPii(input);
        return redacted
            .replaceAll("[\\p{Cntrl}&&[^\n\t]]", " ")
            .replace("```", "'''")
            .trim();
    }

    private void addFeature(double[] vector, String feature, double weight) {
        int h = feature.hashCode();
        int index = Math.floorMod(h, DIMENSIONS);
        double sign = ((h >>> 16) & 1) == 0 ? 1.0 : -1.0;
        vector[index] += sign * weight;
    }
}
