import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { Glyph } from '@/components/flight/glyph';
import { SheetSection } from '@/components/kit/flight-sheet';
import { AppText } from '@/components/ui';
import { saveFlightNote, type FlightRow } from '@/db/flights';
import { addFlightPhotos, deleteFlightPhoto, listFlightPhotos, MAX_PHOTOS, type FlightPhoto } from '@/flights/photos';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { PhotoViewer } from './photo-viewer';

const THUMBNAIL = 96;
/** The note is saved this long after the last key, and when leaving the flight. */
const SAVE_AFTER_MS = 1_200;
const MAX_NOTE = 4_000;

function Note({ flight }: { flight: FlightRow }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pending = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const save = useCallback(() => {
    if (!pending.current) return;
    const { text, timer } = pending.current;
    clearTimeout(timer);
    pending.current = null;
    void saveFlightNote(flight.id, text).catch(() => undefined);
  }, [flight.id]);
  useEffect(() => save, [save]);
  return (
    <TextInput
      testID="flight-note"
      defaultValue={flight.note ?? ''}
      onChangeText={(text) => {
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = { text, timer: setTimeout(save, SAVE_AFTER_MS) };
      }}
      onBlur={save}
      multiline
      scrollEnabled={false}
      maxLength={MAX_NOTE}
      placeholder={t('memories.notePlaceholder')}
      placeholderTextColor={colors.textMuted}
      accessibilityLabel={t('memories.note')}
      style={[styles.note, { color: colors.text }]}
    />
  );
}

/** What the user keeps of a trip: photos, which stay on this phone, and a note saved with the flight. */
export function MemoriesSection({ flight }: { flight: FlightRow }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [photos, setPhotos] = useState<FlightPhoto[]>([]);
  const [opened, setOpened] = useState<number | null>(null);
  const load = useCallback(() => listFlightPhotos(flight.id).then(setPhotos).catch(() => undefined), [flight.id]);
  useEffect(() => void load(), [load]);

  const add = () =>
    void addFlightPhotos(flight.id, MAX_PHOTOS - photos.length)
      .catch(() => Alert.alert(t('memories.addFailed')))
      .then(load);
  const remove = (photo: FlightPhoto) => {
    if (photos.length === 1) setOpened(null);
    void deleteFlightPhoto(photo.file).catch(() => undefined).then(load);
  };

  return (
    <SheetSection title={t('memories.section')} footer={photos.length ? t('memories.photosStay') : undefined} inset={spacing.lg}>
      <ScrollView key="photos" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {photos.map((photo, index) => (
          <Pressable
            key={photo.file}
            onPress={() => setOpened(index)}
            accessibilityRole="imagebutton"
            accessibilityLabel={t('memories.photo', { number: index + 1, total: photos.length })}
            style={({ pressed }) => (pressed ? styles.pressed : undefined)}
          >
            <Image source={photo.uri} recyclingKey={photo.file} contentFit="cover" style={[styles.thumbnail, { backgroundColor: colors.surfaceMuted }]} />
          </Pressable>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <Pressable
            // The wide button and the tile are two views: one does not take the size of the other.
            key={photos.length ? 'add-tile' : 'add-wide'}
            testID="add-photos"
            onPress={add}
            accessibilityRole="button"
            accessibilityLabel={t('memories.add')}
            style={({ pressed }) => [photos.length ? styles.thumbnail : styles.addAlone, styles.add, { backgroundColor: colors.surfaceMuted }, pressed && styles.pressed]}
          >
            <Glyph ios="photo.badge.plus" fallback="+" size={24} color={colors.accent} weight="regular" />
            {photos.length ? null : <AppText style={{ color: colors.accent }}>{t('memories.add')}</AppText>}
          </Pressable>
        ) : null}
      </ScrollView>
      <Note key="note" flight={flight} />
      {opened !== null && photos.length ? (
        <PhotoViewer key="viewer" photos={photos} index={Math.min(opened, photos.length - 1)} onClose={() => setOpened(null)} onDelete={remove} />
      ) : null}
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  strip: { gap: spacing.sm, padding: spacing.md, flexGrow: 1 },
  thumbnail: { width: THUMBNAIL, height: THUMBNAIL, borderRadius: radius.md, borderCurve: 'continuous' },
  add: { alignItems: 'center', justifyContent: 'center' },
  addAlone: { flex: 1, height: 56, flexDirection: 'row', gap: spacing.sm, borderRadius: radius.md, borderCurve: 'continuous' },
  note: { fontSize: 17, lineHeight: 23, minHeight: 80, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, textAlignVertical: 'top' },
  pressed: { opacity: 0.7 },
});
