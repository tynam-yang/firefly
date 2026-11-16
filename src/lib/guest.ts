// 游客随机身份生成器 —— 每次进入刷新不同的"打工仔"人设

const FIRST_NAMES = [
  '打工人', '摸鱼侠', '咸鱼', '加班狗', '卷王', '咸鱼翻身',
  '996选手', '乙方杀手', '甲方克星', '需求粉碎机', 'bug制造机',
  '改Bug小能手', '代码诗人', '产品克星', '测试狂魔', '运维大佬',
];

const ADJECTIVES = [
  '佛系', '爆炸', '咸鱼', '崩溃', '淡定', '暴躁', '优雅', '狂野',
  '温柔', '冷酷', '沙雕', '认真', '摸鱼', '内卷', '躺平', 'emo',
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

/** 形容词 × 名词的全部昵称组合（16 × 16 = 256 种） */
function allNames(): string[] {
  const names: string[] = [];
  for (const adj of ADJECTIVES) {
    for (const noun of FIRST_NAMES) names.push(`${adj}的${noun}`);
  }
  return names;
}

/**
 * 生成随机昵称（形容词+的+名词，如「佛系的打工人」）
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
