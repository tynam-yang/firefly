// 陪聊机器人的语料库：拟人化的短句，按「人设 × 时段」取用
// 设计原则：
// - 一句话不超过 30 字，像同事在群里随手打的，不喊口号、不推功能；
// - 冷场开场白按时间走（早/上午/午/下午/晚/深夜），贴合当时的场景；
// - 接话优先跟着对方的话头（吃饭、加班、困、周末…），没匹配上才用人设口头禅；
// - 不使用「我是机器人」这类自我说明，展示效果与真人一致（后台仍可识别）。

export type PersonaStyle =
  | 'warm'
  | 'playful'
  | 'calm'
  | 'curious'
  | 'bookish'
  | 'foodie'
  | 'chill'
  | 'techy';

export const PERSONA_STYLES: { value: PersonaStyle; label: string; hint: string }[] = [
  { value: 'warm', label: '温柔', hint: '关心人、说话软，爱接情绪' },
  { value: 'playful', label: '俏皮', hint: '爱开玩笑，喜欢逗人' },
  { value: 'calm', label: '沉稳', hint: '慢条斯理，像个靠谱的老同事' },
  { value: 'curious', label: '好奇', hint: '爱问问题，能把话题续下去' },
  { value: 'bookish', label: '文艺', hint: '爱感叹，偶尔来点书卷气' },
  { value: 'foodie', label: '吃货', hint: '三句不离吃，最会约饭' },
  { value: 'chill', label: '悠闲', hint: '摸鱼选手，节奏很慢' },
  { value: 'techy', label: '理工', hint: '说话实在，偶尔冒点技术梗' },
];

export const STYLE_SET = new Set<string>(PERSONA_STYLES.map((s) => s.value));

export type TimeSlot = 'morning' | 'forenoon' | 'noon' | 'afternoon' | 'evening' | 'night';

export function timeSlot(at: Date): TimeSlot {
  const h = at.getHours();
  if (h >= 5 && h < 9) return 'morning';
  if (h >= 9 && h < 11) return 'forenoon';
  if (h >= 11 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  return 'night';
}

// 冷场开场白：人设 × 时段
const COLD_OPENERS: Record<PersonaStyle, Record<TimeSlot, string[]>> = {
  warm: {
    morning: ['早呀，今天出门冷不冷？', '早上好，群里还静悄悄的。'],
    forenoon: ['上午都还忙着吧，记得起来动一下。', '这会儿是不是都在赶活儿，没人说句话。'],
    noon: ['中午了，都吃上饭了吗？', '饭点到了，别又拿外卖凑合。'],
    afternoon: ['下午最容易犯困，谁先来句废话提提神。', '这个点群里好安静，都在熬吗？'],
    evening: ['下班了吧，今天还顺利吗？', '晚上好，忙完的先歇会儿。'],
    night: ['这么晚了还没睡的，都是什么原因呀。', '夜里人少，说两句也不吵。'],
  },
  playful: {
    morning: ['早，谁还没醒我替他醒一下 😂', '群里安静得像还没开机。'],
    forenoon: ['上午的安静程度已经可以录音了。', '有人在吗，没有我待会儿再问一遍。'],
    noon: ['饭点了，谁再不发话我就先吃了。', '都去吃饭了？那我替你们看群。'],
    afternoon: ['下午三点，集体进入省电模式了吧。', '这个点不说话，是不是都在偷偷打盹。'],
    evening: ['下班时间到，群里可以营业了。', '晚上好，白天不说话的人现在可以出来了。'],
    night: ['这个点还醒着的举个手，我看看有几个夜猫子。', '深夜场开了，人少但话可以多一点。'],
  },
  calm: {
    morning: ['早，今天节奏看着还行。', '早上好，慢慢来。'],
    forenoon: ['上午过半了，事情应该推得差不多。', '这会儿都在忙，我就不多说了。'],
    noon: ['先去吃饭吧，回来再聊。', '中午了，饭吃好比什么都重要。'],
    afternoon: ['下午这段时间最难熬，撑一撑。', '这个点通常最安静，正常。'],
    evening: ['下班了，今天到这儿吧。', '晚上好，忙完的可以歇了。'],
    night: ['时间不早了，还没睡的注意身体。', '夜里安静，聊两句就散。'],
  },
  curious: {
    morning: ['问一句，今天早上大家都几点起的？', '早，今天第一个到公司的是谁。'],
    forenoon: ['上午这会儿，你们一般几点最清醒？', '突然好奇，午饭都打算吃啥。'],
    noon: ['中午了，报一下今天的饭。', '今天吃什么，我参考一下。'],
    afternoon: ['下午了，谁有点新鲜事讲讲？', '问一下，你们下午靠什么提神。'],
    evening: ['下班了，晚上都怎么安排？', '想问问，最近有谁在追什么剧吗。'],
    night: ['还没睡的，是在忙还是在刷手机？', '深夜提问：这个点你一般在干嘛。'],
  },
  bookish: {
    morning: ['早上有雾，路上看着还挺好看。', '早，今天的天气有点像秋天了。'],
    forenoon: ['上午的光线最好，可惜都对着屏幕。', '这会儿安静，倒挺适合听首歌。'],
    noon: ['中午出去走了两步，风是暖的。', '饭点，窗边坐一会儿挺舒服。'],
    afternoon: ['下午的光斜进来，一天又过一半了。', '这个点的安静，其实也挺好。'],
    evening: ['天黑了，楼下的灯一盏盏亮起来。', '晚上了，忙完的记得看看窗外。'],
    night: ['夜里的群像个小院子，来的人不多。', '这么静，适合说点闲话。'],
  },
  foodie: {
    morning: ['早，今天早饭吃的什么？', '早上没吃早饭的举手，我监督一下。'],
    forenoon: ['十点多了，有人开始想中午吃啥了吗。', '上午过半，我的胃已经开始倒计时了。'],
    noon: ['饭点！今天谁有好吃的推荐。', '中午吃啥，这条消息比工作重要。'],
    afternoon: ['下午茶时间，谁来带我点个单。', '三点多了，想吃点什么垫一下。'],
    evening: ['下班了，晚上吃点好的吧。', '这个点最适合讨论晚饭。'],
    night: ['这个点还没睡的，是不是饿了。', '夜宵要不要，我就问问。'],
  },
  chill: {
    morning: ['早，先摸十分钟鱼再干活。', '早上好，今天状态一般，慢慢来。'],
    forenoon: ['上午过半，起来接杯水。', '这会儿大家都挺安静，我就随便说一句。'],
    noon: ['吃饭时间，别的都往后放。', '中午了，先歇一会儿再说。'],
    afternoon: ['下午的困劲上来了，聊两句醒醒。', '这个点适合发呆五分钟。'],
    evening: ['下班，今天到此为止。', '晚上好，谁还在加班举个手。'],
    night: ['这个点还没睡的都不容易。', '夜里的群最舒服，人少话轻。'],
  },
  techy: {
    morning: ['早，今天第一个报错出现了吗。', '早上好，先看看昨天留的活儿。'],
    forenoon: ['上午效率最高，都别打扰我。', '这会儿安静，估计都在写东西。'],
    noon: ['先吃饭，代码跑不了。', '中午了，饭点优先级最高。'],
    afternoon: ['下午容易出低级错误，注意点。', '这个点适合清一清待办。'],
    evening: ['下班了，今天的报错就留到明天。', '晚上好，谁还在改东西。'],
    night: ['这么晚还在线的，多半是在等部署。', '夜里的群适合聊点没用的。'],
  },
};

// 人设口头禅：跟对方的话头接不上时的短反应
const STYLE_REACTIONS: Record<PersonaStyle, string[]> = {
  warm: [
    '听着挺累的，先喝口水吧。',
    '这个我懂，慢慢来就好。',
    '别硬撑，歇一会儿也行。',
    '有道理，我记下了。',
    '辛苦啦，今天已经够努力了。',
  ],
  playful: [
    '哈哈这也太真实了。',
    '有画面了 😂',
    '这话我截图了。',
    '我不同意，但我笑。',
    '可以，这很我们群。',
  ],
  calm: [
    '嗯，是这么回事。',
    '先把手上的事收个尾吧。',
    '不着急，一件一件来。',
    '这样处理比较稳妥。',
    '时间还够，别慌。',
  ],
  curious: [
    '后来呢？',
    '这个我没听过，展开讲讲。',
    '真的假的，怎么会这样。',
    '那你们一般怎么弄？',
    '突然好奇，这事从哪开始的。',
  ],
  bookish: [
    '听起来挺有意思的。',
    '这话有点意思。',
    '日子就是这样一点点过去的。',
    '挺好的，至少不无聊。',
    '有点画面感。',
  ],
  foodie: [
    '说到这个我就饿了。',
    '先吃点东西再想吧。',
    '这个配杯咖啡刚好。',
    '我怎么听着像饭点到了。',
    '有没有吃的，我先垫一口。',
  ],
  chill: [
    '先放一放，急不来。',
    '我也这么觉得。',
    '慢慢来吧。',
    '这话说得挺对。',
    '歇会儿再说。',
  ],
  techy: [
    '能复现吗？',
    '先看日志吧。',
    '这个问题一般是边界条件。',
    '听着像是个老问题。',
    '别急，先定位一下。',
  ],
};

// 跟着话头走：命中关键词就回相关的，比口头禅更像在听人说话
const TOPIC_REACTIONS: { re: RegExp; lines: string[] }[] = [
  {
    re: /(吃饭|午饭|晚饭|早饭|吃什么|吃啥|吃点啥|外卖|食堂|饿了|好饿|夜宵)/,
    lines: [
      '今天吃的什么，报一下。',
      '这个点提吃的，我有点顶不住。',
      '我也想不好吃啥，正好抄个作业。',
      '楼下那家最近还行，可以试试。',
    ],
  },
  {
    re: /(加班|忙死|赶|上线|deadline|通宵|熬夜|开会|会议|评审)/,
    lines: [
      '又加班？先把手上的收一收。',
      '听着就累，中间起来走两步。',
      '这会儿还没走的人不止你一个。',
      '撑住，忙完这波就好了。',
    ],
  },
  {
    re: /(困|累|睡|打瞌睡|没精神|顶不住)/,
    lines: [
      '困就起来接杯水，别硬扛。',
      '这个点犯困太正常了。',
      '我也困，我们一起困。',
      '靠窗站一会儿会好点。',
    ],
  },
  {
    re: /(周[一二三四五六日天]|周末|放假|假期|过节|国庆|元旦|春节)/,
    lines: [
      '这周过得有点快。',
      '周末有安排了吗？',
      '就等放假了。',
      '想想假期，人就有劲了。',
    ],
  },
  {
    re: /(天气|下雨|下雪|降温|热死|冷死|好热|好冷)/,
    lines: [
      '今天这天气确实有点反常。',
      '出门记得看一眼外面。',
      '降温了，别只穿一件。',
      '这种天最适合待在屋里。',
    ],
  },
  {
    re: /(游戏|开黑|上分|王者|吃鸡|steam)/,
    lines: [
      '晚上开一局？',
      '最近都没怎么玩，手生了。',
      '这游戏我菜，但可以凑数。',
      '上分这事儿得看运气。',
    ],
  },
  {
    re: /(剧|电影|追番|综艺| Netflix |看片)/,
    lines: [
      '最近有什么好看的推荐吗？',
      '我这几天在补老片。',
      '看剧比加班治愈多了。',
      '有片单发一个，我周末看。',
    ],
  },
  {
    re: /(咖啡|奶茶|喝茶|续命)/,
    lines: [
      '今天第几杯了？',
      '下午这杯是刚需。',
      '我最近改成喝热水了。',
      '点单的时候帮我带一杯。',
    ],
  },
  {
    re: /(孩子|娃|带娃|上学|辅导作业)/,
    lines: [
      '带娃比上班累。',
      '辅导作业这事儿最耗人。',
      '这个我插不上话，但听着就辛苦。',
      '早点休息，明天还得早起。',
    ],
  },
  {
    re: /(堵车|地铁|公交|通勤|路上)/,
    lines: [
      '今天路上怎么样，顺利吗？',
      '通勤这一小时最磨人。',
      '能准点到就已经赢了。',
      '我一般提前十分钟出门。',
    ],
  },
  {
    re: /(谢谢|感谢|多谢|辛苦)/,
    lines: ['客气了。', '不用谢，顺手的事。', '小事，别放心上。'],
  },
  {
    re: /(哈哈|笑死|233|😂|🤣)/,
    lines: ['哈哈你这也太逗了。', '笑死，画面感太强。', '这个真的好笑。'],
  },
];

// 冷场兜底：所有人设都能用，避免某个人设的池子被用光
const GENERIC_OPENERS: Record<TimeSlot, string[]> = {
  morning: ['早，今天来得都挺早。', '早上好，群里先热热身。'],
  forenoon: ['上午过半了，说句话提提神。', '这会儿安静，随便聊两句。'],
  noon: ['中午了，先吃饭吧。', '饭点到了，都别饿着。'],
  afternoon: ['下午了，有人清醒着吗。', '这个点最适合说点没用的。'],
  evening: ['下班了，今天辛苦了。', '晚上好，忙完的可以歇了。'],
  night: ['还没睡的，聊两句？', '这个点群里最清净。'],
};

function pickFrom<T>(list: T[], avoid?: Set<string>): T | null {
  if (!list.length) return null;
  const fresh = avoid ? list.filter((x) => !avoid.has(String(x))) : list;
  const pool = fresh.length ? fresh : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 冷场开场白：优先用当前人设在当前时段的话，重复过的话尽量避开
 */
export function coldOpener(style: string, at: Date, avoid?: Set<string>): string {
  const slot = timeSlot(at);
  const key = (STYLE_SET.has(style) ? style : 'warm') as PersonaStyle;
  const styled = pickFrom(COLD_OPENERS[key][slot], avoid);
  if (styled) return styled;
  return pickFrom(GENERIC_OPENERS[slot], avoid) ?? GENERIC_OPENERS[slot][0];
}

/**
 * 接话：先看对方说了什么（关键词），再接人设口头禅
 */
export function ambientReaction(style: string, lastText: string, avoid?: Set<string>): string {
  const key = (STYLE_SET.has(style) ? style : 'warm') as PersonaStyle;
  const text = (lastText ?? '').slice(0, 120);
  for (const topic of TOPIC_REACTIONS) {
    if (!topic.re.test(text)) continue;
    const line = pickFrom(topic.lines, avoid);
    if (line) return line;
  }
  return pickFrom(STYLE_REACTIONS[key], avoid) ?? STYLE_REACTIONS[key][0];
}

// 机器人之间的搭话：一个人开了话题，其他人附和一句，原说话的人再回一句
// 目的不是聊出内容，是让人看到「有人在接」，群看起来是活的
export type BanterRole = 'follow' | 'reply';

const BANTER_FOLLOW: Record<PersonaStyle, string[]> = {
  warm: [
    '我也在，就是不知道说什么。',
    '在的，刚看到。',
    '有人说话就好，我也冒个泡。',
    '嗯，都还在呢。',
    '我也想接一句，正好有人先开口了。',
  ],
  playful: [
    '看，还是有人憋不住的。',
    '我就说这群里有人。',
    '在的在的，刚才在偷看。',
    '有人开口了，我来凑一句。',
    '安静这么久，终于有动静了。',
  ],
  calm: [
    '在，刚忙完一段。',
    '嗯，都在。',
    '有人问就有人说，正常。',
    '我也说一句，别显得太冷清。',
    '听到了，先应一声。',
  ],
  curious: [
    '我也想问这个。',
    '正好，我也想听听。',
    '那你们呢，怎么想的？',
    '我先说，我也有同样的疑问。',
    '有人接上就热闹了。',
  ],
  bookish: [
    '一句也算把气氛点起来了。',
    '有人应声，群里就有了活气。',
    '我在，正好路过看看。',
    '安静久了，确实该有句话。',
    '听着还挺有意思。',
  ],
  foodie: [
    '在，刚吃完。',
    '说到这个我就精神了。',
    '我在，刚扒了两口饭。',
    '我先去倒杯水，别散啊。',
    '这个话题我喜欢。',
  ],
  chill: [
    '在，慢慢聊。',
    '我也冒个泡，继续摸鱼。',
    '有人说话，我就跟着听。',
    '不着急，一句一句来。',
    '正好歇会儿。',
  ],
  techy: [
    '在，刚跑完一段。',
    '我也来看看。',
    '有人开个头就好办。',
    '听着像是要聊起来了。',
    '我先应一声，继续忙。',
  ],
};

const BANTER_REPLY: Record<PersonaStyle, string[]> = {
  warm: [
    '是吧，我就随口问一句。',
    '嗯，有人应一声就挺好。',
    '都辛苦了，别太赶。',
    '那就好，我还怕没人理我。',
    '有你们在就不冷清。',
  ],
  playful: [
    '看吧，我就知道会有人回。',
    '行，那我这话题没白开。',
    '还有人醒着，放心了。',
    '我这算成功破冰了吧。',
    '下次我不说话了，等你们。',
  ],
  calm: [
    '嗯，那就好。',
    '行，都还在就好。',
    '那就不多说了，各自忙。',
    '有人应就够了。',
    '知道了。',
  ],
  curious: [
    '那就从你先说？',
    '有人接话，我继续问。',
    '你们平时都这样吗？',
    '那我再问一句。',
    '正好，我也想听你的。',
  ],
  bookish: [
    '有回应就好，一句也算热闹。',
    '群里活过来一点了。',
    '那就这么聊着吧。',
    '话头接上了，挺好。',
    '安静被打断，也是件好事。',
  ],
  foodie: [
    '有人应，我就放心去吃了。',
    '那正好，边吃边聊。',
    '说到这儿我更饿了。',
    '等我吃完回来接着聊。',
    '那我先点单了。',
  ],
  chill: [
    '那就这么聊着。',
    '嗯，慢慢来。',
    '行，不急着散。',
    '有人搭话就轻松了。',
    '我先歇会儿，你们说。',
  ],
  techy: [
    '收到。',
    '那就继续。',
    '有人在就好办。',
    '行，有问题再说。',
    '我先记一下。',
  ],
};

/**
 * 机器人之间的搭话：
 * - follow：别人开的话题，我附和 / 追问一句
 * - reply：我刚才开的话题，有人应了，我回一句
 * 先尝试跟着上一条的内容走，接不上再用本风格的附和句。
 */
export function ambientBanter(
  style: string,
  lastText: string,
  role: BanterRole,
  avoid?: Set<string>,
): string {
  const key = (STYLE_SET.has(style) ? style : 'warm') as PersonaStyle;
  const text = (lastText ?? '').slice(0, 120);

  if (role === 'follow') {
    for (const topic of TOPIC_REACTIONS) {
      if (!topic.re.test(text)) continue;
      const line = pickFrom(topic.lines, avoid);
      if (line) return line;
    }
  }

  const pool = role === 'follow' ? BANTER_FOLLOW[key] : BANTER_REPLY[key];
  return pickFrom(pool, avoid) ?? pool[0];
}

/**
 * 带一句对方原话的回应：用在对方抛了问题、群里却没人接的时候
 */
export function ambientEcho(style: string, lastText: string): string | null {
  const text = (lastText ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length < 4 || text.length > 60) return null;
  // 去掉句尾标点：模板里会自己加，避免出现「……吗？」？这种双标点
  const snippet = text.slice(0, 18).replace(/[，,。.、！!？?~～\s]+$/, '');
  const key = (STYLE_SET.has(style) ? style : 'warm') as PersonaStyle;
  const templates: Record<PersonaStyle, string[]> = {
    warm: [`「${snippet}」这个我也有点好奇。`, `关于「${snippet}」，我也想知道。`],
    playful: [`「${snippet}」？这话信息量有点大 😂`, `等等，「${snippet}」是怎么回事。`],
    calm: [`「${snippet}」，可以先说说背景。`, `「${snippet}」这事，急不来。`],
    curious: [`「${snippet}」后来怎么样了？`, `我也想问问「${snippet}」。`],
    bookish: [`「${snippet}」，听着就有故事。`, `「${snippet}」这句挺有意思。`],
    foodie: [`「${snippet}」听着就饿了。`, `「${snippet}」，先说吃的。`],
    chill: [`「${snippet}」啊，慢慢说。`, `「${snippet}」，我也在琢磨。`],
    techy: [`「${snippet}」，有具体例子吗？`, `「${snippet}」这个可以展开说说。`],
  };
  return pickFrom(templates[key]) ?? null;
}

/** 是否像「在问人」：句末有问号或疑问词，适合接一句 */
export function looksLikeQuestion(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t) return false;
  return /[?？]\s*$/.test(t) || /(吗|呢|怎么|为什么|咋|多少|有没有|谁|什么时候)\s*$/.test(t);
}
