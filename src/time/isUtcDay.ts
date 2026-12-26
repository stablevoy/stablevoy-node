const DAY = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

/** Whether the text is a day of the calendar written YYYY-MM-DD: 2026-02-31 is none, though Date reads it as 3 March. */
export function isUtcDay(text: string): boolean {
  if (!DAY.test(text)) return false;
  const start = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(start.getTime()) && start.toISOString().startsWith(text);
}
