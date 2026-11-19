// 头衔等级表（纯函数，无数据库依赖，客户端可安全引用）
export type TitleLevel = {
  level: number;
  name: string;
  exp: number; // 达到该等级所需成长值
};

export const TITLE_LEVELS: TitleLevel[] = [
  { level: 1, name: '初来乍到', exp: 0 },
  { level: 2, name: '萤火新芽', exp: 100 },
  { level: 3, name: '微光同行', exp: 300 },
  { level: 4, name: '点点流萤', exp: 600 },
  { level: 5, name: '星火相传', exp: 1000 },
  { level: 6, name: '萤光成河', exp: 1600 },
  { level: 7, name: '万家灯火', exp: 2400 },
  { level: 8, name: '光芒万丈', exp: 3500 },
  { level: 9, name: '萤火之光', exp: 5000 },
];

// 成长值规则（用于机器人播报规则时展示）
export const EXP_RULES = {
  checkIn: 10, // 每日签到
  streakBonus: 20, // 连续每满 7 天额外
  interaction: 2, // 每条群消息
  interactionDailyLimit: 20, // 每天前 20 条群消息计成长值
  game: 5, // 每次游戏得分
};

export type TitleInfo = {
  exp: number;
  level: number;
  name: string;
  next: TitleLevel | null; // 下一等级，满级为 null
  remain: number; // 距离下一等级还差多少成长值
  progress: number; // 当前等级进度 0-100
};

/** 根据成长值计算头衔信息 */
export function getTitle(exp: number): TitleInfo {
  const value = Math.max(0, exp);
  let current = TITLE_LEVELS[0];
  for (const lv of TITLE_LEVELS) {
    if (value >= lv.exp) current = lv;
    else break;
  }
  const next = TITLE_LEVELS.find((lv) => lv.exp > current.exp) ?? null;
  const remain = next ? Math.max(0, next.exp - value) : 0;
  const progress = next
    ? Math.min(100, Math.round(((value - current.exp) / (next.exp - current.exp)) * 100))
    : 100;
  return { exp: value, level: current.level, name: current.name, next, remain, progress };
}
