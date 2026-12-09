import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/localized-text';
import { recordUserInteraction } from '@/lib/user-activity';

export default function RetailerWinterSchemeScreen() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'retailer-winter-scheme', route: '/retailer-winter-scheme' });
  }, []);

  return <View style={[styles.screen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 20 }]}>
    <StatusBar style="dark" />
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <Text style={styles.backGlyph}>‹</Text>
      </Pressable>
      <Text style={styles.headerTitle}>Retailer Winter Scheme</Text>
      <View style={styles.headerSpacer} />
    </View>
    <View style={styles.intro}>
      <Text style={styles.eyebrow}>FOOTWEARKART · WINTER</Text>
      <Text style={styles.title}>A better season starts here.</Text>
      <Text style={styles.description}>Winter scheme details for your store will be shared here.</Text>
    </View>
    <View style={styles.detailsPlaceholder}>
      <Text style={styles.placeholderTitle}>Scheme details coming soon</Text>
      <Text style={styles.placeholderBody}>We’ll add the offer information here once it’s ready.</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, backgroundColor: '#F7F8FA' },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#FFFFFF' },
  backGlyph: { color: '#17212F', fontSize: 30, lineHeight: 32, marginTop: -3 },
  headerTitle: { flex: 1, color: '#17212F', fontSize: 16, fontWeight: '800' },
  headerSpacer: { width: 40 },
  intro: { gap: 9, marginTop: 34, marginBottom: 24 },
  eyebrow: { color: '#B12B38', fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  title: { color: '#17212F', fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 },
  description: { color: '#677384', fontSize: 14, lineHeight: 21 },
  detailsPlaceholder: { gap: 8, padding: 18, borderWidth: 1, borderColor: '#E7EAF0', borderRadius: 18, backgroundColor: '#FFFFFF' },
  placeholderTitle: { color: '#17212F', fontSize: 15, fontWeight: '800' },
  placeholderBody: { color: '#677384', fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.76 },
});
