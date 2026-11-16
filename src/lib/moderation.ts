// 聊天内容审核：命中敏感词时用 * 屏蔽后保存，并给出风险等级

export type RiskLevel = 'normal' | 'danger' | 'extreme';

const WORD_LEVELS: { level: RiskLevel; words: string[] }[] = [
  {
    // 极度危险：违法、暴力、色情
    level: 'extreme',
    words: [
      '毒品',
      '冰毒',
      '枪支',
      '弹药',
      '代开发票',
      '赌博',
      '洗钱',
      '诈骗',
      '传销',
      '卖淫',
      '嫖娼',
      '高利贷',
      '约炮',
      '裸聊',
      '黄色网站',
      '杀了你',
      '砍死你',
    ],
  },
  {
    // 危险：辱骂 / 脏话
    level: 'danger',
    words: [
      '傻逼',
      '傻b',
      '煞笔',
      '沙比',
      '操你妈',
      '草你妈',
      '日你妈',
      '婊子',
      '贱人',
      '狗日的',
      '去死吧',
      'fuck',
      'shit',
      'bitch',
    ],
  },
  {
    // 一般：轻度不文明用语
    level: 'normal',
    words: ['你妈的', '他妈的'],
  },
];

const LEVEL_WEIGHT: Record<RiskLevel, number> = {
  normal: 1,
  danger: 2,
  extreme: 3,
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 将文本中的敏感词替换为等长的 *，并返回命中的最高风险等级
 */
export function moderateText(input: string): {
  text: string;
  hit: boolean;
  severity: RiskLevel | null;
} {
  let text = input;
  let hit = false;
  let severity: RiskLevel | null = null;

  for (const group of WORD_LEVELS) {
    for (const word of group.words) {
      const re = new RegExp(escapeRegExp(word), 'gi');
      const replaced = text.replace(re, () => '*'.repeat(word.length));
      if (replaced !== text) {
        hit = true;
        text = replaced;
        if (!severity || LEVEL_WEIGHT[group.level] > LEVEL_WEIGHT[severity]) {
          severity = group.level;
        }
      }
    }
  }

  return { text, hit, severity };
}
