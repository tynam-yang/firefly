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

/**
 * 获取当前工作状态：是否上班中、下一个切换时间（下班或上班）
 */
export function getWorkSchedule() {
  const { workStart, workEnd, workDays } = getConfig();
  const now = new Date();
  const isWorkDay = workDays.includes(now.getDay());
  const start = atTime(now, workStart);
  const end = atTime(now, workEnd);
  const isWorking = isWorkDay && now >= start && now < end;

  let nextChangeAt: Date;
  let nextChangeLabel: '下班' | '上班';

  if (isWorking) {
    nextChangeAt = end;
    nextChangeLabel = '下班';
  } else {
    if (isWorkDay && now < start) {
      nextChangeAt = start;
    } else {
      // 找到下一个工作日
      const d = new Date(now);
      for (let i = 1; i <= 7; i++) {
        d.setDate(now.getDate() + i);
        if (workDays.includes(d.getDay())) break;
      }
      nextChangeAt = atTime(d, workStart);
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
