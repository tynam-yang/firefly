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

/**
 * 生成随机昵称（形容词+的+名词，如「佛系的打工人」）
 */
export function generateRandomName(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
  return `${adj}的${noun}`;
}

/**
 * 生成随机游客身份
 */
export function generateGuestIdentity() {
  const name = generateRandomName();
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const role = ROLES[Math.floor(Math.random() * ROLES.length)];

  return { name, color, role };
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
