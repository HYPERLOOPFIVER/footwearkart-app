import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/localized-text';
import { Brand } from '@/constants/theme';
import { recordUserInteraction } from '@/lib/user-activity';
import { SCHEME_REWARDS } from '@/lib/winter-scheme';

export default function RetailerWinterSchemeScreen() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'retailer-winter-scheme', route: '/retailer-winter-scheme' });
  }, []);

  return <View style={[styles.screen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 20 }]}>
    <StatusBar style="dark" />
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={Brand.colors.ink} size={17} />
      </Pressable>
      <Text style={styles.headerTitle}>Winter scheme</Text>
      <View style={styles.headerSpacer} />
    </View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>RETAILER REWARDS</Text>
        <Text style={styles.title}>FootwearKart’s Scheme</Text>
        <Text style={styles.description}>Purchase milestones and rewards for your store.</Text>
      </View>
      <View style={styles.rewardGroup}>
        {SCHEME_REWARDS.map((item, index) => <View key={item.amount}>
          <View style={styles.rewardRow}>
            <View style={styles.rewardCopy}>
              <Text style={styles.rewardAmount}>{item.amount} purchase</Text>
              <Text style={styles.rewardDescription}>{item.reward}</Text>
            </View>
            {item.images?.length ? <View style={styles.rewardImages}>{item.images.map((source, imageIndex) => <View key={`${item.amount}-${imageIndex}`} style={styles.rewardImageFrame}>
              <Image source={source} contentFit="contain" cachePolicy="memory-disk" style={styles.rewardImage} />
            </View>)}</View> : null}
          </View>
          {index < SCHEME_REWARDS.length - 1 ? <View style={styles.rowDivider} /> : null}
        </View>)}
      </View>
    </ScrollView>
    <Pressable accessibilityRole="button" accessibilityLabel="Shop latest winter collection for this scheme" onPress={() => {
      recordUserInteraction({ action: 'scheme.collection-open', targetType: 'screen', targetId: 'winter-scheme-collection', route: '/winter-scheme-collection' });
      router.push('/winter-scheme-collection');
    }} style={({ pressed }) => [styles.winterCollectionFloat, { bottom: insets.bottom + 98 }, pressed && styles.pressed]}>
      <SymbolView name={{ ios: 'snowflake', android: 'ac_unit', web: 'ac_unit' }} tintColor={Brand.colors.primary} size={18} />
      <Text style={styles.collectionButtonText}>Shop latest winter collection</Text>
      <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={Brand.colors.secondary} size={15} />
    </Pressable>
    <View style={[styles.bottomActions, { paddingBottom: insets.bottom + 12 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Call scheme support at 8538900011" onPress={() => {
        recordUserInteraction({ action: 'scheme.support-call', targetType: 'phone', targetId: '8538900011', route: '/retailer-winter-scheme' });
        void Linking.openURL('tel:8538900011').catch(() => {});
      }} style={({ pressed }) => [styles.callButton, pressed && styles.pressed]}>
        <View style={styles.callIconWrap}>
          <SymbolView name={{ ios: 'phone.fill', android: 'call', web: 'call' }} tintColor="#FFFFFF" size={21} />
        </View>
        <View style={styles.callCopy}>
          <Text style={styles.callTitle}>Tap to call scheme support</Text>
          <Text style={styles.callNumber}>8538900011</Text>
        </View>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, backgroundColor: Brand.colors.canvas },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: Brand.colors.surface },
  headerTitle: { flex: 1, color: Brand.colors.ink, fontSize: 16, fontWeight: '700' },
  headerSpacer: { width: 42 },
  scrollContent: { gap: 24, paddingTop: 30, paddingBottom: 230 },
  intro: { gap: 8 },
  eyebrow: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600', letterSpacing: 0.2 },
  title: { color: Brand.colors.ink, fontSize: 31, lineHeight: 38, fontWeight: '700', letterSpacing: -0.9 },
  description: { color: Brand.colors.secondary, fontSize: 14, lineHeight: 21 },
  rewardGroup: { overflow: 'hidden', borderRadius: 18, backgroundColor: Brand.colors.surface },
  rewardRow: { minHeight: 82, justifyContent: 'center', paddingHorizontal: 17, paddingVertical: 14 },
  rewardCopy: { gap: 5 },
  rewardImages: { flexDirection: 'row', gap: 5 },
  rewardImageFrame: { width: 76, height: 78, overflow: 'hidden', borderRadius: 11, backgroundColor: '#F7F7F8' },
  rewardImage: { width: '100%', height: '100%', backgroundColor: 'transparent' },
  rewardAmount: { color: Brand.colors.primary, fontSize: 13, lineHeight: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rewardDescription: { color: Brand.colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 17, backgroundColor: Brand.colors.line },
  bottomActions: { position: 'absolute', right: 0, bottom: 0, left: 0, paddingHorizontal: 20, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Brand.colors.line, backgroundColor: Brand.colors.canvas },
  winterCollectionFloat: { position: 'absolute', zIndex: 2, left: 20, right: 20, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 27, backgroundColor: Brand.colors.surface, boxShadow: '0 5px 18px rgba(20, 30, 48, 0.14)' },
  collectionButtonText: { color: Brand.colors.ink, fontSize: 13, fontWeight: '700' },
  callButton: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 17, borderRadius: 16, backgroundColor: '#0B965A', boxShadow: '0 2px 8px rgba(11, 150, 90, 0.2)' },
  callIconWrap: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)' },
  callCopy: { flex: 1, gap: 2 },
  callTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  callNumber: { color: 'rgba(255,255,255,0.92)', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.76 },
});
