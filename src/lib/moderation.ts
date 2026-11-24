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
      '你妈死了',
      '死妈',
      '全家暴毙',
      '断子绝孙',
      '不得好死',
      '操你祖宗',
      '日你祖宗',
      '干你祖宗',
      '屌你老母',
    ],
  },
  {
    // 危险：辱骂 / 脏话（长词在前，避免被短词先拆开）
    level: 'danger',
    words: [
      // 长词优先，避免被短词先拆开
      '操你大爷',
      '草你大爷',
      '日你先人',
      '干你大爷',
      '妈了个巴子',
      '你算什么东西',
      '你算哪根葱',
      '你算老几',
      '什么狗东西',
      '王八羔子',
      '王八犊子',
      '小兔崽子',
      '你条粉肠',
      '先人板板',
      '臭不要脸',
      '恬不知耻',
      '无耻之徒',
      '卑鄙小人',
      '滚你妈的',
      '滚你娘的',
      '滚一边去',
      '丢雷楼谋',
      '顶你个肺',
      '死扑街',
      '扑街仔',
      '仆街仔',
      '臭八婆',
      '食屎啦',
      '咸湿佬',
      '死仔包',
      '臭婊子',
      '死婊子',
      '骚婊子',
      '贱骨头',
      '狗杂种',
      '兔崽子',
      '狗崽子',
      '傻屌',
      '傻卵',
      '傻仔',
      '傻批',
      '傻嗨',
      '傻閪',
      '煞b',
      '蠢货',
      '蠢猪',
      '蠢驴',
      '蠢蛋',
      '饭桶',
      '窝囊废',
      '废柴',
      '废青',
      '人渣',
      '败类',
      '混蛋',
      '混账',
      '鳖孙',
      '杂碎',
      '狗屎',
      '放狗屁',
      '下三滥',
      '下贱',
      '贱格',
      '贱胚',
      '荡妇',
      '淫妇',
      '妓女',
      '脑残',
      '脑瘫',
      '低能',
      '神经病',
      '疯婆子',
      '疯狗',
      '疯子',
      '不要脸',
      '什么玩意',
      '滚远点',
      '给我滚',
      '找死',
      '活腻了',
      '不想活了',
      '死八婆',
      '八婆',
      '死开',
      '收皮',
      '食屎',
      '死蠢',
      '衰仔',
      '衰人',
      '干恁娘',
      '幹你娘',
      '干林娘',
      '白烂',
      '白目',
      '哭爸',
      '龟孙子',
      '龟孙',
      '二愣子',
      '二杆子',
      '泥马',
      '鸡巴毛',
      '鸡巴',
      '逼样',
      '逼脸',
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
      'fucking',
      'motherfucker',
      'fuckface',
      'asshole',
      'dickhead',
      'bastard',
      'bullshit',
      'dipshit',
      'shithead',
      'dumbass',
      'jackass',
      'douchebag',
      'cocksucker',
      'son of a bitch',
      'sonofabitch',
      'whore',
      'slut',
      'retard',
      'stfu',
      'gtfo',
      'caonima',
      'gannima',
      'cnmb',
      'wcnm',
      'rnm',
      'mmp',
      'mdzz',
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
      '脑子有病',
      '脑子进水',
      '没脑子',
      '缺心眼',
      '装逼',
      '撕逼',
      '扯淡',
      '胡扯',
      '屁话',
    ],
  },
];

// 后台展示用的系统内置不文明用语（不含违法/色情等极度危险词）
export const SYSTEM_BLOCKED_WORDS: string[] = Array.from(
  new Set(
    WORD_LEVELS.filter((group) => group.level !== 'extreme').flatMap(
      (group) => group.words,
    ),
  ),
);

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

// ---------- 敏感网站 / 色情引流 ----------

// 命中的链接或表述会直接触发账号封禁
const SENSITIVE_LINK_KEYWORDS = [
  'pornhub',
  'porn',
  'xvideos',
  'xnxx',
  'xhamster',
  'spankbang',
  'redtube',
  'youporn',
  'brazzers',
  'onlyfans',
  'chaturbate',
  'stripchat',
  'livejasmin',
  'bongacams',
  'javbus',
  'javdb',
  'missav',
  'hanime',
  'hentai',
  'nhentai',
  '18comic',
  'jmcomic',
  'sehuatang',
  't66y',
  '91porn',
  '91av',
  '草榴',
  '色情',
  '黄网',
  '裸聊',
  '约炮',
  '楼凤',
  '外围女',
  '福利姬',
];

// 非链接形式的明确引流表述
const SENSITIVE_PHRASES = [
  '色情网站',
  '黄色网站',
  '成人网站',
  '裸聊网站',
  '约炮网站',
  '色情直播',
  '看黄片',
  '福利姬',
];

/**
 * 检查消息中是否包含色情网站 / 敏感引流链接，命中应立即封禁账号
 */
export function checkSensitiveLink(input: string): {
  hit: boolean;
  matched: string | null;
} {
  const text = input.trim();
  if (!text) return { hit: false, matched: null };

  for (const phrase of SENSITIVE_PHRASES) {
    if (text.includes(phrase)) return { hit: true, matched: phrase };
  }

  // 提取链接 / 域名，仅检查 URL 片段，避免误伤普通数字或词语
  const tokens =
    text.match(/(?:https?:\/\/|www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'，。！？、]*/gi) ?? [];
  const links = tokens.join('\n').toLowerCase();
  if (!links) return { hit: false, matched: null };

  for (const keyword of SENSITIVE_LINK_KEYWORDS) {
    if (links.includes(keyword)) return { hit: true, matched: keyword };
  }

  return { hit: false, matched: null };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 裸站名 / 明显的色情引流词：没有点号时聊天里不算链接，
// 但漂流瓶、许愿墙这类公开展示的场景不该出现。命中只拒绝、不封号，
// 避免「随口提到」被误判成引流。
const BARE_SENSITIVE_WORDS = [
  'pornhub',
  'xvideos',
  'xnxx',
  '91porn',
  '草榴',
  '色情',
  '约炮',
  '裸聊',
  '福利姬',
  '外围女',
  '楼凤',
];

export function checkBareSensitive(input: string): boolean {
  const lowered = input.toLowerCase();
  return BARE_SENSITIVE_WORDS.some((word) => lowered.includes(word));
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
 * customWords 为后台自定义屏蔽词，命中按一般等级处理
 */
export function moderateText(
  input: string,
  customWords: string[] = [],
): {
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

  // 后台自定义屏蔽词：不区分大小写，命中即屏蔽
  for (const word of customWords) {
    const target = word.trim();
    if (!target) continue;
    const re = new RegExp(escapeRegExp(target), 'gi');
    const replaced = text.replace(re, () => '*'.repeat(target.length));
    if (replaced !== text) {
      hit = true;
      text = replaced;
      if (!severity) severity = 'normal';
    }
  }

  return { text, hit, severity };
}
