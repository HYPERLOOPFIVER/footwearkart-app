import { useState } from 'react';
import { Image, type ImageProps } from 'expo-image';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

export function CatalogProductImage({ source, style }: { source: NonNullable<ImageProps['source']>; style?: StyleProp<ViewStyle> }) {
  const sourceKey = typeof source === 'string' || typeof source === 'number' ? String(source) : JSON.stringify(source) ?? String(source);
  const [loadedSourceKey, setLoadedSourceKey] = useState('');
  const [failedSourceKey, setFailedSourceKey] = useState('');
  const loaded = loadedSourceKey === sourceKey;
  return (
    <View style={[style, styles.imageFrame]}>
      {failedSourceKey === sourceKey ? <View style={[StyleSheet.absoluteFill, styles.imageError]} accessibilityLabel="Product image unavailable"><Text style={styles.imageErrorMark}>FK</Text></View> : <>
        {!loaded ? <View style={[StyleSheet.absoluteFill, styles.imagePlaceholder]} /> : null}
        <Image
          source={source}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={100}
          style={StyleSheet.absoluteFill}
          onLoad={() => setLoadedSourceKey(sourceKey)}
          onError={() => setFailedSourceKey(sourceKey)}
        />
      </>}
    </View>
  );
}

export function ProductGridSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.grid} accessibilityLabel="Loading products" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={styles.row}>
          <ProductCardSkeleton />
          <ProductCardSkeleton />
        </View>
      ))}
    </View>
  );
}

export function ProductRailSkeleton({ cardWidth }: { cardWidth: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail} accessibilityLabel="Loading products" accessibilityRole="progressbar">
      {Array.from({ length: 3 }, (_, index) => (
        <View key={index} style={[styles.railCard, { width: cardWidth }]}>
          <View style={styles.railImage} />
          <View style={styles.line} />
          <View style={[styles.line, styles.shortLine]} />
          <View style={[styles.line, styles.priceLine]} />
        </View>
      ))}
    </ScrollView>
  );
}

export function ProductDetailSkeleton() {
  return (
    <View style={styles.detail} accessibilityLabel="Loading product details" accessibilityRole="progressbar">
      <View style={styles.detailTop} />
      <View style={styles.detailHero} />
      <View style={styles.detailBody}>
        <View style={[styles.line, styles.detailEyebrow]} />
        <View style={[styles.line, styles.detailTitle]} />
        <View style={[styles.line, styles.detailMeta]} />
        <View style={styles.detailPanel}>
          <View style={[styles.line, styles.detailMeta]} />
          <View style={[styles.line, styles.detailPrice]} />
        </View>
        <View style={[styles.line, styles.detailSection]} />
        <View style={styles.detailPanel}>
          <View style={[styles.line, styles.detailMeta]} />
          <View style={[styles.line, styles.detailMeta]} />
        </View>
      </View>
    </View>
  );
}

export function CartScreenSkeleton() {
  return (
    <View style={styles.cartScreen} accessibilityLabel="Loading your cart" accessibilityRole="progressbar">
      <View style={styles.cartHeader}>
        <View style={[styles.line, styles.cartTitle]} />
        <View style={[styles.line, styles.cartCaption]} />
      </View>
      {Array.from({ length: 2 }, (_, index) => (
        <View key={index} style={styles.cartCard}>
          <View style={styles.cartThumb} />
          <View style={styles.cartCopy}>
            <View style={[styles.line, styles.cartBrand]} />
            <View style={[styles.line, styles.cartName]} />
            <View style={[styles.line, styles.cartPrice]} />
          </View>
        </View>
      ))}
      <View style={styles.cartSummary}>
        <View style={[styles.line, styles.cartCaption]} />
        <View style={[styles.line, styles.cartTotal]} />
        <View style={styles.cartButton} />
      </View>
    </View>
  );
}

export function AccountScreenSkeleton() {
  return (
    <View style={styles.accountScreen} accessibilityLabel="Loading your account" accessibilityRole="progressbar">
      <View style={[styles.line, styles.accountTitle]} />
      <View style={styles.accountCard}>
        <View style={styles.accountAvatar} />
        <View style={styles.cartCopy}>
          <View style={[styles.line, styles.cartBrand]} />
          <View style={[styles.line, styles.cartName]} />
        </View>
      </View>
      <View style={styles.accountCard}><View style={styles.accountRow} /><View style={styles.accountRow} /></View>
      <View style={styles.accountCard}><View style={styles.accountRow} /><View style={styles.accountRow} /></View>
    </View>
  );
}

export function RecordListSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <View style={styles.recordList} accessibilityLabel="Loading records" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={styles.accountCard}>
          <View style={[styles.line, styles.cartName]} />
          <View style={[styles.line, styles.cartCaption]} />
          <View style={[styles.line, styles.cartPrice]} />
        </View>
      ))}
    </View>
  );
}

function ProductCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.image} />
      <View style={styles.line} />
      <View style={[styles.line, styles.shortLine]} />
      <View style={[styles.line, styles.priceLine]} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 14 },
  row: { flexDirection: 'row', gap: 14 },
  card: { flex: 1, gap: 9, padding: 8, borderRadius: 16, backgroundColor: '#FFFFFF' },
  image: { width: '100%', aspectRatio: 0.94, borderRadius: 12, backgroundColor: '#E8F0FC' },
  line: { height: 9, width: '72%', borderRadius: 5, backgroundColor: '#E8F0FC' },
  shortLine: { width: '92%', height: 12 },
  priceLine: { width: '42%', height: 14, marginTop: 2 },
  rail: { gap: 10 },
  railCard: { gap: 8, paddingBottom: 8 },
  railImage: { width: '100%', height: 150, borderRadius: 12, backgroundColor: '#E8F0FC' },
  detail: { width: '100%', gap: 16 },
  detailTop: { height: 40, width: '100%', borderRadius: 12, backgroundColor: '#E8F0FC' },
  detailHero: { height: 250, width: '100%', borderRadius: 18, backgroundColor: '#E8F0FC' },
  detailBody: { gap: 12, paddingHorizontal: 4 },
  detailEyebrow: { width: '45%' },
  detailTitle: { width: '82%', height: 24 },
  detailMeta: { width: '58%' },
  detailPanel: { gap: 10, padding: 16, borderRadius: 14, backgroundColor: '#FFFFFF' },
  detailPrice: { width: '38%', height: 20 },
  detailSection: { width: '52%', height: 16, marginTop: 4 },
  imageFrame: { overflow: 'hidden' },
  imagePlaceholder: { backgroundColor: '#E8F0FC' },
  imageError: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F3F6' },
  imageErrorMark: { color: '#8A96AB', fontSize: 22, fontWeight: '800', letterSpacing: 1 },
  cartScreen: { flex: 1, width: '100%', gap: 12, padding: 20, backgroundColor: '#F7FAFF' },
  cartHeader: { gap: 8, marginBottom: 6 },
  cartTitle: { width: '38%', height: 23, borderRadius: 7 },
  cartCaption: { width: '52%', height: 9 },
  cartCard: { flexDirection: 'row', gap: 14, paddingVertical: 13, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: '#E5E5EA' },
  cartThumb: { width: 76, height: 76, borderRadius: 12, backgroundColor: '#E8F0FC' },
  cartCopy: { flex: 1, justifyContent: 'center', gap: 9 },
  cartBrand: { width: '34%', height: 8 },
  cartName: { width: '72%', height: 12 },
  cartPrice: { width: '28%', height: 12 },
  cartSummary: { gap: 11, marginTop: 10, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
  cartTotal: { width: '32%', height: 19, alignSelf: 'flex-end' },
  cartButton: { height: 48, marginTop: 5, borderRadius: 14, backgroundColor: '#DDE9FA' },
  accountScreen: { flex: 1, gap: 16, padding: 20, backgroundColor: '#F7FAFF' },
  accountTitle: { width: '48%', height: 24, marginVertical: 10 },
  accountCard: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
  accountAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#E8F0FC' },
  accountRow: { width: '100%', height: 38, borderRadius: 10, backgroundColor: '#E8F0FC' },
  recordList: { gap: 12 },
});
