// 今日运势 / 抽签：按「用户 ID + 日期」哈希生成，同一天同一人结果稳定
// 纯随机文本，不涉及真实命理，仅供群内娱乐

type Level = { name: string; icon: string };

// 运势等级（按权重抽取）
const LEVELS: { name: string; icon: string; weight: number }[] = [
  { name: '大吉', icon: '🌟', weight: 1 },
  { name: '吉', icon: '✨', weight: 2 },
  { name: '中吉', icon: '🍀', weight: 2 },
  { name: '小吉', icon: '🌿', weight: 2 },
  { name: '末吉', icon: '🌱', weight: 1 },
  { name: '凶', icon: '🌧️', weight: 1 },
];

const LUCKY_COLORS = ['正红色', '明黄色', '天蓝色', '草绿色', '丁香紫', '珍珠白', '曜石黑', '珊瑚粉', '香槟金', '薄荷绿'];
const LUCKY_NUMBERS = [1, 3, 5, 6, 7, 8, 9, 12, 16, 18, 21, 23, 28, 66, 88];
const DIRECTIONS = ['正东', '正南', '正西', '正北', '东南', '西南', '东北', '西北'];
const YI_POOL = [
  '签到领积分', '写代码', '摸鱼放空', '喝杯水', '散步十分钟', '整理桌面',
  '回复消息', '吃顿好的', '早睡半小时', '夸奖同事', '学习新东西', '晒太阳',
  '给家人打个电话', '听首歌', '做计划', '打扫卫生',
];
const JI_POOL = [
  '熬夜加班', '乱立 flag', '空腹喝咖啡', '和领导顶嘴', '忘记备份',
  '冲动消费', '拖延到最后一刻', '在群里抬杠', '不吃早饭', '久坐不动',
  '随手泄露密码', '开会玩手机',
];
const MANTRA_POOL = [
  '今天也要记得喝水 💧', '慢一点，比较快', '好事多磨，耐心等等',
  '先完成，再完美', '下班铃一响，啥都别想', '摸鱼也是生产力',
  '稳住，我们能赢', '开心最重要', '做三四月的事，八九月自有答案',
  '该吃吃该睡睡，啥事别往心里搁',
];

function hashStr(s: string): number {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

// 确定性伪随机数生成器，同一天同一用户抽到的序列固定
function mulberry32(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T extends { weight: number }>(rand: () => number, items: T[]): T {
  const total = items.reduce((s, it) => s + it.weight, 0);
  let r = rand() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

function pickFew<T>(rand: () => number, pool: T[], n: number): T[] {
  const copy = [...pool];
  const out: T[] = [];
  while (out.length < n && copy.length > 0) {
    const idx = Math.floor(rand() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

/** 生成今日运势文本，userId 保证每人每天结果稳定且互不相同 */
export function fortuneText(userId: number): string {
  const now = new Date();
  const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const rand = mulberry32(hashStr(`fortune:${userId}:${dayKey}`));

  const level = pickWeighted(rand, LEVELS);
  const color = LUCKY_COLORS[Math.floor(rand() * LUCKY_COLORS.length)];
  const number = LUCKY_NUMBERS[Math.floor(rand() * LUCKY_NUMBERS.length)];
  const direction = DIRECTIONS[Math.floor(rand() * DIRECTIONS.length)];
  const yi = pickFew(rand, YI_POOL, 2);
  const ji = pickFew(rand, JI_POOL, 2);
  const mantra = MANTRA_POOL[Math.floor(rand() * MANTRA_POOL.length)];

  return (
    `🔮 今日运势：${level.icon} ${level.name}\n` +
    `幸运色：${color}　幸运数字：${number}　幸运方位：${direction}\n` +
    `宜：${yi.join('、')}\n` +
    `忌：${ji.join('、')}\n` +
    `箴言：${mantra}`
  );
}
