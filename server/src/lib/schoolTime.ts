/** The school works on Moscow time: class start minutes (startMin) are Moscow wall-clock. */
export const SCHOOL_TZ = 'Europe/Moscow';

/** "Now" in school time: the calendar day (as a UTC midnight, like ClassBooking.date), weekday 0=Mon, minutes. */
export function schoolNow(at: Date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: SCHOOL_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const day = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  return { day, weekday: (day.getUTCDay() + 6) % 7, minutes: +parts.hour * 60 + +parts.minute };
}

export type BookingLike = {
  kind: string;
  weekday: number | null;
  date: Date | null;
  startMin: number;
  durationMin: number;
  skipDates?: Date[];
};

/** A booking on one date (trial, or a lesson moved to a single date) rather than weekly. */
export const isDated = (kind: string) => kind !== 'REGULAR';

/** A weekly lesson that does not happen on `day` (moved to another date). */
export const isSkipped = (b: { skipDates?: Date[] | null }, day: Date) =>
  (b.skipDates ?? []).some((d) => d.getTime() === day.getTime());

/** Does the booking take place on this school date? */
export function occursOn(b: BookingLike, day: Date): boolean {
  if (isDated(b.kind)) return b.date != null && b.date.getTime() === day.getTime();
  return b.weekday === (day.getUTCDay() + 6) % 7 && !isSkipped(b, day);
}

/** Next start of a booking that has not ended yet (today's finished class rolls to next week). */
export function nextStart(b: BookingLike, now = schoolNow()): Date | null {
  const endedToday = (d: Date) => d.getTime() === now.day.getTime() && b.startMin + b.durationMin <= now.minutes;
  if (isDated(b.kind)) {
    if (!b.date || b.date < now.day || endedToday(b.date)) return null;
    return b.date;
  }
  if (b.weekday == null) return null;
  const d = new Date(now.day);
  d.setUTCDate(d.getUTCDate() + ((b.weekday - now.weekday + 7) % 7));
  if (endedToday(d)) d.setUTCDate(d.getUTCDate() + 7);
  for (let i = 0; i < 12 && isSkipped(b, d); i++) d.setUTCDate(d.getUTCDate() + 7); // moved this week
  return d;
}

/** The real instant of a school wall-clock time: `day` (UTC midnight of the school date) + minutes. */
export function schoolInstant(day: Date, minutes: number): Date {
  const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, minutes);
  const wall = schoolNow(new Date(guess));
  const wallMs = wall.day.getTime() + wall.minutes * 60_000;
  return new Date(guess - (wallMs - guess));
}

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtMin = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
/** «среда, 24 декабря» for a school date (UTC midnight). */
export const fmtDay = (d: Date) => `${WEEKDAYS[(d.getUTCDay() + 6) % 7]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
