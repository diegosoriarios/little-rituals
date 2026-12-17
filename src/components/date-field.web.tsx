import { useEffect, useState } from 'react';

import { formatDateValue, parseDateValue } from '../lib/dates';
import { sanitizeDateText } from '../lib/validation';
import { Field } from './ui';

interface DateFieldProps {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
}

export function DateField({ label, value, onChange }: DateFieldProps) {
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
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="numbers-and-punctuation"
      label={label}
      maxLength={10}
      onChangeText={(next) => {
        const sanitized = sanitizeDateText(next);
        setText(sanitized);
        onChange(parseDateValue(sanitized));
      }}
      placeholder="YYYY-MM-DD"
      value={text}
    />
  );
}
