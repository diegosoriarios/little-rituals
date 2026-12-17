import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { defaultBirthDate, formatDateValue, latestBirthDate } from '../lib/dates';
import { colors, fonts, lips, radii, spacing } from '../theme';
import { Button, PopSurface } from './ui';

const MIN_DATE = new Date(1900, 0, 1);

function dateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

interface DateFieldProps {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  hideLabel?: boolean;
  placeholder?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

export function DateField({
  label,
  value,
  onChange,
  hideLabel = false,
  placeholder = 'Select date of birth',
  containerStyle,
}: DateFieldProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [draft, setDraft] = useState<Date>(defaultBirthDate());
  const maximumDate = latestBirthDate();

  const openPicker = () => {
    const initial = dateOnly(value ?? defaultBirthDate());
    setDraft(initial);

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initial,
        mode: 'date',
        minimumDate: MIN_DATE,
        maximumDate,
        onChange: (event, selected) => {
          if (event.type === 'set' && selected) {
            onChange(dateOnly(selected));
          }
        },
      });
      return;
    }

    setShowPicker(true);
  };

  return (
    <View style={[styles.field, containerStyle]}>
      {!hideLabel ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}: ${formatDateValue(value)}` : `${label}: select date`}
        onPress={openPicker}
      >
        {({ pressed }) => (
          <PopSurface
            lip={lips.input}
            pressed={pressed}
            radius={radii.md}
            innerStyle={styles.input}
          >
            <Text style={value ? styles.value : styles.placeholder}>
              {value ? formatDateValue(value) : placeholder}
            </Text>
          </PopSurface>
        )}
      </Pressable>

      {Platform.OS === 'ios' ? (
        <Modal
          animationType="slide"
          onRequestClose={() => setShowPicker(false)}
          transparent
          visible={showPicker}
        >
          <View style={styles.overlay}>
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <DateTimePicker
                display="spinner"
                maximumDate={maximumDate}
                minimumDate={MIN_DATE}
                mode="date"
                onChange={(_event, selected) => {
                  if (selected) {
                    setDraft(dateOnly(selected));
                  }
                }}
                themeVariant="light"
                value={draft}
              />
              <View style={styles.sheetActions}>
                <Button
                  label="Cancel"
                  onPress={() => setShowPicker(false)}
                  style={styles.sheetButton}
                  tone="secondary"
                />
                <Button
                  label="Done"
                  onPress={() => {
                    onChange(draft);
                    setShowPicker(false);
                  }}
                  style={styles.sheetButton}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 14,
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.bodyExtra,
    fontSize: 12,
    letterSpacing: 0.1,
    marginBottom: 6,
    marginLeft: 2,
  },
  input: {
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  value: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
  placeholder: {
    color: colors.inkMuted,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
  overlay: {
    backgroundColor: 'rgba(26, 22, 21, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderColor: colors.ink,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    borderTopWidth: 2.5,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sheetTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  sheetButton: {
    flex: 1,
  },
});
