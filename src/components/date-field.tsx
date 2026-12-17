import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { defaultBirthDate, formatDateValue, latestBirthDate } from '../lib/dates';
import { colors, fontSizes, radii, spacing } from '../theme';

const MIN_DATE = new Date(1900, 0, 1);

function dateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

interface DateFieldProps {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
}

export function DateField({ label, value, onChange }: DateFieldProps) {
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
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}: ${formatDateValue(value)}` : `${label}: select date`}
        onPress={openPicker}
        style={({ pressed }) => [styles.input, pressed && styles.inputPressed]}
      >
        <Text style={value ? styles.value : styles.placeholder}>
          {value ? formatDateValue(value) : 'Select date of birth'}
        </Text>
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
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowPicker(false)}
                  style={styles.sheetButton}
                >
                  <Text style={styles.sheetButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onChange(draft);
                    setShowPicker(false);
                  }}
                  style={styles.sheetButton}
                >
                  <Text style={[styles.sheetButtonText, styles.sheetButtonPrimary]}>Done</Text>
                </Pressable>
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
    marginBottom: spacing.md,
  },
  label: {
    color: colors.ink,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  inputPressed: {
    opacity: 0.82,
  },
  value: {
    color: colors.ink,
    fontSize: fontSizes.md,
  },
  placeholder: {
    color: colors.inkMuted,
    fontSize: fontSizes.md,
  },
  overlay: {
    backgroundColor: 'rgba(42, 33, 29, 0.4)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sheetTitle: {
    color: colors.ink,
    fontSize: fontSizes.lg,
    fontWeight: '700',
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  sheetButton: {
    alignItems: 'center',
    borderRadius: radii.pill,
    flex: 1,
    minHeight: 50,
    justifyContent: 'center',
  },
  sheetButtonText: {
    color: colors.inkMuted,
    fontSize: fontSizes.md,
    fontWeight: '700',
  },
  sheetButtonPrimary: {
    color: colors.accent,
  },
});
