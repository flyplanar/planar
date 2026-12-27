import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glyph } from '@/components/flight/glyph';
import type { FlightPhoto } from '@/flights/photos';
import { spacing } from '@/theme/tokens';

/** Photos full screen, one per page; pinch to zoom on iOS. */
export function PhotoViewer({ photos, index, onClose, onDelete }: { photos: readonly FlightPhoto[]; index: number; onClose: () => void; onDelete: (photo: FlightPhoto) => void }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(index);
  const current = Math.min(page, photos.length - 1);
  const confirmDelete = () =>
    Alert.alert(t('memories.deleteTitle'), t('memories.deleteBody'), [
      { text: t('memories.cancel'), style: 'cancel' },
      { text: t('memories.delete'), style: 'destructive', onPress: () => onDelete(photos[current]!) },
    ]);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <FlatList
          data={photos}
          keyExtractor={({ file }) => file}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={({ nativeEvent }) => setPage(Math.round(nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index: i }) => (
            <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} style={{ width, height }}>
              <Image source={item.uri} contentFit="contain" style={{ width, height }} accessibilityLabel={t('memories.photo', { number: i + 1, total: photos.length })} />
            </ScrollView>
          )}
        />
        <View style={[styles.bar, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('memories.close')} hitSlop={8} style={styles.button}>
            <Glyph ios="xmark" fallback="✕" size={16} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.count}>{photos.length > 1 ? `${current + 1} / ${photos.length}` : ''}</Text>
          <Pressable onPress={confirmDelete} accessibilityRole="button" accessibilityLabel={t('memories.delete')} hitSlop={8} style={styles.button}>
            <Glyph ios="trash" fallback="⌫" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  bar: { position: 'absolute', left: spacing.lg, right: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(60, 60, 67, 0.72)' },
  count: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
