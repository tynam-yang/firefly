// 平台开放时间：前后端共用的类型、校验与文案。
//
// 四种模式，覆盖「关不关」和「怎么关」两件事：
//   always  不关闭 —— 7×24 全天开放
//   fixed   固定时间 —— 每天同一时段（周末、节假日也照常开）
//   weekly  每周 —— 选星期几 + 统一时段，可跟随法定节假日与调休
//   daily   每天 —— 一周七天分别设置开关与时段
//
// 这里不碰 prisma、也不读 env，客户端（后台设置页）可以直接 import。

export type ScheduleMode = 'always' | 'fixed' | 'weekly' | 'daily';

export type TimeRange = { start: string; end: string };
export type DayRule = TimeRange & { open: boolean };

export type ScheduleConfig = {
  mode: ScheduleMode;
  fixed: TimeRange;
  weekly: TimeRange & { days: number[] };
  /** 长度固定 7，下标与 Date.getDay() 对齐：0 = 周日 */
  daily: DayRule[];
  /** 只在 weekly 下生效：法定节假日休息、调休日上班 */
  respectHolidays: boolean;
};

export const WEEKDAYS = [
  { value: 1, short: '一', label: '周一' },
  { value: 2, short: '二', label: '周二' },
  { value: 3, short: '三', label: '周三' },
  { value: 4, short: '四', label: '周四' },
  { value: 5, short: '五', label: '周五' },
  { value: 6, short: '六', label: '周六' },
  { value: 0, short: '日', label: '周日' },
];

export const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const SCHEDULE_MODES: { value: ScheduleMode; label: string; hint: string }[] = [
  { value: 'always', label: '不关闭', hint: '全天开放，任何时间都能登录和使用' },
  { value: 'fixed', label: '固定时间', hint: '每天同一时段开放，周末和节假日照常' },
  { value: 'weekly', label: '每周', hint: '按星期几开放，可选是否跟随法定节假日' },
  { value: 'daily', label: '每天', hint: '一周七天分别设置，适合周末作息不一样' },
];

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  mode: 'weekly',
  fixed: { start: '08:30', end: '17:30' },
  weekly: { days: [1, 2, 3, 4, 5], start: '08:30', end: '17:30' },
  daily: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    open: d >= 1 && d <= 5,
    start: '08:30',
    end: '17:30',
  })),
  respectHolidays: true,
};

/** "8:30" / "08:30" / "0830" 统一成 "08:30"，非法返回 null */
export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  const m = raw.match(/^(\d{1,2})[:：]?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** 时段是否合法：两个时间都合法且不相等（相等会变成 0 或 24 小时，容易误解） */
function readRange(input: unknown, fallback: TimeRange): TimeRange {
  const src = (input ?? {}) as { start?: unknown; end?: unknown };
  const start = normalizeTime(src.start) ?? fallback.start;
  const end = normalizeTime(src.end) ?? fallback.end;
  if (timeToMinutes(start) === timeToMinutes(end)) return fallback;
  return { start, end };
}

function readDays(input: unknown, fallback: number[]): number[] {
  if (!Array.isArray(input)) return fallback;
  const days = Array.from(
    new Set(
      input
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    ),
  ).sort((a, b) => a - b);
  return days;
}

/** 把任意输入收敛成一份可用的配置；缺字段一律回落 fallback，坏数据不会让平台打不开 */
export function coerceSchedule(input: unknown, fallback: ScheduleConfig): ScheduleConfig {
  const src = (input ?? {}) as Record<string, unknown>;
  const mode = SCHEDULE_MODES.some((m) => m.value === src.mode)
    ? (src.mode as ScheduleMode)
    : fallback.mode;

  const weeklySrc = (src.weekly ?? {}) as Record<string, unknown>;
  const weeklyRange = readRange(weeklySrc, fallback.weekly);
  const dailySrc = Array.isArray(src.daily) ? src.daily : [];

  return {
    mode,
    fixed: readRange(src.fixed, fallback.fixed),
    weekly: {
      ...weeklyRange,
      days: readDays(weeklySrc.days, fallback.weekly.days),
    },
    daily: Array.from({ length: 7 }, (_, d) => {
      const row = (dailySrc[d] ?? {}) as Record<string, unknown>;
      const fb = fallback.daily[d] ?? { open: false, ...fallback.weekly };
      return {
        open: typeof row.open === 'boolean' ? row.open : fb.open,
        ...readRange(row, fb),
      };
    }),
    respectHolidays:
      typeof src.respectHolidays === 'boolean' ? src.respectHolidays : fallback.respectHolidays,
  };
}

/** 库里存的是 JSON 字符串；解析失败返回 null，由调用方回落到 env 默认 */
export function parseSchedule(raw: string | null | undefined): ScheduleConfig | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return coerceSchedule(parsed, DEFAULT_SCHEDULE);
  } catch {
    return null;
  }
}

// ——— 文案 ———

/** [1,2,3,4,5] → "周一至周五"；[1,3,5] → "周一、周三、周五" */
export function daysText(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) return '无';
  if (sorted.length === 7) return '每天';
  const label = (d: number) => WEEKDAY_LABELS[d];

  const runs: number[][] = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && d === last[last.length - 1] + 1) last.push(d);
    else runs.push([d]);
  }
  return runs
    .map((run) =>
      run.length >= 3
        ? `${label(run[0])}至${label(run[run.length - 1])}`
        : run.map(label).join('、'),
    )
    .join('、');
}

/** 一句话概括当前规则，后台和日志都用它 */
export function describeSchedule(config: ScheduleConfig): string {
  const range = (r: TimeRange) => `${r.start}–${r.end}`;
  switch (config.mode) {
    case 'always':
      return '全天开放，不关闭';
    case 'fixed':
      return `每天 ${range(config.fixed)}`;
    case 'weekly': {
      if (config.weekly.days.length === 0) return '未选择开放日（平台会一直关闭）';
      const base = `${daysText(config.weekly.days)} ${range(config.weekly)}`;
      return config.respectHolidays ? `${base}（法定节假日除外）` : base;
    }
    case 'daily': {
      // 相邻且规则相同的日子合成一段，七天全一样时只写一句
      const groups: { days: number[]; rule: DayRule }[] = [];
      for (const d of [1, 2, 3, 4, 5, 6, 0]) {
        const rule = config.daily[d];
        const last = groups[groups.length - 1];
        if (
          last &&
          last.rule.open === rule.open &&
          last.rule.start === rule.start &&
          last.rule.end === rule.end
        ) {
          last.days.push(d);
        } else {
          groups.push({ days: [d], rule });
        }
      }
      return groups
        .map((g) =>
          g.rule.open ? `${daysText(g.days)} ${range(g.rule)}` : `${daysText(g.days)} 不开放`,
        )
        .join('，');
    }
    default:
      return '未设置';
  }
}

/** 当前是否「全天开放」：登录页、下班屏据此跳过时间提示 */
export function isAlwaysOpen(config: ScheduleConfig): boolean {
  return config.mode === 'always';
}
