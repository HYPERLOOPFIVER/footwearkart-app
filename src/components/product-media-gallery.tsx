import { Image } from 'expo-image';
import { createElement, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Play } from 'lucide-react-native';
import { CatalogProductImage } from '@/components/catalog-skeleton';
import { LocalizedText as Text } from '@/components/localized-text';
import { Brand } from '@/constants/theme';
import { productImageSource, type Product } from '@/lib/catalog';

export function ProductMediaGallery({ product, height = 280, style }: { product: Product; height?: number; style?: object }) {
  const { width: viewportWidth } = useWindowDimensions();
  const [selected, setSelected] = useState(0);
  const media = [
    ...[product.image, ...product.images].filter((source, index, all) => source && all.indexOf(source) === index).slice(0, 5).map((source) => ({ kind: 'image' as const, source })),
    ...(product.video ? [{ kind: 'video' as const, source: product.video }] : []),
  ];
  const width = Math.max(260, Math.min(740, viewportWidth - 32));

  const openVideo = () => {
    if (product.video) void Linking.openURL(product.video).catch(() => undefined);
  };

  if (!media.length) return <View style={[styles.wrap, { height }, style]}><View style={styles.empty}><Text style={styles.emptyText}>{product.brand?.slice(0, 1) || 'F'}</Text></View></View>;

  return <View style={[styles.wrap, { height }, style]}>
    <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(event) => setSelected(Math.round(event.nativeEvent.contentOffset.x / width))}>
      {media.map((item, index) => <View key={`${item.kind}-${index}`} style={[styles.slide, { width, height }]}>
        {item.kind === 'image' ? (() => { const source = productImageSource(item.source); return source ? <CatalogProductImage source={source} style={styles.image} /> : <View style={styles.empty} />; })() : Platform.OS === 'web' ? (
          <View style={styles.videoFrame}>
            {createElement('video' as never, { src: item.source, controls: true, playsInline: true, preload: 'metadata', style: { width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#111' } } as never)}
          </View>
        ) : <Pressable accessibilityRole="button" accessibilityLabel="Play product video" onPress={openVideo} style={styles.videoPoster}>
          {productImageSource(product.image) ? <Image source={productImageSource(product.image)!} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : null}
          <View style={styles.playButton}><Play size={22} color="#FFFFFF" fill="#FFFFFF" /></View>
          <Text style={styles.videoLabel}>Play product video</Text>
        </Pressable>}
      </View>)}
    </ScrollView>
    {media.length > 1 ? <View style={styles.pagination}>
      {media.map((item, index) => <View key={`${item.kind}-dot-${index}`} style={[styles.dot, selected === index && styles.dotActive]} />)}
      <Text style={styles.mediaCount}>{selected + 1} / {media.length}</Text>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { width: '100%', overflow: 'hidden', borderRadius: Brand.radius.hero, backgroundColor: '#FFFFFF' },
  slide: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  image: { width: '100%', height: '100%' },
  empty: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7F7F5' },
  emptyText: { color: Brand.colors.secondary, fontSize: 34, fontWeight: '700' },
  videoFrame: { width: '100%', height: '100%', backgroundColor: '#111111' },
  videoPoster: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F4F2' },
  playButton: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 28, backgroundColor: Brand.colors.primary },
  videoLabel: { marginTop: 9, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', borderRadius: 999, color: '#FFFFFF', backgroundColor: 'rgba(16,27,90,0.78)', fontSize: 11, fontWeight: '700' },
  pagination: { position: 'absolute', right: 12, bottom: 12, left: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(16,27,90,0.3)' },
  dotActive: { width: 16, backgroundColor: Brand.colors.primary },
  mediaCount: { position: 'absolute', right: 0, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden', borderRadius: 999, color: '#FFFFFF', backgroundColor: 'rgba(16,27,90,0.68)', fontSize: 9, fontWeight: '800' },
});
