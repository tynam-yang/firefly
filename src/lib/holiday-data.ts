// 中国法定节假日数据（节日当天日期）+ 倒计时工具
// 用于机器人「节日 / 放假 / 还有多久过节」等查询
// 数据覆盖 2025-2027，日期为农历节日对应的公历日期

export type Holiday = {
  name: string;
  date: string; // YYYY-MM-DD
};

// 节日当天（正月初一 / 八月十五 等）；清明、五一、国庆、元旦为公历固定日
export const HOLIDAYS: Holiday[] = [
  // 2025
  { name: '元旦', date: '2025-01-01' },
  { name: '春节', date: '2025-01-29' },
  { name: '清明节', date: '2025-04-04' },
  { name: '劳动节', date: '2025-05-01' },
  { name: '端午节', date: '2025-05-31' },
  { name: '中秋节', date: '2025-10-06' },
  { name: '国庆节', date: '2025-10-01' },
  // 2026
  { name: '元旦', date: '2026-01-01' },
  { name: '春节', date: '2026-02-17' },
  { name: '清明节', date: '2026-04-05' },
  { name: '劳动节', date: '2026-05-01' },
  { name: '端午节', date: '2026-06-19' },
  { name: '中秋节', date: '2026-09-25' },
  { name: '国庆节', date: '2026-10-01' },
  // 2027
  { name: '元旦', date: '2027-01-01' },
  { name: '春节', date: '2027-02-06' },
  { name: '清明节', date: '2027-04-05' },
  { name: '劳动节', date: '2027-05-01' },
  { name: '端午节', date: '2027-06-09' },
  { name: '中秋节', date: '2027-09-15' },
  { name: '国庆节', date: '2027-10-01' },
];

function dayStart(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 某天是否是节日当天，是则返回节日名 */
export function holidayOn(d: Date = new Date()): string | null {
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
  return HOLIDAYS.find((h) => h.date === key)?.name ?? null;
}

/** 距离下一个节日还有多少天（含今天：今天是节日则返回 0） */
export function nextHoliday(from: Date = new Date()): {
  name: string;
  date: string;
  days: number;
  isToday: boolean;
} | null {
  const today = dayStart(from);
  const upcoming = HOLIDAYS.map((h) => ({
    ...h,
    time: parseDate(h.date).getTime(),
  }))
    .filter((h) => h.time >= today.getTime())
    .sort((a, b) => a.time - b.time);

  if (upcoming.length === 0) return null;
  const first = upcoming[0];
  const days = Math.round((first.time - today.getTime()) / 86400000);
  return { name: first.name, date: first.date, days, isToday: days === 0 };
}

/** 今天是否休息（周末或节日当天） */
export function isDayOff(d: Date = new Date()): boolean {
  const day = d.getDay();
  return day === 0 || day === 6 || holidayOn(d) !== null;
}

/** 距离下一个周末（周六）还有几天，今天是周末则返回 0 */
export function daysUntilWeekend(d: Date = new Date()): number {
  const day = d.getDay(); // 0=周日 ... 6=周六
  if (day === 0 || day === 6) return 0;
  return 6 - day;
}

/** 按关键词找到下一个同名节日（如「春节」「国庆」），用于指定节日倒计时 */
export function nextHolidayByName(
  keyword: string,
  from: Date = new Date(),
): { name: string; date: string; days: number } | null {
  const today = dayStart(from).getTime();
  const match = HOLIDAYS.filter((h) => h.name.includes(keyword))
    .map((h) => ({ ...h, time: parseDate(h.date).getTime() }))
    .filter((h) => h.time >= today)
    .sort((a, b) => a.time - b.time);
  if (match.length === 0) return null;
  return {
    name: match[0].name,
    date: match[0].date,
    days: Math.round((match[0].time - today) / 86400000),
  };
}
