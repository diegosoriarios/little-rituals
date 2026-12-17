function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateValue(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

export function latestBirthDate(now = new Date()): Date {
  const date = new Date(now.getFullYear() - 18, now.getMonth(), now.getDate());
  date.setHours(0, 0, 0, 0);
  return date;
}

export function defaultBirthDate(now = new Date()): Date {
  const date = new Date(now.getFullYear() - 25, now.getMonth(), now.getDate());
  date.setHours(0, 0, 0, 0);
  return date;
}

export function isAdultBirthDate(date: Date, now = new Date()): boolean {
  return date.getTime() <= latestBirthDate(now).getTime();
}
