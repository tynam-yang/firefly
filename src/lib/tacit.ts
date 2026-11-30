// 默契度测验的题库与评分逻辑：题库、抽题、算分与结论文案。
// 体量很大，只给服务端（API 路由）用；展示用的分类常量在 tacit-meta.ts，
// 客户端组件必须引那一个，否则整份题库会被打进浏览器包。
//
// 玩法：出卷人先按自己的真实想法作答，再把链接发给对方；对方同样按自己作答。
// 两人答案一致得一题分，全部答完即出默契分。题目按分类各有侧重，避免五类共用一套题。

import { FRIEND_EXTRA } from './tacit-bank/friend';
import { BROTHER_EXTRA } from './tacit-bank/brother';
import { SISTER_EXTRA } from './tacit-bank/sister';
import { COUPLE_EXTRA } from './tacit-bank/couple';
import { NET_EXTRA } from './tacit-bank/net';

import { tacitCategoryMeta, type TacitCategory } from './tacit-meta';

export type { TacitCategory, TacitCategoryMeta } from './tacit-meta';
export {
  TACIT_CATEGORIES,
  TACIT_CATEGORY_KEYS,
  isTacitCategory,
  tacitCategoryMeta,
} from './tacit-meta';

export type TacitQuestion = {
  id: string;
  text: string;
  options: string[];
};

/** 一份问卷固定 8 题：长度刚好，既能看出差异又不会把人答烦 */
export const TACIT_QUESTION_COUNT = 8;

export type BankItem = [text: string, options: [string, string, string, string]];

// 每个分类 22 道题，创建时随机抽 8 道。
// 题目都写成「你……」，两人各自按自己的习惯选，一致即默契。
const CORE_QUESTIONS: Record<TacitCategory, BankItem[]> = {
  friend: [
    ['周末突然多出一天假，你最想做什么？', ['宅家躺平', '约人出门', '补觉打游戏', '说走就走']],
    ['一起吃饭结账时，你通常是？', ['抢着买单', '各付各的', '轮流请客', '谁约的谁买']],
    ['朋友失恋来找你，你会？', ['陪着一起吐槽', '拉出去喝酒', '帮他分析原因', '安静陪着']],
    ['你更容易记住朋友的？', ['生日', '口味偏好', '口头禅', '搞笑糗事']],
    ['和朋友闹别扭后，你通常？', ['主动先开口', '等对方先来', '装作没事', '冷战到底']],
    ['一起出去玩，你负责什么？', ['做攻略', '管钱算账', '拍照记录', '跟着走就行']],
    ['朋友借了钱一直没还，你会？', ['直接开口要', '旁敲侧击提醒', '算了不要了', '看金额大小']],
    ['你最受不了朋友哪一点？', ['总迟到', '临时放鸽子', '爱炫耀', '消息不回']],
    ['凌晨两点朋友喊你吃宵夜？', ['立刻出门', '看当天心情', '劝他早点睡', '装睡不回']],
    ['你觉得好朋友多久不联系也没关系？', ['一周', '一个月', '半年', '一年以上']],
    ['生日你更希望收到？', ['实用礼物', '手写卡片', '一起吃顿饭', '转账红包']],
    ['朋友做了让你不舒服的事，你会？', ['当场说出来', '私下讲清楚', '憋在心里', '慢慢疏远']],
    ['朋友聚会时你更像？', ['气氛担当', '安静听众', '负责张罗', '中途溜走']],
    ['朋友遇到麻烦，第一时间会？', ['找你商量', '自己扛着', '找别人帮忙', '先发个朋友圈']],
    ['你和朋友最常一起做什么？', ['吃饭', '看电影', '逛街', '在家躺着']],
    ['朋友送的礼物不合心意，你会？', ['直接说出来', '笑着收下', '转送给别人', '找机会用起来']],
    ['朋友突然说要来你家，你？', ['马上收拾', '来就来吧', '委婉拒绝', '约在外面见']],
    ['你更喜欢哪种相处方式？', ['天天黏在一起', '偶尔见一面', '有事才联系', '线上聊得多']],
    ['朋友换工作来征求你意见，你会？', ['先恭喜再说', '问清细节', '劝他想清楚', '让他自己决定']],
    ['一起旅行时谁定行程？', ['我来做主', '对方做主', '一起商量', '走到哪算哪']],
    ['朋友在群里拿你开玩笑，你会？', ['跟着自嘲', '回怼回去', '心里有点不舒服', '私聊和他说']],
    ['朋友搬新家，你会送？', ['一盆绿植', '一个红包', '家居小物', '请他吃一顿']],
  ],
  brother: [
    ['兄弟被人欺负了，你会？', ['立刻站他这边', '先问清来龙去脉', '劝他忍一忍', '帮他找人撑腰']],
    ['一起打游戏连输几把，你？', ['先甩锅', '拉着他复盘', '再来一局', '不玩了']],
    ['兄弟创业找你借钱，你会？', ['能借就借', '量力而行', '不借但帮想办法', '直接拒绝']],
    ['你们之间最常出现的一句话是？', ['走，整点？', '别急，慢慢来', '这顿我请', '你懂的']],
    ['兄弟恋爱后很少联系你，你？', ['完全理解', '有点失落', '主动约他', '拿他开玩笑']],
    ['一起喝酒，通常谁先倒下？', ['我先倒', '他先倒', '差不多同时', '我们都不喝']],
    ['兄弟做错了事，你会？', ['当面骂他', '帮他兜住', '告诉别人', '不管不问']],
    ['你们的默契通常体现在？', ['一个眼神就懂', '同时说出同一句话', '点菜口味一致', '一起沉默也不尴尬']],
    ['兄弟找你帮忙但你正忙，你会？', ['放下手头的事', '约个时间再帮', '帮他介绍别人', '直接说没空']],
    ['你最看重兄弟的哪一点？', ['讲义气', '靠谱', '有趣', '上进']],
    ['多年不见的兄弟突然联系你？', ['秒回', '先寒暄几句', '先问什么事', '直接约见面']],
    ['兄弟结婚时，你会？', ['当伴郎', '随个大红包', '帮忙张罗', '人到就行']],
    ['兄弟问你借钱但你也没钱，你会？', ['直说没钱', '先借点给他', '帮他找别人', '请他吃顿饭']],
    ['一起看比赛输了，你会？', ['骂两句就过', '一晚上不高兴', '复盘到半夜', '完全无所谓']],
    ['兄弟被人误会，你会？', ['站出来帮他解释', '让他自己说', '私下安慰他', '不掺和']],
    ['你们平时多久聚一次？', ['每周', '每月', '逢年过节', '看情况']],
    ['兄弟让你帮忙圆个谎，你会？', ['帮', '不帮', '看是什么事', '先问清楚']],
    ['兄弟减肥失败，你会？', ['笑他两句', '鼓励他继续', '陪他一起练', '请他吃顿好的']],
    ['你们一起出门谁开车？', ['我来开', '他来开', '换着开', '直接打车']],
    ['兄弟跟你说了个秘密，你？', ['烂在肚子里', '偶尔说漏嘴', '转头就忘', '会告诉另一半']],
    ['兄弟遇到感情问题，你会？', ['陪他喝酒', '给他讲道理', '帮他分析', '让他自己想']],
    ['你觉得兄弟之间最重要的是？', ['信任', '陪伴', '能一起玩', '关键时刻在']],
  ],
  sister: [
    ['逛街时你最上头的是？', ['试衣服', '买化妆品', '找好吃的', '拍照打卡']],
    ['姐妹发来新发型照片，你会？', ['先猛夸', '说实话', '先问价格', '回个表情包']],
    ['失恋时你最希望姐妹？', ['陪我哭一场', '陪我骂对方', '带我出去玩', '给我一点空间']],
    ['你们的聊天记录里最多的是？', ['表情包', '八卦消息', '各种链接', '长语音']],
    ['姐妹买了一个很贵的包，你会？', ['真心夸好看', '问多少钱', '说太贵了', '自己也想要']],
    ['一起拍照时你通常？', ['负责拍', '负责摆姿势', '负责修图', '负责挑照片']],
    ['姐妹迟到一个小时，你会？', ['真的生气', '已经习惯', '一直催她', '自己先逛']],
    ['你更愿意和姐妹分享？', ['感情的事', '工作的事', '家里的事', '心底的秘密']],
    ['你不喜欢姐妹的男朋友，会？', ['直说', '委婉提醒', '什么都不说', '再观察观察']],
    ['你理想的闺蜜旅行是？', ['去海边', '逛城市', '住民宿', '说走就走']],
    ['姐妹半夜emo找你，你会？', ['陪她聊到天亮', '直接打电话', '发段子逗她', '第二天再问']],
    ['你们平时多久见一次？', ['每周', '每月', '半年', '看缘分']],
    ['姐妹约你逛街但你不想出门，你会？', ['直接说不去', '改约下次', '硬着头皮去', '让她来家里']],
    ['你们一起看剧时，你？', ['疯狂讨论剧情', '安静看完', '边看边刷手机', '看着看着睡着']],
    ['姐妹恋爱了，你会？', ['第一时间打听', '等她自己说', '提醒她注意分寸', '拿她开玩笑']],
    ['姐妹发工资了，你们会？', ['一起庆祝', '让她请客', '互相送礼物', '各花各的']],
    ['你和姐妹吵架，通常因为？', ['说话太直', '临时放鸽子', '抢东西', '我们很少吵架']],
    ['姐妹想学新技能，你会？', ['陪她一起报班', '鼓励她去', '给她泼点冷水', '帮她查资料']],
    ['一起吃饭时谁点菜？', ['我来点', '她来点', '各点各的', '让服务员推荐']],
    ['姐妹心情不好但不说，你会？', ['追问到底', '安静陪着她', '拉她出去玩', '发消息问问']],
    ['你希望姐妹怎么称呼你？', ['亲昵的昵称', '直接叫全名', '叫外号', '叫什么都行']],
    ['姐妹和家里闹矛盾，你会？', ['站她这边', '两边都劝', '让她先冷静', '不插手']],
  ],
  couple: [
    ['约会时你通常是？', ['提前到', '踩点到', '迟到几分钟', '看当天情况']],
    ['吵架后你更希望？', ['立刻说开', '先冷静一下', '对方先低头', '抱一下就好']],
    ['纪念日你最看重？', ['仪式感', '一起吃顿饭', '一份礼物', '记得就好']],
    ['对方手机响了，你会？', ['完全不看', '随口问一句', '有点好奇', '出于信任不看']],
    ['周末约会你最想？', ['宅家', '逛街', '看电影', '短途旅行']],
    ['你更喜欢对方怎么表达爱？', ['直接说出口', '实际行动', '安静陪伴', '制造小惊喜']],
    ['花钱这件事上，你更偏向？', ['该省则省', '及时行乐', '提前计划', '看心情']],
    ['对方和异性朋友走得近，你会？', ['完全信任', '心里有点在意', '直接说出来', '暗中观察']],
    ['未来规划里你最在意？', ['定居哪座城市', '有没有房子', '各自的事业', '两个人在一起']],
    ['睡前的你们通常？', ['聊会儿天', '各玩各的手机', '一起看剧', '抱着就睡']],
    ['你希望多久见一次？', ['每天', '一周几次', '一周一次', '看各自安排']],
    ['对方忘了重要日子，你会？', ['真的生气', '提醒他一下', '算了不计较', '悄悄记一笔']],
    ['第一次见面，你更希望在哪？', ['咖啡店', '餐厅', '公园散步', '看电影']],
    ['你们的照片通常谁拍？', ['我拍对方', '对方拍我', '一起自拍', '找路人帮忙']],
    ['对方工作很累，你会？', ['做顿饭', '让他早点睡', '陪他吐槽', '不去打扰']],
    ['你想怎么过生日？', ['两个人安静过', '叫上朋友一起', '出去旅行', '不过也行']],
    ['对方突然说想见你，你会？', ['马上出发', '约在晚上', '看当天心情', '先问怎么了']],
    ['吵架时谁先冷静下来？', ['我', '对方', '差不多一起', '越吵越凶']],
    ['对方喜欢的东西你不感兴趣，你会？', ['陪着了解', '各玩各的', '试着喜欢', '直接说不喜欢']],
    ['你更喜欢哪种约会？', ['提前计划好', '随性走走', '宅在家里', '和朋友一起']],
    ['对方生病了，你会？', ['立刻赶过去', '远程叮嘱', '买药送过去', '让他多喝热水']],
    ['你希望对方记住你的？', ['喜好', '纪念日', '说过的话', '小习惯']],
  ],
  net: [
    ['网友突然发来一条语音，你会？', ['立刻听', '先转文字', '晚点再听', '先问什么事']],
    ['你觉得网上认识多久算熟人？', ['一周', '一个月', '半年', '聊得来就算']],
    ['网友约你线下见面，你会？', ['直接答应', '先视频确认', '带上朋友一起', '婉拒']],
    ['线上聊天你更常用？', ['纯文字', '表情包', '语音', '视频']],
    ['网友深夜找你倾诉，你会？', ['陪着聊下去', '听一会儿', '劝他早点睡', '第二天再回']],
    ['加了微信之后，你们？', ['还是经常聊', '偶尔聊两句', '只互相点赞', '躺在列表里']],
    ['网友的哪句话最让你上头？', ['「我懂你」', '认真夸你', '把你逗笑', '一句关心']],
    ['你会在网上分享什么？', ['日常碎片', '真实心情', '自己的作品', '什么都不发']],
    ['网友很久不回消息，你会？', ['再发一条', '安静等', '直接删掉', '完全无所谓']],
    ['网上遇到三观不合的人，你会？', ['认真争论', '直接拉黑', '转移话题', '默默退出']],
    ['你相信网友吗？', ['愿意相信', '半信半疑', '看具体是谁', '基本不信']],
    ['你觉得你们的默契最可能来自？', ['共同爱好', '相似经历', '同一种幽默', '差不多的作息']],
    ['你们的聊天通常从什么开始？', ['一个表情包', '在吗', '分享一条链接', '直接说事']],
    ['网友夸你好看，你会？', ['说声谢谢', '回夸一句', '发个哈哈', '觉得他在客套']],
    ['你会在网上用什么名字？', ['真名', '常用昵称', '英文名', '随便起一个']],
    ['网友分享生活，你会？', ['认真回应', '点个赞', '顺便聊聊自己', '看看就过']],
    ['你们会互相关注社交账号吗？', ['会', '只关注一个平台', '不会', '看关系深浅']],
    ['网友提出视频通话，你会？', ['直接接', '先整理一下自己', '找借口推掉', '语音就行']],
    ['你在网上会主动搭话吗？', ['经常', '偶尔', '很少', '从不']],
    ['网友送你小礼物，你会？', ['欣然收下', '回送一份', '有点为难', '礼貌拒绝']],
    ['你们最常聊的话题是？', ['工作', '兴趣爱好', '八卦', '生活琐事']],
    ['如果网友消失一段时间，你会？', ['问一句', '安静等着', '直接删掉', '无所谓']],
  ],
};
// 扩充题库用「题干|选项1,选项2,选项3,选项4」的紧凑格式存放，这里统一解析。
// 格式不对或与核心题重复的行直接跳过，坏数据不该让整个题库失效。
function parseBankLine(line: string): BankItem | null {
  const sep = line.indexOf('|');
  if (sep <= 0) return null;
  const text = line.slice(0, sep).trim();
  const options = line
    .slice(sep + 1)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!text || options.length !== 4) return null;
  return [text, options as [string, string, string, string]];
}

function mergeBank(core: BankItem[], extra: string[]): BankItem[] {
  const seen = new Set(core.map(([text]) => text));
  const next = [...core];
  for (const line of extra) {
    const item = parseBankLine(line);
    if (!item || seen.has(item[0])) continue;
    seen.add(item[0]);
    next.push(item);
  }
  return next;
}

const QUESTIONS: Record<TacitCategory, BankItem[]> = {
  friend: mergeBank(CORE_QUESTIONS.friend, FRIEND_EXTRA),
  brother: mergeBank(CORE_QUESTIONS.brother, BROTHER_EXTRA),
  sister: mergeBank(CORE_QUESTIONS.sister, SISTER_EXTRA),
  couple: mergeBank(CORE_QUESTIONS.couple, COUPLE_EXTRA),
  net: mergeBank(CORE_QUESTIONS.net, NET_EXTRA),
};

/** 每类题库规模，后台设置页与自检脚本会用到 */
export const TACIT_BANK_SIZES: Record<TacitCategory, number> = {
  friend: QUESTIONS.friend.length,
  brother: QUESTIONS.brother.length,
  sister: QUESTIONS.sister.length,
  couple: QUESTIONS.couple.length,
  net: QUESTIONS.net.length,
};

function shuffle<T>(list: T[]): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** 抽题：同一分类每次顺序与组合都不同，但题面固定，便于结果对比 */
export function pickTacitQuestions(
  category: TacitCategory,
  count: number = TACIT_QUESTION_COUNT,
): TacitQuestion[] {
  const bank = QUESTIONS[category] ?? QUESTIONS.friend;
  return shuffle(bank)
    .slice(0, Math.max(1, Math.min(count, bank.length)))
    .map(([text, options], index) => ({
      id: `${category}-${index}`,
      text,
      options: [...options],
    }));
}

/** 从数据库取出的 questions 字段解析；坏数据按空数组处理，面板会提示重新发卷 */
export function parseTacitQuestions(raw: string): TacitQuestion[] {
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => {
        const record = item as Partial<TacitQuestion> | null;
        if (!record || typeof record.text !== 'string' || !Array.isArray(record.options)) return null;
        return {
          id: String(record.id ?? ''),
          text: record.text,
          options: record.options.map((o) => String(o)),
        };
      })
      .filter((item): item is TacitQuestion => !!item);
  } catch {
    return [];
  }
}

/** 答案 JSON 解析：只保留落在选项范围内的整数，缺题用 -1 标记 */
export function parseTacitAnswers(raw: string | null, total: number): number[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return Array.from({ length: total }, (_, i) => {
      const value = Number(data[i]);
      return Number.isInteger(value) && value >= 0 ? value : -1;
    });
  } catch {
    return [];
  }
}

export type TacitRow = {
  text: string;
  aText: string;
  bText: string;
  match: boolean;
};

export type TacitResult = {
  score: number;
  total: number;
  percent: number;
  rows: TacitRow[];
};

/** 两人都交卷后结算：逐题比对，答案一致得一分 */
export function buildTacitResult(
  questions: TacitQuestion[],
  a: number[],
  b: number[],
): TacitResult {
  const rows: TacitRow[] = questions.map((q, i) => {
    const ai = a[i] ?? -1;
    const bi = b[i] ?? -1;
    return {
      text: q.text,
      aText: q.options[ai] ?? '未作答',
      bText: q.options[bi] ?? '未作答',
      match: ai >= 0 && ai === bi,
    };
  });
  const total = questions.length;
  const score = rows.filter((r) => r.match).length;
  return { score, total, percent: total ? Math.round((score / total) * 100) : 0, rows };
}

export type TacitVerdict = {
  band: string;
  title: string;
  text: string;
};

// 结论文案按分类各写一套：同样是 70 分，情侣和朋友听起来应该不一样
const VERDICT_TEXT: Record<TacitCategory, [string, string, string, string]> = {
  friend: [
    '你们像是共用一套生活节奏：吃什么、怎么玩、什么时候该退一步，几乎不用商量。',
    '大部分时候你们能想到一块儿去，偶尔的小分歧反而让相处更有意思。',
    '你们有各自舒服的方式，碰在一起需要一点磨合，但底子是合得来的。',
    '一个爱热闹一个爱安静也没关系，差异本身就是你们互相补充的地方。',
  ],
  brother: [
    '这已经不是默契，是过命的交情：一个眼神就知道对方要干嘛。',
    '关键时刻你们站得很齐，平时互相拆台，真有事谁都不会掉链子。',
    '你们性格差得有点多，但不妨碍有事时能互相兜住。',
    '各有各的路子，义气不一定靠答案一致来证明。',
  ],
  sister: [
    '你们是那种一个表情就能接住彼此的人，逛街试衣都能同步惊呼。',
    '大部分话题你们都能聊到一处，偶尔审美不同，正好互相安利。',
    '你们相处有自己的节奏，不用强求事事一致，愿意听对方说就很好。',
    '你们的喜好南辕北辙，但能成为姐妹，靠的从来不是一样。',
  ],
  couple: [
    '你们对生活的想象高度重合，连约会细节都能想到一起，很难得。',
    '大方向一致，小习惯各有偏好，这种搭配刚好能互相迁就。',
    '你们还处在互相了解的阶段，多聊聊那些不一样的选择，会更靠近。',
    '答案差得有点远，但差异不是问题，愿不愿意为对方调整才是。',
  ],
  net: [
    '隔着屏幕都能同步到这个程度，像是认识了很久的老网友。',
    '你们的频率挺合，抛出去的梗基本都能接住。',
    '线上相处还需要再熟悉，不过已经有不少能聊到一块儿的话题了。',
    '你们像是两个频道的人，但偶尔串台的那一下也挺有意思。',
  ],
};

/** 分数 → 结论：90/70/50 三档，低于 50 走最后一档 */
export function tacitVerdict(category: string, percent: number): TacitVerdict {
  const meta = tacitCategoryMeta(category);
  const texts = VERDICT_TEXT[meta.key];
  let index = 3;
  let band = '各有精彩';
  if (percent >= 90) {
    index = 0;
    band = '心有灵犀';
  } else if (percent >= 70) {
    index = 1;
    band = '相当默契';
  } else if (percent >= 50) {
    index = 2;
    band = '渐入佳境';
  }
  return { band, title: `${meta.label}默契 · ${band}`, text: texts[index] };
}

/** 分享链接：站内相对路径，前端补齐 origin */
export function tacitPath(token: string): string {
  return `/tacit/${token}`;
}
