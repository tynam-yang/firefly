// 平台开放时间（上下班）检查工具。
//
// 规则存在 SystemConfig.schedule（JSON），管理员在后台「系统设置 → 开放时间」里改；
// 库里没有这一行时按 .env 的 WORK_START_HOUR / WORK_END_HOUR / WORK_DAYS 初始化，
// 这样老部署升级后行为不变，之后一律以配置为准。
//
// 导出全部是 async：规则要读库，做成同步缓存会出现「后台改了但接口还按旧规则」的空窗。

import { prisma } from './prisma';
import {
  coerceSchedule,
  DEFAULT_SCHEDULE,
  describeSchedule,
  normalizeTime,
  parseSchedule,
  SCHEDULE_MODES,
  WEEKDAY_LABELS,
  type ScheduleConfig,
  type TimeRange,
} from './schedule-shared';

export type { ScheduleConfig, ScheduleMode, TimeRange } from './schedule-shared';

const CONFIG_ID = 'work-hours';
const DAY_MS = 24 * 60 * 60 * 1000;

// ——— 配置读取 ———

/** 数字小时（8.5）→ "08:30"；越界按当天 0–23:59 夹取 */
function hourToTime(raw: string | undefined, fallback: number): string {
  const n = parseFloat(raw ?? '');
  const value = Number.isFinite(n) ? n : fallback;
  const total = Math.min(24 * 60 - 1, Math.max(0, Math.round(value * 60)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** .env 里的老配置：起始时间 + 周几，等价于「每周」模式 + 跟随法定节假日 */
function envSchedule(): ScheduleConfig {
  const start = hourToTime(process.env.WORK_START_HOUR, 8.5);
  const end = hourToTime(process.env.WORK_END_HOUR, 17.5);
  const parsed = process.env.WORK_DAYS?.split(',')
    .map((d) => parseInt(d.trim(), 10))
    .filter((d) => !Number.isNaN(d));
  const days = parsed && parsed.length > 0 ? parsed : DEFAULT_SCHEDULE.weekly.days;

  return {
    ...DEFAULT_SCHEDULE,
    mode: 'weekly',
    fixed: { start, end },
    weekly: { days, start, end },
    daily: DEFAULT_SCHEDULE.daily.map((row, d) => ({
      open: days.includes(d),
      start,
      end,
    })),
  };
}

/** 读当前规则：库里有就用库里的，没有（或坏了）用 .env */
export async function getScheduleConfig(): Promise<ScheduleConfig> {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { id: CONFIG_ID } });
    const parsed = parseSchedule(row?.schedule);
    if (parsed) return parsed;
  } catch {
    // 表还没建、库异常：不要让平台整体挂掉，退回 env
  }
  return envSchedule();
}

/** 当前规则来自哪里：库里存过就是 config，否则是 .env 的初始值 */
export async function getScheduleSource(): Promise<'config' | 'env'> {
  try {
    const row = await prisma.systemConfig.findUnique({ where: { id: CONFIG_ID } });
    return parseSchedule(row?.schedule) ? 'config' : 'env';
  } catch {
    return 'env';
  }
}

/** 后台保存：只认白名单字段，坏值一律回落当前值 */
export async function saveScheduleConfig(input: unknown): Promise<ScheduleConfig> {
  const current = await getScheduleConfig();
  const next = coerceSchedule(input, current);
  await prisma.systemConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, schedule: JSON.stringify(next) },
    update: { schedule: JSON.stringify(next) },
  });
  return next;
}

// ——— 时间与日期 ———

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function atTime(base: Date, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
}

export function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

// ——— 法定节假日 / 调休 ———
// 数据来源：国务院办公厅《关于 X 年部分节假日安排的通知》（每年 11 月公布次年安排）。
// 新增年份时补一组 HOLIDAY_RANGES + 对应 MAKEUP_WORKDAYS 即可；
// 覆盖范围之外的日期只能按星期的开放设置判断，识别不了节假日。
// 这两份表只在「每周」模式且开启「法定节假日除外」时生效。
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

/** 这一天是不是法定节假日（仅用于「每周」模式） */
export function isHoliday(date: Date = new Date()): boolean {
  const key = dayKey(date);
  return HOLIDAY_RANGES.some((r) => key >= r.start && key <= r.end);
}

// ——— 规则计算 ———

/** 某天该用哪一段时间；不开放返回 null */
function timesForDay(config: ScheduleConfig, date: Date): TimeRange | null {
  const dow = date.getDay();
  switch (config.mode) {
    case 'always':
      return { start: '00:00', end: '23:59' };
    case 'fixed':
      return config.fixed;
    case 'weekly':
      return config.weekly;
    case 'daily': {
      const row = config.daily[dow];
      return row?.open ? { start: row.start, end: row.end } : null;
    }
    default:
      return null;
  }
}

/** 这一天开不开放（不含时段内的具体时间判断） */
export function isOpenDay(config: ScheduleConfig, date: Date): boolean {
  if (config.mode === 'always' || config.mode === 'fixed') return true;
  if (config.mode === 'daily') return !!config.daily[date.getDay()]?.open;

  // weekly：先看是不是调休上班日，再看节假日，最后按星期
  if (!config.weekly.days.length) return false;
  if (!config.respectHolidays) return config.weekly.days.includes(date.getDay());
  const key = dayKey(date);
  if (MAKEUP_WORKDAYS.includes(key)) return true;
  if (HOLIDAY_RANGES.some((r) => key >= r.start && key <= r.end)) return false;
  return config.weekly.days.includes(date.getDay());
}

type Window = { start: Date; end: Date };

/** 某天的开放窗口；结束时间早于开始时间按跨夜处理（22:00–02:00） */
function windowsForDay(config: ScheduleConfig, date: Date): Window[] {
  // 不关闭：整天算一个窗口，直接给到次日零点
  if (config.mode === 'always') {
    const start = startOfDay(date);
    return [{ start, end: addDays(start, 1) }];
  }
  if (!isOpenDay(config, date)) return [];
  const range = timesForDay(config, date);
  if (!range) return [];

  const start = atTime(date, range.start);
  let end = atTime(date, range.end);
  if (end <= start) end = new Date(end.getTime() + DAY_MS);
  return [{ start, end }];
}

export type WorkSchedule = {
  isWorking: boolean;
  /** 下一次状态切换的时间；「不关闭」或没有可用时段时为 null */
  nextChangeAt: Date | null;
  nextChangeLabel: '下班' | '上班' | '不关闭';
  config: ScheduleConfig;
};

/** 当前是否开放、下一次切换在什么时候 */
export async function getWorkSchedule(): Promise<WorkSchedule> {
  const config = await getScheduleConfig();
  const now = new Date();

  if (config.mode === 'always') {
    return { isWorking: true, nextChangeAt: null, nextChangeLabel: '不关闭', config };
  }

  // 往前看一天（跨夜窗口）、往后看三周（每周只开一天也够用）
  const today = startOfDay(now);
  const windows: Window[] = [];
  for (let i = -1; i <= 21; i++) windows.push(...windowsForDay(config, addDays(today, i)));

  const current = windows.find((w) => now >= w.start && now < w.end);
  if (current) {
    return { isWorking: true, nextChangeAt: current.end, nextChangeLabel: '下班', config };
  }

  const next = windows
    .filter((w) => w.start > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];

  return {
    isWorking: false,
    nextChangeAt: next?.start ?? null,
    nextChangeLabel: '上班',
    config,
  };
}

/** 检查当前是否在开放时间内 */
export async function isWorkingHours(): Promise<boolean> {
  return (await getWorkSchedule()).isWorking;
}

/** 今天是否开放；「工作日 / 休息日」这类文案也用它 */
export async function isWorkDay(date: Date = new Date()): Promise<boolean> {
  return isOpenDay(await getScheduleConfig(), date);
}

/** 从 from 起往前找最近一个开放日（不含 from 当天），用于「断签」判定 */
export async function previousWorkDay(from: Date = new Date()): Promise<Date> {
  const config = await getScheduleConfig();
  const d = startOfDay(from);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() - 1);
    if (isOpenDay(config, d)) return new Date(d);
  }
  return new Date(d);
}

/** 从 from 起往后找最近一个开放日（不含 from 当天），用于「下次上班时间」 */
export async function nextWorkDay(from: Date = new Date()): Promise<Date> {
  const config = await getScheduleConfig();
  const d = startOfDay(from);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() + 1);
    if (isOpenDay(config, d)) return new Date(d);
  }
  return new Date(d);
}

/** 后台预览：从今天起 N 天各开不开、什么时段 */
export function previewSchedule(config: ScheduleConfig, days = 7, from: Date = new Date()) {
  const base = startOfDay(from);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(base, i);
    const win = windowsForDay(config, date)[0];
    const always = config.mode === 'always';
    return {
      date: dayKey(date),
      weekday: WEEKDAY_LABELS[date.getDay()],
      isToday: i === 0,
      open: !!win,
      start: always ? '00:00' : win ? formatClock(win.start) : null,
      end: always ? '24:00' : win ? formatClock(win.end) : null,
      overnight: always ? false : win ? win.start.getDate() !== win.end.getDate() : false,
    };
  });
}

/** 一句当前状态的文案，给下班屏和后台用 */
export async function getWorkStatusText(): Promise<string> {
  const schedule = await getWorkSchedule();
  const { config, isWorking, nextChangeAt } = schedule;

  if (config.mode === 'always') return '全天开放，不关闭';
  if (isWorking && nextChangeAt) return `开放中 · ${formatClock(nextChangeAt)} 关闭`;
  if (!nextChangeAt) return `${describeSchedule(config)} · 暂时没有开放时段`;

  const today = startOfDay(new Date());
  const target = startOfDay(nextChangeAt);
  const diff = Math.round((target.getTime() - today.getTime()) / DAY_MS);
  const dayLabel =
    diff === 0 ? '今天' : diff === 1 ? '明天' : `${target.getMonth() + 1}月${target.getDate()}日`;
  return `未开放 · ${dayLabel} ${formatClock(nextChangeAt)} 开放`;
}

/**
 * 供接口与页面展示的时段文本。
 * 「每天」模式下今天不开时，取下一次开放日的时段，免得页面出现「（）」这种空括号。
 */
export async function getWorkHourLabels(): Promise<{
  workStart: string;
  workEnd: string;
  mode: ScheduleConfig['mode'];
  modeLabel: string;
  alwaysOpen: boolean;
  text: string;
}> {
  const config = await getScheduleConfig();
  const modeMeta = SCHEDULE_MODES.find((m) => m.value === config.mode);
  const modeLabel = modeMeta?.label ?? '未设置';

  if (config.mode === 'always') {
    return {
      workStart: '00:00',
      workEnd: '24:00',
      mode: config.mode,
      modeLabel,
      alwaysOpen: true,
      text: describeSchedule(config),
    };
  }

  const now = new Date();
  const today = startOfDay(now);
  let range: TimeRange | null = null;
  for (let i = 0; i < 21 && !range; i++) {
    const day = addDays(today, i);
    if (isOpenDay(config, day)) range = timesForDay(config, day);
  }
  range = range ?? config.fixed;

  return {
    workStart: normalizeTime(range.start) ?? config.fixed.start,
    workEnd: normalizeTime(range.end) ?? config.fixed.end,
    mode: config.mode,
    modeLabel,
    alwaysOpen: false,
    text: describeSchedule(config),
  };
}
