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
      '强奸',
      '轮奸',
      '迷药',
      '黄色网站',
      '杀了你',
      '砍死你',
      '死全家',
      '全家死光',
      '想上你',
    ],
  },
  {
    // 危险：辱骂 / 脏话（长词在前，避免被短词先拆开）
    level: 'danger',
    words: [
      '操你妈的',
      '操你全家',
      '妈了个逼',
      '马勒戈壁',
      '婊子养的',
      '狗娘养的',
      '狗狼养的',
      '干你老母',
      '干你娘',
      '干你妈',
      '干死你',
      '日你老母',
      '日你老娘',
      '日你娘',
      '日你妈',
      '操你妈',
      '草你妈',
      '草泥马',
      '你妈逼',
      '妈卖批',
      '滚你妈',
      '你奶奶的',
      '他奶奶的',
      '他奶娘的',
      '你他妈的',
      '你他马的',
      '你它妈的',
      '她妈的',
      '她马的',
      '它妈的',
      '它马地',
      '他妈地',
      '你马的',
      '你老母',
      '你老味',
      '你娘的',
      '你娘',
      '你妈的',
      '你妈',
      '他娘的',
      '操你',
      '我操',
      '傻逼',
      '傻比',
      '傻b',
      '煞笔',
      '沙比',
      '傻缺',
      '傻叉',
      '傻狗',
      '二逼',
      '二B',
      '憨批',
      '婊子',
      '贱人',
      '贱货',
      '贱B',
      '烂货',
      '烂逼',
      '骚货',
      '骚逼',
      '骚比',
      '王八蛋',
      '龟儿子',
      '杂种',
      '畜生',
      '禽兽',
      '狗日的',
      '狗东西',
      '狗屁',
      '智障',
      '弱智',
      '尼玛',
      '吃屎',
      '靠北',
      '靠腰',
      '扑街',
      '仆街',
      '屎忽',
      '冚家铲',
      '咸家铲',
      '去死吧',
      '去死',
      'cnm',
      'nmsl',
      'tmd',
      'nmd',
      'fuck',
      'shit',
      'bitch',
    ],
  },
  {
    // 一般：轻度不文明用语
    level: 'normal',
    words: [
      '他妈的',
      '妈的',
      '卧槽',
      '尼妹',
      '你妹的',
      '滚蛋',
      '滚犊子',
      '该死',
      '笨蛋',
      '白痴',
      '白癡',
      '瘪三',
      '十三点',
      '瓜娃子',
      '瓜婆娘',
      '二货',
      '放屁',
    ],
  },
];

const LEVEL_WEIGHT: Record<RiskLevel, number> = {
  normal: 1,
  danger: 2,
  extreme: 3,
};

// ---------- 国家政治相关言论 ----------

// 表态类动词
const POLITICAL_ACTIONS = [
  '支持',
  '反对',
  '拥护',
  '抵制',
  '攻击',
  '辱骂',
  '侮辱',
  '诋毁',
  '抹黑',
  '打倒',
  '推翻',
  '声讨',
  '抗议',
];

// 涉政人物称谓；如需补充具体人名，直接加到这个数组里
const POLITICAL_NAMES: string[] = [];

const POLITICAL_FIGURES = [
  '国家主席',
  '总书记',
  '主席',
  '总理',
  '总统',
  '首相',
  '国家领导人',
  '领导人',
  '委员长',
  '书记',
  '省长',
  '市长',
  '部长',
  ...POLITICAL_NAMES,
];

// 直接命中的敏感表述
const POLITICAL_TERMS = [
  '政权',
  '政变',
  '颠覆国家',
  '分裂国家',
  '反动',
  '游行示威',
  '暴动',
  '台独',
  '藏独',
  '疆独',
  '港独',
  '法轮功',
  '六四',
  '天安门事件',
];

const POLITICAL_FORWARD = new RegExp(
  `(?:${POLITICAL_ACTIONS.join('|')})[^，。！？,.!?]{0,6}?(?:${POLITICAL_FIGURES.join('|')})`,
);
const POLITICAL_BACKWARD = new RegExp(
  `(?:${POLITICAL_FIGURES.join('|')})[^，。！？,.!?]{0,6}?(?:${POLITICAL_ACTIONS.join('|')})`,
);

/**
 * 检查是否涉及国家政治人物/敏感表态，命中即应整条拦截
 */
export function checkPolitical(input: string): { hit: boolean; matched: string | null } {
  const text = input.replace(/\s+/g, '');
  if (!text) return { hit: false, matched: null };

  for (const term of POLITICAL_TERMS) {
    if (text.includes(term)) return { hit: true, matched: term };
  }

  const matched = text.match(POLITICAL_FORWARD) ?? text.match(POLITICAL_BACKWARD);
  return matched ? { hit: true, matched: matched[0] } : { hit: false, matched: null };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 某些词后面接特定字时属于正常表达，不做屏蔽（如「你妈妈」不是脏话）
const SAFE_NEXT_CHARS: Record<string, string[]> = {
  你妈: ['妈'],
  你娘: ['家'],
};

// 某些词前面是特定字时属于正常表达（如「妈妈的」不是脏话）
const SAFE_PREV_CHARS: Record<string, string[]> = {
  妈的: ['妈'],
};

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
      const safeNext = SAFE_NEXT_CHARS[word];
      const safePrev = SAFE_PREV_CHARS[word];
      const prefix = safePrev ? `(?<!${safePrev.map(escapeRegExp).join('|')})` : '';
      const suffix = safeNext ? `(?!${safeNext.map(escapeRegExp).join('|')})` : '';
      const re = new RegExp(prefix + escapeRegExp(word) + suffix, 'gi');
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
