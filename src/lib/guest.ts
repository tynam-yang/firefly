// 游客随机身份生成器 —— 每次进入换一个自然好记的昵称

// 修饰词：情绪、状态、性格，统一两个字，和后面的名词拼起来读着顺口
const MODIFIERS = [
  '温柔', '安静', '快乐', '元气', '慵懒', '好奇', '贪吃', '迷路',
  '闪闪', '软糯', '清爽', '悠闲', '淡定', '甜甜', '小小', '迷糊',
  '慢热', '爱笑', '挑食', '追风', '发呆', '散步',
];

// 名词：自然、动物、食物、日常，尽量贴近生活，避免程序员梗
const THINGS = [
  '海风', '晚风', '云朵', '星星', '月亮', '晚霞', '星河', '萤火',
  '海浪', '薄荷', '青柠', '桂花', '麦田', '小鹿', '鲸鱼', '松鼠',
  '小猫', '兔子', '橘子', '橙子', '柠檬', '西瓜', '桃子', '草莓',
  '汽水', '布丁', '汤圆', '奶茶', '烤串', '火锅', '包子', '桃酥',
  '花生', '拿铁', '乌龙', '糖果',
];

const AVATAR_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8B500', '#FF7F50', '#6BCB77', '#4D96FF', '#FF6B9D',
];

const ROLES = ['employee', 'client', 'colleague'] as const;
export type DisguiseRole = (typeof ROLES)[number];

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/** 修饰词 × 名词的全部昵称组合 */
function allNames(): string[] {
  const names: string[] = [];
  for (const modifier of MODIFIERS) {
    for (const thing of THINGS) names.push(`${modifier}${thing}`);
  }
  return names;
}

/**
 * 生成随机昵称（修饰词 + 名词，如「温柔海风」「贪吃小猫」）
 * 传入 exclude 时优先避开这些已用昵称；组合用尽后追加序号保证不重复
 */
export function generateRandomName(exclude?: Set<string>): string {
  const all = allNames();
  const used = exclude ?? new Set<string>();
  const pool = used.size > 0 ? all.filter((n) => !used.has(n)) : all;
  if (pool.length > 0) return pick(pool);

  const base = pick(all);
  for (let i = 2; ; i += 1) {
    const name = `${base}${i}`;
    if (!used.has(name)) return name;
  }
}

/**
 * 生成随机游客身份；name 由调用方（结合近期已用昵称）决定
 */
export function generateGuestIdentity(name?: string) {
  return {
    name: name ?? generateRandomName(),
    color: pick(AVATAR_COLORS),
    role: pick(ROLES),
  };
}

/**
 * 根据名字生成头像（首字缩写）
 */
export function getAvatarText(name: string): string {
  // 取最后两个字作为头像文字
  const clean = name.replace(/[^\u4e00-\u9fa5a-zA-Z]/g, '');
  if (clean.length <= 2) return clean;
  return clean.slice(-2);
}

export function getRoleLabel(role: DisguiseRole): string {
  switch (role) {
    case 'employee':
      return '同事';
    case 'client':
      return '客户';
    case 'colleague':
      return '同事';
    default:
      return '同事';
  }
}
