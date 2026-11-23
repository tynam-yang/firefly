// 上班时间检查工具

const DEFAULT_CONFIG = {
  workStart: 8.5, // 8:30
  workEnd: 17.5, // 17:30
  workDays: [1, 2, 3, 4, 5], // 周一到周五
};

function parseHour(value: string | undefined, fallback: number): number {
  const n = parseFloat(value ?? '');
  return Number.isFinite(n) ? n : fallback;
}

function getConfig() {
  const days = process.env.WORK_DAYS?.split(',')
    .map((d) => parseInt(d.trim(), 10))
    .filter((d) => !Number.isNaN(d));
  return {
    workStart: parseHour(process.env.WORK_START_HOUR, DEFAULT_CONFIG.workStart),
    workEnd: parseHour(process.env.WORK_END_HOUR, DEFAULT_CONFIG.workEnd),
    workDays: days && days.length > 0 ? days : DEFAULT_CONFIG.workDays,
  };
}

function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function atTime(base: Date, hour: number): Date {
  const d = new Date(base);
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  d.setHours(h, m, 0, 0);
  return d;
}

// ——— 法定节假日 / 调休 ———
// 数据来源：国务院办公厅《关于 X 年部分节假日安排的通知》（每年 11 月公布次年安排）。
// 新增年份时补一组 HOLIDAY_RANGES + 对应 MAKEUP_WORKDAYS 即可；
// 覆盖范围之外的日期只能按 WORK_DAYS 的星期判断，识别不了节假日。
type HolidayRange = { name: string; start: string; end: string };

const HOLIDAY_RANGES: HolidayRange[] = [
  // 2026（国办发明电〔2025〕7 号）
  { name: '元旦', start: '2026-01-01', end: '2026-01-03' },
  { name: '春节', start: '2026-02-15', end: '2026-02-23' },
  { name: '清明节', start: '2026-04-04', end: '2026-04-06' },
  { name: '劳动节', start: '2026-05-01', end: '2026-05-05' },
  { name: '端午节', start: '2026-06-19', end: '2026-06-21' },
  { name: '中秋节', start: '2026-09-25', end: '2026-09-27' },
  { name: '国庆节', start: '2026-10-01', end: '2026-10-07' },
  // 2027（国办发明电〔2026〕10 号）
  { name: '元旦', start: '2027-01-01', end: '2027-01-03' },
  { name: '春节', start: '2027-02-05', end: '2027-02-13' },
  { name: '清明节', start: '2027-04-03', end: '2027-04-05' },
  { name: '劳动节', start: '2027-05-01', end: '2027-05-05' },
  { name: '端午节', start: '2027-06-09', end: '2027-06-09' },
  { name: '中秋节', start: '2027-09-15', end: '2027-09-15' },
  { name: '国庆节', start: '2027-10-01', end: '2027-10-07' },
];

// 调休上班的周末（落在 HOLIDAY_RANGES 之外，需优先判断）
const MAKEUP_WORKDAYS: string[] = [
  '2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10',
  '2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09',
];

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/**
 * 某天是否需要上班：调休上班日优先，其次是法定节假日，最后按 WORK_DAYS 的星期判断
 */
export function isWorkDay(date: Date = new Date()): boolean {
  const key = dayKey(date);
  if (MAKEUP_WORKDAYS.includes(key)) return true;
  if (HOLIDAY_RANGES.some((r) => key >= r.start && key <= r.end)) return false;
  return getConfig().workDays.includes(date.getDay());
}

/** 从 from 起往前找最近的工作日（不含 from 当天），用于「断签」判定 */
export function previousWorkDay(from: Date = new Date()): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() - 1);
    if (isWorkDay(d)) return new Date(d);
  }
  return new Date(d);
}

/** 从 from 起往后找最近的工作日（不含 from 当天），用于「下次上班时间」 */
export function nextWorkDay(from: Date = new Date()): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() + 1);
    if (isWorkDay(d)) return new Date(d);
  }
  return new Date(d);
}

/**
 * 获取当前工作状态：是否上班中、下一个切换时间（下班或上班）
 */
export function getWorkSchedule() {
  const { workStart, workEnd } = getConfig();
  const now = new Date();
  // 工作日 = WORK_DAYS 的星期 + 非法定节假日 + 含调休上班日
  const workToday = isWorkDay(now);
  const start = atTime(now, workStart);
  const end = atTime(now, workEnd);
  const isWorking = workToday && now >= start && now < end;

  let nextChangeAt: Date;
  let nextChangeLabel: '下班' | '上班';

  if (isWorking) {
    nextChangeAt = end;
    nextChangeLabel = '下班';
  } else {
    if (workToday && now < start) {
      nextChangeAt = start;
    } else {
      // 找到下一个工作日（会跳过周末与法定节假日）
      nextChangeAt = atTime(nextWorkDay(now), workStart);
    }
    nextChangeLabel = '上班';
  }

  return { isWorking, nextChangeAt, nextChangeLabel };
}

/**
 * 检查当前是否在上班时间内
 */
export function isWorkingHours(): boolean {
  return getWorkSchedule().isWorking;
}

/**
 * 获取下班/上班时间的可读文本
 */
export function getWorkStatusText(): string {
  const { workStart, workEnd } = getConfig();
  const { isWorking } = getWorkSchedule();

  if (isWorking) {
    return `上班时间中 · ${formatHour(workEnd)} 后自动禁用`;
  }
  if (!isWorkDay()) {
    return `今天不上班 · ${formatHour(workStart)}-${formatHour(workEnd)} 可用`;
  }
  return `非上班时间 · ${formatHour(workStart)}-${formatHour(workEnd)} 可用`;
}

/**
 * 获取 HH:MM 格式的上班 / 下班时间，供接口与页面展示，
 * 避免各处各写一份默认值与格式化逻辑导致和 env 配置脱节
 */
export function getWorkHourLabels(): { workStart: string; workEnd: string } {
  const { workStart, workEnd } = getConfig();
  return { workStart: formatHour(workStart), workEnd: formatHour(workEnd) };
}
