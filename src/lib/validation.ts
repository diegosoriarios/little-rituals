export const INVITE_CODE_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeInviteCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^0-9A-F]/g, '')
    .slice(0, INVITE_CODE_LENGTH);
}

export function isValidInviteCode(value: string): boolean {
  return /^[0-9A-F]{8}$/.test(value);
}

export function sanitizeDigits(value: string, maxLength = 10): string {
  return value.replace(/\D/g, '').slice(0, maxLength);
}

export function sanitizeDateText(value: string): string {
  return value.replace(/[^\d-]/g, '').slice(0, 10);
}

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}
