import { useEffect, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { formatDateValue, parseDateValue } from '../lib/dates';
import { sanitizeDateText } from '../lib/validation';
import { Field } from './ui';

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
  placeholder = 'YYYY-MM-DD',
  containerStyle,
}: DateFieldProps) {
  const [text, setText] = useState(value ? formatDateValue(value) : '');

  useEffect(() => {
    if (!value) {
      return;
    }

    const formatted = formatDateValue(value);
    setText((current) => (current === formatted ? current : formatted));
  }, [value]);

  return (
    <Field
      accessibilityLabel={label}
      autoCapitalize="none"
      autoCorrect={false}
      containerStyle={containerStyle}
      hideLabel={hideLabel}
      keyboardType="numbers-and-punctuation"
      label={label}
      maxLength={10}
      onChangeText={(next) => {
        const sanitized = sanitizeDateText(next);
        setText(sanitized);
        onChange(parseDateValue(sanitized));
      }}
      placeholder={placeholder}
      value={text}
    />
  );
}
