/** Takvim günü. Saat dilimi kayması olmaması için UTC öğlen kullanılır. */

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = parseISO(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toISO(date);
}

export function diffDays(from: string, to: string): number {
  const ms = parseISO(to).getTime() - parseISO(from).getTime();
  return Math.round(ms / 86_400_000);
}

export function eachDay(from: string, to: string): string[] {
  if (to < from) return [];
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** 0 = Pazar */
export function weekday(iso: string): number {
  return parseISO(iso).getUTCDay();
}

export function isSunday(iso: string): boolean {
  return weekday(iso) === 0;
}

export function formatTR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Haftanın Pazartesi günü. */
export function mondayOf(iso: string): string {
  const day = weekday(iso);
  const delta = day === 0 ? -6 : 1 - day;
  return addDays(iso, delta);
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function excelSerialToISO(serial: number): string {
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}
