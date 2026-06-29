import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';

const QUOTES = [
  { text: "Focus is a matter of deciding what things you're not going to do.", author: 'STEVE JOBS' },
  { text: 'The secret of getting ahead is getting started.', author: 'MARK TWAIN' },
  { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'ARISTOTLE' },
  { text: 'Discipline is choosing between what you want now and what you want most.', author: 'ABRAHAM LINCOLN' },
  { text: 'Small daily improvements are the key to staggering long-term results.', author: 'ROBIN SHARMA' },
  { text: "It always seems impossible until it's done.", author: 'NELSON MANDELA' },
  { text: 'Success is the sum of small efforts repeated day in and day out.', author: 'ROBERT COLLIER' },
];

export default function QuoteCard() {
  const { colors } = useColorScheme();
  const { s } = useScale();
  const quote = QUOTES[new Date().getDay() % QUOTES.length];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {/* Decorative large quote mark */}
      <Text style={[styles.bigQuote, { color: colors.primary, fontSize: s(72) }]}>"</Text>

      <View style={styles.body}>
        <Text style={[styles.quoteText, { color: colors.text, fontSize: s(FontSize.sm + 1) }]}>
          {quote.text}
        </Text>
        <Text style={[styles.author, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
          — {quote.author}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    marginBottom: Spacing.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  bigQuote: {
    fontWeight: '900',
    lineHeight: 56,
    opacity: 0.12,
    position: 'absolute',
    right: Spacing.md,
    top: -8,
  },
  body: {
    padding: Spacing.md,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  quoteText: {
    fontStyle: 'italic',
    lineHeight: 22,
    fontWeight: '400',
  },
  author: {
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
});
