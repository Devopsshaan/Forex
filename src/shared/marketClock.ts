/**
 * FOREX EMPIRE — Globally Distributed IANA Market Clock, Session & Instrument Calendar Engine.
 *
 * CRITICAL INVARIANTS:
 * - Zero hardcoded user location (auto-detects OS/browser timezone via Intl.DateTimeFormat).
 * - Zero fixed UTC offsets in session calculations (every market uses its true IANA timezone).
 * - Financial-centre schedules are strictly decoupled from the user's viewing timezone.
 * - Decentralized Spot FX sessions are modeled separately from regulated exchange calendars (COMEX GC, NYSE/NASDAQ).
 */

export type MarketCenterId = 'sydney' | 'tokyo' | 'london' | 'new_york';
export type CalendarType = 'SPOT_FOREX' | 'SPOT_XAUUSD_BROKER' | 'COMEX_GC_FUTURES' | 'US_EQUITIES';

export interface MarketCenterDef {
  id: MarketCenterId;
  name: string;
  country: string;
  code: string;
  sessionGroup: 'ASIAN' | 'LONDON' | 'NEW YORK';
  regionLabel: 'SYDNEY' | 'TOKYO' | 'EUROPEAN' | 'NORTH AMERICA';
  currencies: string[];
  timeZone: string; // Authentic IANA timezone identifier
  openLocalHour: number;
  openLocalMinute: number;
  closeLocalHour: number;
  closeLocalMinute: number;
  killZoneLocalOpenHour: number;
  killZoneLocalCloseHour: number;
  liquidityNote: string;
}

export const MARKET_CENTERS: MarketCenterDef[] = [
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australia',
    code: 'AU',
    sessionGroup: 'ASIAN',
    regionLabel: 'SYDNEY',
    currencies: ['AUD', 'NZD', 'JPY'],
    timeZone: 'Australia/Sydney',
    openLocalHour: 8,
    openLocalMinute: 0,
    closeLocalHour: 17,
    closeLocalMinute: 0,
    killZoneLocalOpenHour: 8,
    killZoneLocalCloseHour: 10,
    liquidityNote: 'Opens the Asian trading block; primary liquidity in AUD & NZD pairs.',
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    code: 'JP',
    sessionGroup: 'ASIAN',
    regionLabel: 'TOKYO',
    currencies: ['AUD', 'NZD', 'JPY'],
    timeZone: 'Asia/Tokyo',
    openLocalHour: 9,
    openLocalMinute: 0,
    closeLocalHour: 18,
    closeLocalMinute: 0,
    killZoneLocalOpenHour: 9,
    killZoneLocalCloseHour: 11,
    liquidityNote: 'Core Asian liquidity window (Japan does not observe DST).',
  },
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom / Europe',
    code: 'UK',
    sessionGroup: 'LONDON',
    regionLabel: 'EUROPEAN',
    currencies: ['EUR', 'GBP', 'CHF'],
    timeZone: 'Europe/London',
    openLocalHour: 8,
    openLocalMinute: 0,
    closeLocalHour: 17,
    closeLocalMinute: 0,
    killZoneLocalOpenHour: 8,
    killZoneLocalCloseHour: 11,
    liquidityNote: 'Deepest global Spot FX liquidity block (auto-shifts BST / GMT).',
  },
  {
    id: 'new_york',
    name: 'New York',
    country: 'United States / Canada',
    code: 'US',
    sessionGroup: 'NEW YORK',
    regionLabel: 'NORTH AMERICA',
    currencies: ['USD', 'CAD'],
    timeZone: 'America/New_York',
    openLocalHour: 8,
    openLocalMinute: 0,
    closeLocalHour: 17,
    closeLocalMinute: 0,
    killZoneLocalOpenHour: 8,
    killZoneLocalCloseHour: 11,
    liquidityNote: 'North America session; peak USD, CAD & Gold volatility (auto-shifts EDT / EST).',
  },
];

export const COMMON_TIMEZONES: Array<{ id: string; label: string }> = [
  { id: 'UTC', label: 'UTC (Universal Coordinated)' },
  { id: 'Europe/London', label: 'London (Europe/London)' },
  { id: 'Europe/Berlin', label: 'Berlin / Frankfurt (Europe/Berlin)' },
  { id: 'Europe/Zurich', label: 'Zurich (Europe/Zurich)' },
  { id: 'Asia/Dubai', label: 'Dubai (Asia/Dubai)' },
  { id: 'Asia/Kolkata', label: 'Kolkata (Asia/Kolkata)' },
  { id: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)' },
  { id: 'Asia/Tokyo', label: 'Tokyo (Asia/Tokyo)' },
  { id: 'Australia/Sydney', label: 'Sydney (Australia/Sydney)' },
  { id: 'America/New_York', label: 'New York (America/New_York)' },
  { id: 'America/Chicago', label: 'Chicago (America/Chicago)' },
  { id: 'America/Los_Angeles', label: 'Los Angeles (America/Los_Angeles)' },
  { id: 'America/Toronto', label: 'Toronto (America/Toronto)' },
];

const _zonedPartsFormatters = new Map<string, Intl.DateTimeFormat>();
const _shortOffsetFormatters = new Map<string, Intl.DateTimeFormat>();
const _validTzCache = new Map<string, boolean>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = _zonedPartsFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hour12: false,
      timeZoneName: 'short',
    });
    _zonedPartsFormatters.set(timeZone, fmt);
  }
  return fmt;
}

function getOffsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = _shortOffsetFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    });
    _shortOffsetFormatters.set(timeZone, fmt);
  }
  return fmt;
}

export function detectSystemTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidIanaTimeZone(tz)) return tz;
  } catch {
    // Fallback below
  }
  return 'UTC';
}

export function isValidIanaTimeZone(tz: string): boolean {
  const cached = _validTzCache.get(tz);
  if (cached !== undefined) return cached;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    _validTzCache.set(tz, true);
    return true;
  } catch {
    _validTzCache.set(tz, false);
    return false;
  }
}

export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  weekday: string; // Sun..Sat
  weekdayIndex: number; // 0=Sun..6=Sat
  zoneAbbr: string;
  offsetMinutes: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = getPartsFormatter(safeTz).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = get('weekday');
  const hourRaw = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: hourRaw % 24,
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday,
    weekdayIndex: WEEKDAY_MAP[weekday] ?? 0,
    zoneAbbr: get('timeZoneName') || safeTz,
    offsetMinutes: getUtcOffsetMinutes(date, safeTz),
  };
}

export function getUtcOffsetMinutes(date: Date, timeZone: string): number {
  try {
    const parts = getOffsetFormatter(timeZone).formatToParts(date);
    const val = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    if (val === 'GMT' || val === 'UTC') return 0;
    const m = val.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    if (!m) return 0;
    const sign = m[1] === '-' ? -1 : 1;
    return sign * (Number(m[2]) * 60 + Number(m[3] ?? '0'));
  } catch {
    return 0;
  }
}

export function formatOffsetLabel(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = Math.floor(abs / 60);
  const mm = abs % 60;
  return `UTC${sign}${hh}${mm > 0 ? `:${String(mm).padStart(2, '0')}` : ''}`;
}

export function isZoneInDst(date: Date, timeZone: string): boolean {
  const year = date.getUTCFullYear();
  const jan = getUtcOffsetMinutes(new Date(Date.UTC(year, 0, 15, 12, 0, 0)), timeZone);
  const jul = getUtcOffsetMinutes(new Date(Date.UTC(year, 6, 15, 12, 0, 0)), timeZone);
  if (jan === jul) return false;
  return getUtcOffsetMinutes(date, timeZone) > Math.min(jan, jul);
}

export function formatClock(date: Date, timeZone: string, use24h = true, withSeconds = true): string {
  return new Intl.DateTimeFormat(use24h ? 'en-GB' : 'en-US', {
    timeZone: isValidIanaTimeZone(timeZone) ? timeZone : 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hour12: !use24h,
  }).format(date);
}

export function formatDateShort(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: isValidIanaTimeZone(timeZone) ? timeZone : 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCountdownMs(deltaMs: number): string {
  const totalSec = Math.max(0, Math.floor(deltaMs / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

/**
 * Checks whether a financial centre is open strictly from its OWN local IANA calendar.
 */
export function isMarketCenterOpenAt(center: MarketCenterDef, date: Date): boolean {
  const p = getZonedParts(date, center.timeZone);
  if (p.weekdayIndex === 0 || p.weekdayIndex === 6) return false;
  const minNow = p.hour * 60 + p.minute;
  const openMin = center.openLocalHour * 60 + center.openLocalMinute;
  const closeMin = center.closeLocalHour * 60 + center.closeLocalMinute;
  return minNow >= openMin && minNow < closeMin;
}

export function isKillZoneActiveAt(center: MarketCenterDef, date: Date): boolean {
  const p = getZonedParts(date, center.timeZone);
  if (p.weekdayIndex === 0 || p.weekdayIndex === 6) return false;
  const minNow = p.hour * 60 + p.minute;
  return minNow >= center.killZoneLocalOpenHour * 60 && minNow < center.killZoneLocalCloseHour * 60;
}

/**
 * Finds the exact next UTC Date when a market centre changes open/closed state (DST & weekend safe).
 * Searches forward in 15-minute increments up to 8 days, then refines to the exact minute.
 */
export function findNextMarketCenterTransition(
  center: MarketCenterDef,
  fromDate: Date,
  targetState: boolean
): Date {
  const startMs = Math.floor(fromDate.getTime() / 60000) * 60000;
  const maxSteps = 8 * 24 * 4; // 8 days in 15-min steps
  let coarseHit: number | null = null;
  for (let step = 1; step <= maxSteps; step++) {
    const t = startMs + step * 15 * 60000;
    if (isMarketCenterOpenAt(center, new Date(t)) === targetState) {
      coarseHit = t;
      break;
    }
  }
  if (coarseHit === null) return new Date(startMs + 86400000);
  // Refine to exact minute boundary
  let exact = coarseHit;
  for (let back = 1; back <= 15; back++) {
    const t = coarseHit - back * 60000;
    if (t <= fromDate.getTime()) break;
    if (isMarketCenterOpenAt(center, new Date(t)) === targetState) {
      exact = t;
    } else {
      break;
    }
  }
  return new Date(exact);
}

/**
 * Computes the UTC open/close timestamps for a market centre's session on the reference UTC date.
 * Fully DST-aware — uses zero fixed UTC offsets.
 */
export function getCenterUtcWindowForDay(
  center: MarketCenterDef,
  refDate: Date
): { openUtc: Date; closeUtc: Date; openUtcMin: number; closeUtcMin: number } {
  // Derive today's UTC offset for the centre at noon UTC (handles standard vs DST days cleanly)
  const sampleUtcNoon = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate(), 12, 0, 0));
  const offsetMin = getUtcOffsetMinutes(sampleUtcNoon, center.timeZone);
  const openLocalMin = center.openLocalHour * 60 + center.openLocalMinute;
  const closeLocalMin = center.closeLocalHour * 60 + center.closeLocalMinute;
  const openUtcMin = ((openLocalMin - offsetMin) % 1440 + 1440) % 1440;
  const closeUtcMin = ((closeLocalMin - offsetMin) % 1440 + 1440) % 1440;
  const baseDayMs = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate(), 0, 0, 0);
  return {
    openUtc: new Date(baseDayMs + openUtcMin * 60000),
    closeUtc: new Date(baseDayMs + closeUtcMin * 60000),
    openUtcMin,
    closeUtcMin,
  };
}

export interface MarketCenterSnapshot {
  center: MarketCenterDef;
  isOpen: boolean;
  killZoneActive: boolean;
  isDst: boolean;
  localParts: ZonedDateParts;
  offsetLabel: string;
  nextTransitionAt: Date;
  countdownMs: number;
  countdownFormatted: string;
  openInUserTz: string;
  closeInUserTz: string;
  openUtcMin: number;
  closeUtcMin: number;
}

export function getMarketCenterSnapshots(now: Date, userTz: string, use24h = true): MarketCenterSnapshot[] {
  return MARKET_CENTERS.map((center) => {
    const isOpen = isMarketCenterOpenAt(center, now);
    const killZoneActive = isKillZoneActiveAt(center, now);
    const isDst = isZoneInDst(now, center.timeZone);
    const localParts = getZonedParts(now, center.timeZone);
    const nextTransitionAt = findNextMarketCenterTransition(center, now, !isOpen);
    const countdownMs = Math.max(0, nextTransitionAt.getTime() - now.getTime());
    const win = getCenterUtcWindowForDay(center, now);
    return {
      center,
      isOpen,
      killZoneActive,
      isDst,
      localParts,
      offsetLabel: formatOffsetLabel(localParts.offsetMinutes),
      nextTransitionAt,
      countdownMs,
      countdownFormatted: formatCountdownMs(countdownMs),
      openInUserTz: formatClock(win.openUtc, userTz, use24h, false),
      closeInUserTz: formatClock(win.closeUtc, userTz, use24h, false),
      openUtcMin: win.openUtcMin,
      closeUtcMin: win.closeUtcMin,
    };
  });
}

// ── Instrument Trading Calendars (Separate from Decentralized FX Sessions!) ──

/** Computes US Easter Sunday via Meeus/Jones/Butcher algorithm (for Good Friday holiday check). */
function getEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const delta = (weekday - firstDow + 7) % 7;
  return 1 + delta + (n - 1) * 7;
}

function lastWeekdayOfMonth(year: number, month: number, weekday: number): number {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDow = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  const delta = (lastDow - weekday + 7) % 7;
  return lastDay - delta;
}

function observeFixedHoliday(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dow = d.getUTCDay();
  if (dow === 6) d.setUTCDate(day - 1); // Sat -> Fri observed
  if (dow === 0) d.setUTCDate(day + 1); // Sun -> Mon observed
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function getUsExchangeHolidays(year: number): Map<string, string> {
  const map = new Map<string, string>();
  map.set(observeFixedHoliday(year, 1, 1), "New Year's Day");
  map.set(ymd(year, 1, nthWeekdayOfMonth(year, 1, 1, 3)), 'Martin Luther King Jr. Day');
  map.set(ymd(year, 2, nthWeekdayOfMonth(year, 2, 1, 3)), "Presidents' Day");
  const easter = getEasterSunday(year);
  const gf = new Date(Date.UTC(year, easter.month - 1, easter.day - 2));
  map.set(ymd(gf.getUTCFullYear(), gf.getUTCMonth() + 1, gf.getUTCDate()), 'Good Friday');
  map.set(ymd(year, 5, lastWeekdayOfMonth(year, 5, 1)), 'Memorial Day');
  map.set(observeFixedHoliday(year, 6, 19), 'Juneteenth National Independence Day');
  map.set(observeFixedHoliday(year, 7, 4), 'Independence Day');
  map.set(ymd(year, 9, nthWeekdayOfMonth(year, 9, 1, 1)), 'Labor Day');
  map.set(ymd(year, 11, nthWeekdayOfMonth(year, 11, 4, 4)), 'Thanksgiving Day');
  map.set(observeFixedHoliday(year, 12, 25), 'Christmas Day');
  return map;
}

export function getUsExchangeEarlyCloses(year: number): Map<string, string> {
  const map = new Map<string, string>();
  const tgDay = nthWeekdayOfMonth(year, 11, 4, 4);
  map.set(ymd(year, 11, tgDay + 1), 'Day after Thanksgiving (Early Close 13:00 ET)');
  if (new Date(Date.UTC(year, 11, 24)).getUTCDay() >= 1 && new Date(Date.UTC(year, 11, 24)).getUTCDay() <= 5) {
    map.set(ymd(year, 12, 24), 'Christmas Eve (Early Close 13:00 ET)');
  }
  if (new Date(Date.UTC(year, 6, 3)).getUTCDay() >= 1 && new Date(Date.UTC(year, 6, 3)).getUTCDay() <= 5) {
    map.set(ymd(year, 7, 3), 'Day before Independence Day (Early Close 13:00 ET)');
  }
  return map;
}

export interface InstrumentAvailability {
  symbol: string;
  calendarType: CalendarType;
  exchangeLabel: string;
  state: 'OPEN' | 'MAINTENANCE_BREAK' | 'WEEKEND_CLOSED' | 'HOLIDAY_CLOSED' | 'EARLY_CLOSE_ACTIVE' | 'AFTER_HOURS_CLOSED';
  isTradable: boolean;
  reason: string;
  dailyBreakNote: string;
  calendarNote: string;
  nextOpenIso: string | null;
}

export function getInstrumentCalendarType(symbol: string, assetClass: string): CalendarType {
  const upper = symbol.toUpperCase();
  if (upper === 'XAUUSD' || assetClass === 'METAL') return 'COMEX_GC_FUTURES'; // Active data feed uses GC=F proxy
  if (assetClass === 'FOREX') return 'SPOT_FOREX';
  return 'US_EQUITIES';
}

export function evaluateInstrumentAvailability(
  symbol: string,
  assetClass: string,
  date: Date,
  explicitCalendar?: CalendarType
): InstrumentAvailability {
  const cal = explicitCalendar ?? getInstrumentCalendarType(symbol, assetClass);
  const ny = getZonedParts(date, 'America/New_York');
  const todayKey = ymd(ny.year, ny.month, ny.day);
  const minNow = ny.hour * 60 + ny.minute;
  const holidays = getUsExchangeHolidays(ny.year);
  const earlyCloses = getUsExchangeEarlyCloses(ny.year);

  if (cal === 'SPOT_FOREX') {
    const isFxHoliday =
      (ny.month === 12 && ny.day === 25) || (ny.month === 1 && ny.day === 1);
    const isWeekendClosed =
      ny.weekdayIndex === 6 ||
      (ny.weekdayIndex === 5 && ny.hour >= 17) ||
      (ny.weekdayIndex === 0 && ny.hour < 17);

    if (isFxHoliday) {
      return {
        symbol,
        calendarType: cal,
        exchangeLabel: 'Decentralized OTC Spot FX (24/5)',
        state: 'HOLIDAY_CLOSED',
        isTradable: false,
        reason: 'Global bank holiday closure (minimal/zero LP quoting).',
        dailyBreakNote: 'No formal exchange halt; rollover settles at 17:00 America/New_York.',
        calendarNote: 'Spot FX is decentralized — liquidity sessions are distinct from exchange trading hours.',
        nextOpenIso: null,
      };
    }
    if (isWeekendClosed) {
      return {
        symbol,
        calendarType: cal,
        exchangeLabel: 'Decentralized OTC Spot FX (24/5)',
        state: 'WEEKEND_CLOSED',
        isTradable: false,
        reason: 'Weekend closure (reopens Sun 17:00 America/New_York).',
        dailyBreakNote: 'No formal exchange halt; rollover settles at 17:00 America/New_York.',
        calendarNote: 'Spot FX is decentralized — liquidity sessions are distinct from exchange trading hours.',
        nextOpenIso: null,
      };
    }
    return {
      symbol,
      calendarType: cal,
      exchangeLabel: 'Decentralized OTC Spot FX (24/5)',
      state: 'OPEN',
      isTradable: true,
      reason: 'Open 24/5 continuous OTC interbank market (Sun 17:00 – Fri 17:00 ET).',
      dailyBreakNote: 'No formal exchange halt; rollover spreads widen near 17:00 America/New_York.',
      calendarNote: 'Spot FX is decentralized — liquidity sessions are distinct from exchange trading hours.',
      nextOpenIso: null,
    };
  }

  if (cal === 'COMEX_GC_FUTURES' || cal === 'SPOT_XAUUSD_BROKER') {
    const isFutures = cal === 'COMEX_GC_FUTURES';
    const label = isFutures ? 'COMEX Gold Futures (GC=F Proxy)' : 'Spot XAUUSD (Broker-Configurable)';
    const holidayName = holidays.get(todayKey);
    if (holidayName && (ny.month === 12 && ny.day === 25 || ny.month === 1 && ny.day === 1 || holidayName === 'Good Friday')) {
      return {
        symbol,
        calendarType: cal,
        exchangeLabel: label,
        state: 'HOLIDAY_CLOSED',
        isTradable: false,
        reason: `Exchange holiday closure: ${holidayName}.`,
        dailyBreakNote: 'Daily maintenance break: 17:00–18:00 America/New_York (Mon–Thu).',
        calendarNote: isFutures ? 'CME Globex Metals exchange schedule (distinct from OTC FX).' : 'Verify broker-specific XAUUSD schedule.',
        nextOpenIso: null,
      };
    }
    const isWeekendClosed =
      ny.weekdayIndex === 6 ||
      (ny.weekdayIndex === 5 && ny.hour >= 17) ||
      (ny.weekdayIndex === 0 && ny.hour < 18);
    if (isWeekendClosed) {
      return {
        symbol,
        calendarType: cal,
        exchangeLabel: label,
        state: 'WEEKEND_CLOSED',
        isTradable: false,
        reason: 'Weekend closure (reopens Sun 18:00 America/New_York).',
        dailyBreakNote: 'Daily maintenance break: 17:00–18:00 America/New_York (Mon–Thu).',
        calendarNote: isFutures ? 'CME Globex Metals exchange schedule (distinct from OTC FX).' : 'Verify broker-specific XAUUSD schedule.',
        nextOpenIso: null,
      };
    }
    if (ny.weekdayIndex >= 1 && ny.weekdayIndex <= 4 && ny.hour === 17) {
      return {
        symbol,
        calendarType: cal,
        exchangeLabel: label,
        state: 'MAINTENANCE_BREAK',
        isTradable: false,
        reason: 'Daily settlement & maintenance halt (17:00–18:00 America/New_York).',
        dailyBreakNote: 'Daily maintenance break: 17:00–18:00 America/New_York (Mon–Thu).',
        calendarNote: isFutures ? 'CME Globex Metals exchange schedule (distinct from OTC FX).' : 'Verify broker-specific XAUUSD schedule.',
        nextOpenIso: null,
      };
    }
    return {
      symbol,
      calendarType: cal,
      exchangeLabel: label,
      state: 'OPEN',
      isTradable: true,
      reason: 'Regular session active (Sun 18:00 – Fri 17:00 ET, daily 17:00–18:00 ET break).',
      dailyBreakNote: 'Daily maintenance break: 17:00–18:00 America/New_York (Mon–Thu).',
      calendarNote: isFutures ? 'CME Globex Metals exchange schedule (distinct from OTC FX).' : 'Verify broker-specific XAUUSD schedule.',
      nextOpenIso: null,
    };
  }

  // US Equities (NYSE/NASDAQ Regular Trading Hours: 09:30–16:00 ET)
  const holidayName = holidays.get(todayKey);
  if (holidayName) {
    return {
      symbol,
      calendarType: cal,
      exchangeLabel: 'US Equities (NYSE / NASDAQ)',
      state: 'HOLIDAY_CLOSED',
      isTradable: false,
      reason: `Exchange holiday closure: ${holidayName}.`,
      dailyBreakNote: 'Regular session: 09:30–16:00 America/New_York (Mon–Fri).',
      calendarNote: 'Regulated exchange calendar — excludes pre-market and after-hours venues.',
      nextOpenIso: null,
    };
  }
  if (ny.weekdayIndex === 0 || ny.weekdayIndex === 6) {
    return {
      symbol,
      calendarType: cal,
      exchangeLabel: 'US Equities (NYSE / NASDAQ)',
      state: 'WEEKEND_CLOSED',
      isTradable: false,
      reason: 'Weekend exchange closure.',
      dailyBreakNote: 'Regular session: 09:30–16:00 America/New_York (Mon–Fri).',
      calendarNote: 'Regulated exchange calendar — excludes pre-market and after-hours venues.',
      nextOpenIso: null,
    };
  }
  const earlyCloseNote = earlyCloses.get(todayKey);
  const closeMin = earlyCloseNote ? 13 * 60 : 16 * 60;
  if (minNow >= 9 * 60 + 30 && minNow < closeMin) {
    return {
      symbol,
      calendarType: cal,
      exchangeLabel: 'US Equities (NYSE / NASDAQ)',
      state: earlyCloseNote ? 'EARLY_CLOSE_ACTIVE' : 'OPEN',
      isTradable: true,
      reason: earlyCloseNote ?? 'Regular session open (09:30–16:00 America/New_York).',
      dailyBreakNote: 'Regular session: 09:30–16:00 America/New_York (Mon–Fri).',
      calendarNote: 'Regulated exchange calendar — excludes pre-market and after-hours venues.',
      nextOpenIso: null,
    };
  }
  return {
    symbol,
    calendarType: cal,
    exchangeLabel: 'US Equities (NYSE / NASDAQ)',
    state: 'AFTER_HOURS_CLOSED',
    isTradable: false,
    reason: 'Outside regular trading hours (09:30–16:00 America/New_York).',
    dailyBreakNote: 'Regular session: 09:30–16:00 America/New_York (Mon–Fri).',
    calendarNote: 'Regulated exchange calendar — excludes pre-market and after-hours venues.',
    nextOpenIso: null,
  };
}

/**
 * Classifies a historical UTC bar timestamp into active financial centres (strictly DST-aware).
 */
export function classifyBarSessions(epochSec: number): Array<'Sydney' | 'Tokyo' | 'London' | 'New York' | 'London/NY Overlap'> {
  const d = new Date(epochSec * 1000);
  const out: Array<'Sydney' | 'Tokyo' | 'London' | 'New York' | 'London/NY Overlap'> = [];
  const sOpen = isMarketCenterOpenAt(MARKET_CENTERS[0], d);
  const tOpen = isMarketCenterOpenAt(MARKET_CENTERS[1], d);
  const lOpen = isMarketCenterOpenAt(MARKET_CENTERS[2], d);
  const nOpen = isMarketCenterOpenAt(MARKET_CENTERS[3], d);
  if (sOpen) out.push('Sydney');
  if (tOpen) out.push('Tokyo');
  if (lOpen) out.push('London');
  if (nOpen) out.push('New York');
  if (lOpen && nOpen) out.push('London/NY Overlap');
  return out;
}
