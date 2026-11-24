// 归林卡片：每天一句「今日热梗」，全站同一天看到同一句
// 文案不做随机抽奖，按日期取模，保证刷新、换设备后仍然是同一句

const NIGHT_LINES = [
  '班味散尽，萤火归林。',
  '工位已离线，灵魂正上线。',
  '今天的 KPI，明天再 PUA 我。',
  '下班不是逃跑，是把萤火虫放回林子。',
  '电脑合上，世界打开。',
  '会议结束，人生开始。',
  '电量告急，先去充电。',
  '老板的消息，明天再发光。',
  '今天的光，已经够亮了。',
  '把没做完的事，交给明天的自己。',
  '工位会记得你，晚风更想你。',
  '你不是电池，不用一直满格。',
  '下班的路，比上班的路短一点就好了。',
  '所有的「稍后再说」，都明天再说。',
  '月亮上班了，你该下班了。',
  '萤火虫收工，明天继续点亮。',
  '把今天的疲惫，留在今天的林子里。',
  '先吃饭，再谈理想。',
  '今天也辛苦啦，剩下的明天再说。',
  '不必发光到最后，萤火虫也要休息。',
  '打工人下线，干饭人上线。',
  '把班味留在工位，把人带回家。',
  '明天的事，明天再亮。',
  '世界很大，先去看看晚饭。',
];

/**
 * 按本地日期轮换当日文案。
 * 用「距 1970-01-01 的天数」直接取模，而不是把日期字符串哈希后再取模：
 * 哈希取模偶尔会让相邻两天撞到同一句（实测就有），直接数天数能保证
 * 每天必定换一句，走完 24 句再从头开始。
 */
export function getDailyLine(now = new Date()): string {
  const days = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  const index = ((days % NIGHT_LINES.length) + NIGHT_LINES.length) % NIGHT_LINES.length;
  return NIGHT_LINES[index];
}

/** 卡片右上角的日期：11月23日 · 周一 */
export function getNightDateLabel(now = new Date()): string {
  return `${now.getMonth() + 1}月${now.getDate()}日 · 周${'日一二三四五六'[now.getDay()]}`;
}

/**
 * 下次提灯时间：工作日刚下班 →「明早 8:00 见」；
 * 周五晚上 →「周一 8:00 见」；早上还没上班 →「今天 8:00 见」
 */
export function formatNextLamp(nextChangeAt: string | null, fallback = '8:00'): string {
  const tail = ` ${fallback} 见`;
  if (!nextChangeAt) return `明早${tail}`;

  const target = new Date(nextChangeAt);
  if (Number.isNaN(target.getTime())) return `明早${tail}`;

  const now = new Date();
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(target) - startOfDay(now)) / 86_400_000);
  const time = `${target.getHours()}:${String(target.getMinutes()).padStart(2, '0')}`;

  if (diffDays <= 0) return `今天 ${time} 见`;
  if (diffDays === 1) return `明早 ${time} 见`;
  return `周${'日一二三四五六'[target.getDay()]} ${time} 见`;
}
