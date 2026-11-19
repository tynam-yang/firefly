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
};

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
