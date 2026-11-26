// 机器人设置：管理员在后台控制总开关与各项能力
// 使用短缓存，避免每条消息都查库；后台保存时立即清空缓存

import { prisma } from './prisma';

export type BotSettings = {
  enabled: boolean;
  chat: boolean;
  games: boolean;
  points: boolean;
  featureGuide: boolean;
  timeReport: boolean;
  collectIssue: boolean;
  dailyHint: boolean;
  weather: boolean;
  calendar: boolean;
  fortune: boolean;
  activity: boolean;
  welcome: boolean;
  // —— 群聊陪聊机器人（拟人化）——
  ambientEnabled: boolean;
  ambientCount: number; // 0-10，0 表示不启用
  ambientIdleMinutes: number; // 多久没有真人发言算冷场
};

/** 陪聊机器人最多启用数量 */
export const AMBIENT_MAX_COUNT = 10;
/** 冷场判定阈值范围（分钟） */
export const AMBIENT_IDLE_MIN = 5;
export const AMBIENT_IDLE_MAX = 180;

export function clampAmbientCount(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(AMBIENT_MAX_COUNT, n);
}

export function clampIdleMinutes(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 25;
  return Math.min(AMBIENT_IDLE_MAX, Math.max(AMBIENT_IDLE_MIN, n));
}

export const BOT_SETTING_KEYS = [
  'enabled',
  'chat',
  'games',
  'points',
  'featureGuide',
  'timeReport',
  'collectIssue',
  'dailyHint',
  'weather',
  'calendar',
  'fortune',
  'activity',
  'welcome',
] as const satisfies readonly (keyof BotSettings)[];

const CACHE_TTL = 15_000; // 15 秒

const DEFAULT_SETTINGS: BotSettings = {
  enabled: true,
  chat: true,
  games: true,
  points: true,
  featureGuide: true,
  timeReport: true,
  collectIssue: true,
  dailyHint: true,
  weather: true,
  calendar: true,
  fortune: true,
  activity: true,
  welcome: true,
  // 默认不启用陪聊机器人：需要管理员在后台显式打开并设置数量
  ambientEnabled: false,
  ambientCount: 0,
  ambientIdleMinutes: 25,
};

let cache: { settings: BotSettings; at: number } | null = null;

function pickSettings(row: Partial<BotSettings>): BotSettings {
  return {
    enabled: row.enabled ?? true,
    chat: row.chat ?? true,
    games: row.games ?? true,
    points: row.points ?? true,
    featureGuide: row.featureGuide ?? true,
    timeReport: row.timeReport ?? true,
    collectIssue: row.collectIssue ?? true,
    dailyHint: row.dailyHint ?? true,
    weather: row.weather ?? true,
    calendar: row.calendar ?? true,
    fortune: row.fortune ?? true,
    activity: row.activity ?? true,
    welcome: row.welcome ?? true,
    ambientEnabled: row.ambientEnabled ?? false,
    ambientCount: clampAmbientCount(row.ambientCount ?? 0),
    ambientIdleMinutes: clampIdleMinutes(row.ambientIdleMinutes ?? 25),
  };
}

export async function getBotSettings(): Promise<BotSettings> {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache.settings;

  try {
    const row = await prisma.botConfig.upsert({
      where: { id: 'bot' },
      update: {},
      create: { id: 'bot' },
    });
    const settings = pickSettings(row);
    cache = { settings, at: Date.now() };
    return settings;
  } catch {
    // 查询失败时按默认（全部开启）处理，不阻断聊天
    return cache?.settings ?? DEFAULT_SETTINGS;
  }
}

export async function updateBotSettings(patch: Partial<BotSettings>) {
  const updated = await prisma.botConfig.upsert({
    where: { id: 'bot' },
    update: patch,
    create: { id: 'bot', ...patch },
  });
  const settings = pickSettings(updated);
  cache = { settings, at: Date.now() };
  return settings;
}

export function invalidateBotSettingsCache() {
  cache = null;
}
