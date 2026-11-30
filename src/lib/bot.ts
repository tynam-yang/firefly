// 景天小助手：固定身份的系统机器人
// - 在公共大群中，被 @ 时按固定规则回复
// - 每天在公共大群发一条「我是机器人、能做什么」的提示

import { prisma } from './prisma';
import { getWorkSchedule, isWorkingHours, isWorkDay } from './work-hours';
import { getBotSettings, type BotSettings } from './bot-settings';
import { ambientEcho, ambientReaction, looksLikeQuestion } from './ambient-lines';
import { IDIOM_POOL } from './idiom-data';
import { JOKES } from './joke-data';
import { RIDDLES, type Riddle } from './riddle-data';
import { BRAIN_TEASERS } from './brain-teaser-data';
import {
  CHECK_IN_POINTS,
  CHAIN_POINTS,
  RIDDLE_POINTS,
  DAILY_CHAIN_LIMIT,
  DAILY_RIDDLE_LIMIT,
  DAILY_ROB_LIMIT,
  awardGamePoints,
  checkIn,
  findFriendByName,
  findUserByName,
  getBalance,
  getCheckInProfile,
  getLeaderboard,
  getMyRank,
  getPointUser,
  giftPoints,
  robPoints,
  type PointUser,
} from './points';
import {
  EXP_RULES,
  TITLE_LEVELS,
  getTitle,
  getTitleLeaderboard,
  getTitleProfile,
} from './titles';
import { getWeatherByCity, getWeatherByIp } from './weather';
import {
  holidayOn,
  nextHoliday,
  nextHolidayByName,
  daysUntilWeekend,
} from './holiday-data';
import { fortuneText } from './fortune';
import { publish } from './realtime';

export const BOT_NAME = '景天小助手';
export const PUBLIC_GROUP_ID = 'public-firefly';

// 日历 / 节日 / 放假 / 周末相关触发词（isImplicitCommand 与 buildBotReply 共用，避免漏匹配）
const CALENDAR_RE =
  /(节日|节假日|放假|过节|倒计时|周末|周几|星期几|几号|还有几天|还有多久|距离.*还有|距.*还有|过年|多久.*节|什么时候.*节)/;

// 猜谜语（字谜）与脑筋急转弯是两套题库：触发词分开，出题只从各自库取
const BRAIN_RE = /(脑筋急转弯|急速?转弯|脑筋.*转|考考我|出个题)/;
const RIDDLE_RE = /(猜谜语|猜谜|谜语|谜题|猜一猜|猜字谜|字谜|猜个字|猜一个字|打一字|出个谜)/;
// 「下一题」这类接着出的指令：沿用上一次玩的分类
const NEXT_RIDDLE_RE = /(下一题|换一题|再来一题|再出一题|再来个题|换一个题|再出一个)/;
type RiddlePool = 'riddle' | 'brain';

// 当前开启的能力列表（随后台设置变化）
function capabilityList(settings: BotSettings) {
  const list: string[] = [];
  if (settings.chat) list.push('陪你唠嗑、打招呼');
  if (settings.chat) list.push('随机匿名速聊（注册用户，匹配当天登录过的伙伴）');
  if (settings.games) list.push('成语接龙、猜谜语、脑筋急转弯、讲笑话');
  if (settings.points) list.push('积分：签到、送好友积分、每天 5 次打劫、积分排行');
  if (settings.points) list.push('头衔：签到 / 互动 / 游戏攒成长值升级，发「头衔规则」看等级表');
  if (settings.featureGuide) list.push('介绍群功能（发图、引用、@成员、群公告）');
  if (settings.timeReport) list.push('报时、提醒下班倒计时');
  if (settings.collectIssue) list.push('收集问题并转告管理员');
  if (settings.weather) list.push('查天气（报城市名或直接问天气）');
  if (settings.calendar) list.push('查日期、节日倒计时、放假安排');
  if (settings.fortune) list.push('今日运势 / 抽签');
  if (settings.activity) list.push('群活跃度速览');
  if (settings.welcome) list.push('新成员入群自动欢迎');
  return list;
}

// 每日提示的固定开头：用于判断「今天是否已发过」，避免改文案后重复发送
const DAILY_HINT_HEAD = '大家好，我是景天小助手 🤖 一个住在群里的机器人。';

function dailyHintText(settings: BotSettings) {
  const capabilities = capabilityList(settings);
  return `${DAILY_HINT_HEAD}

每个上班日我都会来报到一次，顺便介绍下自己：
· 想找我聊天，直接 @景天小助手
· 签到、打劫、查积分、玩成语接龙等指令，直接发送即可，不用 @我
· 我会：${capabilities.join('；')}
· 有问题也可以 @我，我会记录下来转告管理员，也可以点头像 →「反馈 / 举报」

我是机器人，回复由固定规则生成，请多包涵~`;
}

// 成语词库：共 3 万条，前 600 条为高频常用成语（用于开局），其余用于校验与接龙
const IDIOM_COMMON_COUNT = 600;
const IDIOM_SET = new Set(IDIOM_POOL);
// 首字 → 候选成语，接龙时按尾字直接取，避免每次全量过滤
const IDIOM_BY_FIRST = new Map<string, string[]>();
for (const idiom of IDIOM_POOL) {
  const list = IDIOM_BY_FIRST.get(idiom[0]);
  if (list) list.push(idiom);
  else IDIOM_BY_FIRST.set(idiom[0], [idiom]);
}

// 成语接龙状态：按会话保存，多人共玩一条龙
type ChainState = {
  last: string;
  used: Set<string>;
  expiresAt: number;
  // 本局专属的到期定时器：到点立即结束并播报，不依赖下一条消息
  timer?: ReturnType<typeof setTimeout>;
};
// 无人响应超时：机器人出题后 3 分钟内没人接龙，本局自动结束
const CHAIN_TTL = 3 * 60 * 1000; // 3 分钟
// 巡检间隔：兜底扫描（定时器被系统吞掉/时钟跳变时保证仍会结束）
const CHAIN_SWEEP_INTERVAL = 15 * 1000; // 15 秒

/**
 * 牌桌状态必须挂在 globalThis 上：
 * 开发模式热更新、以及 Next 把 lib 打进多个 chunk 时，同一个文件可能有多份模块实例，
 * 如果状态保存在模块作用域里，定时器扫到的是旧实例的 Map，新开的局永远扫不到，
 * 于是表现为「只有用户再发一条消息，才惰性发现超时」。共用同一份存储才能根治。
 */
const chainGlobal = globalThis as unknown as {
  __fireflyChainGames?: Map<string, ChainState>;
  __fireflyChainSweeper?: ReturnType<typeof setInterval>;
};

function chainStore(): Map<string, ChainState> {
  if (!chainGlobal.__fireflyChainGames) chainGlobal.__fireflyChainGames = new Map();
  return chainGlobal.__fireflyChainGames;
}

/** 播报「本局自动结束」：不写入任何玩家，只发一条机器人消息并广播 */
async function announceChainTimeout(conversationId: string, last: string) {
  try {
    const settings = await getBotSettings();
    if (!settings.enabled || !settings.games) return;
    const bot = await ensureBotUser();
    await prisma.message.create({
      data: {
        conversationId,
        senderId: bot.id,
        content: `成语接龙 3 分钟没人接，本局自动结束啦～上一个成语是「${last}」。想再玩说「成语接龙」。`,
      },
    });
    await prisma.conversation
      .update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
      .catch(() => {});
    publish({ type: 'message', conversationId });
    publish({ type: 'conversation' });
  } catch {
    // 播报失败不影响状态清理
  }
}

/** 给一局挂上（或重置）到期定时器：每接一次龙都往后顺延 3 分钟 */
function scheduleChainTimer(conversationId: string, state: ChainState) {
  if (state.timer) clearTimeout(state.timer);
  const delay = Math.max(0, state.expiresAt - Date.now());
  const timer = setTimeout(() => finishChainOnTimeout(conversationId), delay);
  // 不阻止进程退出
  timer.unref?.();
  state.timer = timer;
}

/**
 * 一局到点结束：先原子地从存储里摘掉（并发/巡检重复触发时只有第一个生效），
 * 再让机器人主动播报。不依赖任何后续用户消息。
 */
function finishChainOnTimeout(conversationId: string) {
  const store = chainStore();
  const state = store.get(conversationId);
  if (!state) return;
  // 期间有人接上了龙（到期时间被顺延），重新挂定时器等下一轮
  if (state.expiresAt > Date.now()) {
    scheduleChainTimer(conversationId, state);
    return;
  }
  store.delete(conversationId);
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = undefined;
  }
  void announceChainTimeout(conversationId, state.last);
}

/** 结束一局（用户喊停 / 分出胜负 / 机器人接不上）：清状态并撤掉定时器 */
function endChain(conversationId: string) {
  const state = chainStore().get(conversationId);
  if (state?.timer) clearTimeout(state.timer);
  chainStore().delete(conversationId);
}

/** 接龙成功或换一个：刷新 3 分钟倒计时 */
function touchChain(conversationId: string, state: ChainState) {
  state.expiresAt = Date.now() + CHAIN_TTL;
  scheduleChainTimer(conversationId, state);
}

/** 兜底巡检：定时器是主要路径，这里只处理漏网之鱼 */
function sweepExpiredChains() {
  const now = Date.now();
  for (const [conversationId, state] of chainStore()) {
    if (state.expiresAt <= now) finishChainOnTimeout(conversationId);
  }
}

// 确保巡检定时器只启动一次（全局单例；回调读取的是 globalThis 上的牌桌，不会扫空）
function ensureChainSweeper() {
  if (chainGlobal.__fireflyChainSweeper) return;
  chainGlobal.__fireflyChainSweeper = setInterval(sweepExpiredChains, CHAIN_SWEEP_INTERVAL);
  // 不阻止进程退出
  chainGlobal.__fireflyChainSweeper.unref?.();
}

// 猜谜语 / 脑筋急转弯
type RiddleState = { riddle: Riddle; pool: RiddlePool; expiresAt: number };
const riddleGames = new Map<string, RiddleState>();
// 记住会话上次玩的是哪套题：答对或揭晓后再说「下一题」，仍出同类题
const lastRiddlePool = new Map<string, RiddlePool>();
const RIDDLE_TTL = 30 * 60 * 1000; // 30 分钟

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

// 同一会话内避免重复：记录最近抽到的 200 条，保证 200 次内不出现重复
const RECENT_PICK_LIMIT = 200;
const recentPicks = new Map<string, { joke: string[]; riddle: string[]; brain: string[] }>();

function pickFresh<T>(
  list: T[],
  key: string,
  kind: 'joke' | 'riddle' | 'brain',
  idOf: (item: T) => string,
): T {
  if (recentPicks.size > 500) recentPicks.clear();
  const state = recentPicks.get(key) ?? { joke: [], riddle: [], brain: [] };
  recentPicks.set(key, state);
  const recent = state[kind];
  const fresh = list.filter((item) => !recent.includes(idOf(item)));
  const chosen = pick(fresh.length ? fresh : list);
  recent.unshift(idOf(chosen));
  const keep = Math.min(RECENT_PICK_LIMIT, Math.max(1, list.length - 1));
  if (recent.length > keep) recent.length = keep;
  return chosen;
}

function getChain(key: string) {
  const state = chainStore().get(key);
  if (!state) return null;
  if (state.expiresAt <= Date.now()) {
    // 定时器被吞掉时的兜底：用户下一条消息触发，同样走统一的结束流程（清理 + 播报）
    finishChainOnTimeout(key);
    return null;
  }
  return state;
}

function startChain(key: string) {
  // 开局即启动超时巡检（单例，重复调用无副作用）
  ensureChainSweeper();
  // 开局只用常用成语，并优先选尾字还有下文的，避免一开局就卡死
  const common = IDIOM_POOL.slice(0, IDIOM_COMMON_COUNT);
  const alive = common.filter((idiom) => (IDIOM_BY_FIRST.get(idiom.slice(-1)) ?? []).length > 0);
  const last = pick(alive.length ? alive : common);
  const state: ChainState = {
    last,
    used: new Set([last]),
    expiresAt: Date.now() + CHAIN_TTL,
  };
  // 开局先清掉同会话的残留（含旧定时器），避免上一局的定时器把新局误杀
  endChain(key);
  chainStore().set(key, state);
  // 开局即挂到期定时器：3 分钟没人接，机器人自己出来收尾
  scheduleChainTimer(key, state);
  return state;
}

function nextChainIdiom(state: ChainState, char: string) {
  const candidates = (IDIOM_BY_FIRST.get(char) ?? []).filter(
    (idiom) => !state.used.has(idiom),
  );
  if (!candidates.length) return null;
  // 按「尾字还能接多少条」打分，在前 5 名里随机：既不容易走进死路，又保留变化
  const scored = candidates
    .map((idiom) => ({
      idiom,
      score: (IDIOM_BY_FIRST.get(idiom.slice(-1)) ?? []).filter(
        (next) => next !== idiom && !state.used.has(next),
      ).length,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => item.idiom);
  return pick(scored.length ? scored : candidates);
}

function getRiddle(key: string) {
  const state = riddleGames.get(key);
  if (!state) return null;
  if (state.expiresAt < Date.now()) {
    riddleGames.delete(key);
    return null;
  }
  return state;
}

// 答案判定：不要求逐字一致——意思对上、核心内容说出来就算对（如「榨汁」＝「榨成果汁」）
// - 去掉语气词与套话（吧 / 呢 / 我觉得 / 答案是…），只看实际内容
// - 单字答案（「水」「人」）仍要求完全一致，避免「水枪」被判成「水」
// - 多字答案：一方包含另一方，或核心字互相覆盖，都算答对
const ANSWER_NOISE = /[的了在把被就都也还又很太最吗呢吧啊呀哈嘛哦噢啦咯~～。，、！？!?,.\s"'“”‘’（）()【】\[\]…·]/g;
const ANSWER_LEAD =
  /^(答案|正确答案|我觉得|我认为|我猜|应该是|是不是|会不会|就是|肯定是|大概是|估计是|可能是|这是|那是|答案是|是)+/;

/** 归一化一句答案：只去掉空白与标点，保留每个字（兜底用，避免单字答案被清空） */
function lightAnswer(text: string) {
  return (text ?? '').toLowerCase().replace(/@\S+/g, '').replace(/[\s。，、！？!?,."'“”‘’（）()【】\[\]…·~～]/g, '');
}

/** 归一化一句答案：去语气词、去「我觉得」这类前缀，便于按内容比对 */
export function normalizeAnswer(text: string) {
  return lightAnswer(text).replace(ANSWER_NOISE, '').replace(ANSWER_LEAD, '');
}

/** 标准答案与用户答案是否算同一条：包含关系 + 核心字覆盖 */
function answerHit(keyword: string, guess: string) {
  if (!keyword) return false;
  if (keyword === guess) return true;
  // 单字答案必须完全一致
  if (keyword.length === 1) return false;
  if (guess.length < 2) return false;
  // 一方包含另一方：「榨成果汁」/「榨汁」、「祖孙三人」/「祖孙三人吃饭」
  if (keyword.includes(guess) || guess.includes(keyword)) return true;
  // 核心字覆盖：用户说的字全在标准答案里（榨汁 ⊂ 榨成果汁），或反之
  if (Math.abs(keyword.length - guess.length) <= 6) {
    const keyChars = new Set(keyword);
    const guessChars = new Set(guess);
    const guessCovered = [...guessChars].every((c) => keyChars.has(c));
    const keyCovered = [...keyChars].every((c) => guessChars.has(c));
    if (guessCovered || keyCovered) return true;
  }
  return false;
}

// 单字答案要求完全一致，避免「手机」误判成「手」
function matchesRiddleGuess(riddle: Riddle, body: string) {
  // 两种归一化都试：宽松版负责「意思对上」，轻量版兜住「的」「是」这类单字答案
  const guesses = [normalizeAnswer(body), lightAnswer(body)].filter(Boolean);
  if (!guesses.length) return false;
  return riddle.keywords.some((k) => {
    const keys = [normalizeAnswer(k), lightAnswer(k)].filter(Boolean);
    return keys.some((key) => guesses.some((guess) => answerHit(key, guess)));
  });
}

// 同一天同一会话只检查一次，避免轮询时反复查库
const dailyCache = new Set<string>();
// 机器人已经加入过的群，避免轮询时反复 upsert
const membershipCache = new Set<string>();
// 机器人用户只创建一次；失败时清空以便重试
let botPromise: Promise<{ id: number }> | null = null;

export async function ensureBotUser() {
  if (!botPromise) {
    botPromise = (async () => {
      // 兼容历史数据：按 isBot 标记查找，而不是依赖固定 ID。
      // 注意必须带上名字：群里还有一批「陪聊机器人」也是 isBot，
      // 只按 isBot 取会拿到其中某个陪聊人设，小助手的身份就串了。
      const existing = await prisma.user.findFirst({
        where: { isBot: true, name: BOT_NAME },
      });
      if (existing) {
        return existing;
      }
      return prisma.user.create({
        data: {
          name: BOT_NAME,
          role: 'employee',
          isGuest: false,
          isBot: true,
          botKind: 'assistant',
        },
      });
    })().catch((err) => {
      botPromise = null;
      throw err;
    });
  }
  return botPromise;
}

/** 把机器人加入指定群（仅公共大群使用） */
export async function ensureBotMembership(conversationId: string) {
  if (conversationId !== PUBLIC_GROUP_ID) return;
  if (membershipCache.has(conversationId)) return;
  const bot = await ensureBotUser();
  await prisma.groupMember.upsert({
    where: {
      conversationId_userId: { conversationId, userId: bot.id },
    },
    update: {},
    create: { conversationId, userId: bot.id, role: 'member' },
  });
  membershipCache.add(conversationId);
}

function clockText(d: Date) {
  return d.toLocaleTimeString('zh-CN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 把毫秒差转成「X 小时 Y 分钟」
function durationText(ms: number) {
  const total = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} 小时 ${m} 分钟` : `${m} 分钟`;
}

// 报时 + 下班/上班倒计时
async function workStatusReply(at: string) {
  const now = new Date();
  const { isWorking, nextChangeAt, nextChangeLabel } = await getWorkSchedule();
  // 不关闭、或规则里没有任何开放时段时没有切换时间，别在这里解引用空值
  if (!nextChangeAt) {
    return isWorking
      ? `${at}现在是 ${clockText(now)}，平台全天开放，景天一直在线 🌿`
      : `${at}现在是 ${clockText(now)}，当前不在开放时段 🌿`;
  }
  const remain = durationText(nextChangeAt.getTime() - now.getTime());

  if (isWorking) {
    return `${at}现在是 ${clockText(now)}，距离 ${clockText(nextChangeAt)} 下班还有 ${remain} ⏳\n再坚持一下，景天陪你一起倒计时～`;
  }
  return `${at}现在是 ${clockText(now)}，${nextChangeLabel === '上班' ? `${clockText(nextChangeAt)} 上班前还有 ${remain}，先歇一会儿` : '已经下班啦'} ☕\n下班后景天就打烊了 🌿`;
}

// 群功能小抄：发图、引用、@成员、群公告
function featureGuide(at: string) {
  return `${at}群功能小抄来啦 📖
· 发图：点输入框旁的图片按钮，或直接粘贴 / 拖入图片，确认后跟文字一起发
· 引用：点一下任意消息气泡，即可引用回复
· @成员：输入 @ 选择成员；单击头像插入 @，双击头像发起私聊
· 群公告：在群聊顶部公告栏查看，景天大群的公告由管理员发布`;
}

// 从「北京天气」「上海气温怎么样」里提取城市名；指代当地的词返回空（走 IP 定位）
function extractCity(text: string): string {
  const cleaned = text.replace(/@\s*(景天小助手|小助手)/g, '');
  if (/(我这儿|我这|当地|本地|这里|这儿|我所在|我现在|所在城市)/.test(cleaned)) return '';
  const m = cleaned.match(/([\u4e00-\u9fa5A-Za-z]{2,8}?)\s*(?:天气|气温|温度|天气预报|下雨|带伞)/);
  if (m) {
    const c = m[1]
      .replace(/(的|了|吗|呢|啊|呀|吧|今天|明天|现在|当前|请问|帮我|查一下|查|看看)/g, '')
      .trim();
    if (c.length >= 2) return c;
  }
  return '';
}

// 天气回复：指定城市则查城市，否则按 IP 归属地查
async function weatherReply(at: string, text: string, ip?: string): Promise<string> {
  const city = extractCity(text);
  const w = city ? await getWeatherByCity(city) : ip ? await getWeatherByIp(ip) : null;
  if (!w) {
    return city
      ? `${at}暂时查不到「${city}」的天气，换个城市名试试？`
      : `${at}我暂时定位不到你的位置，告诉我城市名吧，比如「北京天气」～`;
  }
  // 不同数据源字段完整度不同，只展示有值的项
  const parts: string[] = [];
  if (w.temp != null) parts.push(`${w.temp}℃`);
  if (w.feelsLike != null) parts.push(`体感 ${w.feelsLike}℃`);
  if (w.high != null && w.low != null) parts.push(`${w.low}~${w.high}℃`);
  const main =
    `${at}${w.icon} ${w.city}：${w.desc}` + (parts.length ? `，${parts.join(' / ')}` : '');

  const subs: string[] = [];
  if (w.humidity != null) subs.push(`湿度 ${w.humidity}%`);
  if (w.windText) subs.push(w.windText);
  else if (w.wind != null) subs.push(`风速 ${w.wind} km/h`);
  if (/雨/.test(w.desc)) subs.push('记得带伞 ☂️');
  return subs.length ? `${main}\n${subs.join('，')}` : main;
}

// 日历 / 节日 / 放假 / 周末 回复
async function calendarReply(at: string, text: string): Promise<string> {
  const now = new Date();
  const todayStr = now.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  // 单纯问今天几号 / 星期几
  if (
    /(星期几|周几|几号|今天是)/.test(text) &&
    !/(节日|放假|过节|周末|倒计时)/.test(text)
  ) {
    return `${at}今天是 ${todayStr}。`;
  }
  const lines: string[] = [
    `今天是 ${todayStr}${(await isWorkDay(now)) ? '（工作日）' : '（休息日）'}`,
  ];
  const todays = holidayOn(now);
  if (todays) lines.push(`🎉 今天是${todays}！`);
  // 指定节日倒计时
  const named = text.match(/(春节|元旦|清明|劳动节|端午|中秋|国庆|元宵|圣诞)/);
  if (named) {
    const nh = nextHolidayByName(named[1], now);
    if (nh && nh.days > 0) lines.push(`距离${nh.name}（${nh.date}）还有 ${nh.days} 天`);
  } else {
    const next = nextHoliday(now);
    if (next && !next.isToday) {
      lines.push(`距离下一个节日「${next.name}」还有 ${next.days} 天`);
    }
  }
  const we = daysUntilWeekend(now);
  lines.push(we > 0 ? `距离周末还有 ${we} 天` : '今天就是周末，好好休息～');
  return `${at}${lines.join('\n')}`;
}

// 群活跃度速览：今日消息数 / 发言人数 / 发言榜
async function activityReply(at: string, conversationId: string): Promise<string> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const where = { conversationId, createdAt: { gte: start } };
  const [msgCount, speakerRows, topRows] = await Promise.all([
    prisma.message.count({ where }),
    prisma.message.groupBy({ by: ['senderId'], where }),
    prisma.message.groupBy({
      by: ['senderId'],
      where,
      _count: { _all: true },
      orderBy: { _count: { senderId: 'desc' } },
      take: 5,
    }),
  ]);
  const counts = topRows.map((r) => ({ id: r.senderId, n: r._count._all }));
  let list = '（还没有人发言）';
  if (counts.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: counts.map((c) => c.id) } },
      select: { id: true, name: true },
    });
    const nameMap = new Map(users.map((u) => [u.id, u.name]));
    list = counts
      .map((c, i) => `${i + 1}. ${nameMap.get(c.id) ?? '未知'} ${c.n} 条`)
      .join('\n');
  }
  return (
    `${at}📊 今日群活跃度（景天大群）：\n` +
    `今日消息 ${msgCount} 条，${speakerRows.length} 人发言\n\n` +
    `今日发言榜：\n${list}`
  );
}

// 游客引导：链接部分由聊天页渲染成「点击此处一键注册」，不直接暴露地址
const GUEST_UPGRADE_TIP = '👉 注册后消息和群都会保留，/register?from=bot';

// 头衔 / 成长值：规则、排行榜、我的头衔
async function titleReply(at: string, text: string, userId?: number): Promise<string> {
  const wantsRank = /(排名|排行|榜|第一|谁最)/.test(text);
  const wantsRule = /(规则|说明|怎么|如何|获取|升级|等级表|列表|介绍|有哪些)/.test(text);

  if (wantsRank) {
    const list = await getTitleLeaderboard(10);
    if (list.length === 0) return `${at}还没有人上榜，快去签到积累成长值吧～`;
    const lines = list
      .map(
        (u, i) =>
          `${i + 1}. ${u.name} — ${u.title.name} Lv.${u.title.level}（${u.exp} 成长值）`,
      )
      .join('\n');
    return `${at}🏆 头衔排行榜（按成长值）：\n${lines}`;
  }

  if (wantsRule) {
    const ladder = TITLE_LEVELS.map((l) => `Lv.${l.level} ${l.name} — ${l.exp}`).join('\n');
    return (
      `${at}👑 头衔等级规则（按成长值）：\n${ladder}\n\n` +
      `成长值获取：\n` +
      `· 每日签到 +${EXP_RULES.checkIn}（连续每满 7 天额外 +${EXP_RULES.streakBonus}）\n` +
      `· 群内发言 +${EXP_RULES.interaction}（每天前 ${EXP_RULES.interactionDailyLimit} 条）\n` +
      `· 游戏得分 +${EXP_RULES.game}\n` +
      `成长值越高头衔越高，发「头衔」看自己的等级，发「头衔排名」看排行榜。`
    );
  }

  if (!userId) {
    return `${at}你现在是游客，注册后签到、互动就能积累成长值、提升头衔～\n发「头衔规则」查看完整等级表。\n${GUEST_UPGRADE_TIP}`;
  }

  const [{ title, rank }, profile] = await Promise.all([
    getTitleProfile(userId),
    getCheckInProfile(userId),
  ]);
  const badgeLine =
    profile.badges.length > 0
      ? `🎖️ 成就 ${profile.badges.length} 个：${profile.badges
          .map((b) => `${b.icon}${b.name}`)
          .join('、')}`
      : '🎖️ 还没有成就，签到就能点亮第一个徽章';
  return [
    `${at}👑 你的头衔：${title.name} Lv.${title.level}`,
    title.next
      ? `成长值 ${title.exp} / ${title.next.exp}（距「${title.next.name}」还差 ${title.remain}）`
      : `成长值 ${title.exp}（已满级）`,
    `全站头衔排名：第 ${rank} 名`,
    `🔥 连续签到 ${profile.streak} 天 · 累计 ${profile.total} 天`,
    badgeLine,
  ].join('\n');
}

// 游戏积分提示：游客不给分；当日达到上限时提示
async function gameBonus(
  user: PointUser | null,
  amount: number,
  reason: string,
  dailyLimit: number,
) {
  if (!user || user.isGuest) return '';
  const result = await awardGamePoints(user.id, amount, reason, dailyLimit);
  if (result.awarded > 0) return `（积分 +${result.awarded}，当前 ${result.points} 分）`;
  if (result.capped) return '（今日该游戏积分已达上限）';
  return '';
}

// 取消息里最后一个 @ 后面的昵称（允许昵称后直接跟文字）
function mentionedName(text: string) {
  const cleaned = text.replace(/@\s*(景天小助手|小助手)/g, '');
  const index = cleaned.lastIndexOf('@');
  if (index < 0) return '';
  return cleaned.slice(index + 1).trim();
}

// 解析消息里 @ 的注册好友
async function resolveMentionedFriend(text: string) {
  return findFriendByName(mentionedName(text));
}

// 解析消息里 @ 的任意用户（含游客），用于给出更准确的提示
async function resolveMentionedUser(text: string) {
  return findUserByName(mentionedName(text));
}

/**
 * 不需要 @机器人 也能触发的明确指令
 * 只放行「签到 / 打劫 / 送积分 / 积分排行 / 游戏 / 报时 / 帮助」这类独立指令，
 * 日常闲聊仍需要 @机器人，避免机器人在群里对每条消息都搭话。
 */
function isImplicitCommand(text: string, conversationId: string): boolean {
  const body = text
    .replace(/@\s*(景天小助手|小助手)/g, '')
    .replace(/[\s，。！？、,.!?~～]/g, '');
  if (!body) return false;
  // 去掉 @昵称 这类片段后的纯指令文本，例如「@小明 打劫」→「打劫」
  const plain = text
    .split(/\s+/)
    .filter((token) => token && !token.startsWith('@'))
    .join('')
    .replace(/[\s，。！？、,.!?~～]/g, '');
  const hasMention = /@/.test(text);

  // 签到 / 打卡
  if (/^(签到|打卡|签到一下|打个卡|我要签到|我来签到|帮我签到)$/.test(plain)) return true;

  // 打劫 / 抢劫：单独说「打劫」，或 @了某人并带有打劫指令
  if (/^(我要|帮我)?(打劫|抢劫)(一下|吧|了|啊)?$/.test(plain)) return true;
  if (
    hasMention &&
    /(打劫|抢劫)(一下|吧|了|啊)?$/.test(body) &&
    !/(别|不要|没有|被|遭|抢我|抢走)/.test(body)
  ) {
    return true;
  }

  // 送积分：需要同时 @好友
  if (hasMention && /(送|赠|转)/.test(plain) && /积分/.test(plain)) return true;

  // 查询积分 / 排名 / 排行榜
  if (/^(查|看看|我的)?(积分|排名|排行榜|榜单)$/.test(plain)) return true;
  if (/^积分(排行榜|排名)$/.test(plain)) return true;

  // 游戏指令
  if (/(成语接龙|玩接龙|来局接龙)/.test(plain)) return true;
  // 猜谜语 / 脑筋急转弯：两套题库各自触发
  if (BRAIN_RE.test(plain) || RIDDLE_RE.test(plain)) return true;
  // 「下一题」只在已经玩过某一套题时才响应（不用 @）
  if (
    NEXT_RIDDLE_RE.test(plain) &&
    (getRiddle(conversationId) || lastRiddlePool.has(conversationId))
  ) {
    return true;
  }
  if (/^(讲个?笑话|来个笑话|说个笑话)$/.test(plain)) return true;
  // 接龙进行中：四个字直接当作接龙答案
  if (getChain(conversationId) && /^[\u4e00-\u9fff]{4}$/.test(plain)) return true;
  // 接龙进行中：下一个 / 换个，由机器人换一个成语继续
  if (
    getChain(conversationId) &&
    /^(下一个|下一条|换一个|换个|换一个成语|再来一个|换一个吧)$/.test(plain)
  ) {
    return true;
  }
  // 脑筋急转弯进行中：短句直接当作答案
  if (
    getRiddle(conversationId) &&
    plain.length > 0 &&
    plain.length <= 12 &&
    !/[?？]/.test(text)
  ) {
    return true;
  }
  // 「答案」只在有题目等待揭晓时才响应
  if (/答案/.test(plain) && getRiddle(conversationId)) return true;

  // 接龙进行中的收尾指令：停止 / 重开，不必再 @机器人
  if (
    getChain(conversationId) &&
    /^(不玩了|不玩|别玩了|别接了|不接了|停止|停一下|停下|结束|结束吧|退出接龙|退出|取消|stop|重新开始|重开)$/.test(
      plain,
    )
  ) {
    return true;
  }

  // 报时 / 下班倒计时：单独说「下班」也要回一句倒计时
  if (
    /^(几点了?|现在几点|报个?时|还有多久下班|几点下班|下班倒计时|下班|下班了|下班啦|我下班了)$/.test(
      plain,
    )
  ) {
    return true;
  }

  // 功能介绍
  if (/^(你是谁|你能做什么|能做什么|会什么|帮助|help|怎么用)$/.test(plain)) return true;

  // 天气查询
  if (/(天气|气温|温度|天气预报|下雨|带伞)/.test(plain)) return true;

  // 日历 / 节日 / 放假 / 周末
  if (CALENDAR_RE.test(plain)) return true;

  // 今日运势 / 抽签
  if (/(运势|抽签|今日运势|今天运气|算一卦|卦象|运气|手气)/.test(plain)) return true;

  // 群活跃度速览
  if (
    /(活跃度|今日活跃|群里.*活跃|谁最活跃|今日发言|今天.*发言|群里多少人|今天多少人|今天.*消息|群里.*消息)/.test(
      plain,
    )
  )
    return true;

  // 头衔 / 成长值 / 等级
  if (/(头衔|称号|成长值|等级|段位)/.test(plain)) return true;

  return false;
}

/** 是否属于机器人指令：@机器人，或无需 @ 的明确指令 */
export function isBotCommandText(text: string, conversationId: string): boolean {
  return (
    /@\s*(景天小助手|小助手)/.test(text) || isImplicitCommand(text, conversationId)
  );
}

/** 规则回复：根据 @ 的内容给出不同回答（积分功能需要注册用户，游客不参与） */
export async function buildBotReply(
  text: string,
  senderName: string,
  conversationId = '',
  senderId?: number,
  ip?: string,
): Promise<string | null> {
  const settings = await getBotSettings();
  // 总开关关闭时不产生任何回复
  if (!settings.enabled) return null;

  const name = senderName || '朋友';
  const t = text.replace(/\s+/g, '');
  const at = `@${name} `;
  // 去掉 @ 前缀和标点，得到用户实际输入的内容
  const body = text
    .replace(/@\s*(景天小助手|小助手)/g, '')
    .replace(/[\s，。！？、,.!?~～]/g, '');
  const idiom = /^[\u4e00-\u9fff]{4}$/.test(body) ? body : '';
  const chain = conversationId ? getChain(conversationId) : null;

  // ——— 积分相关（仅注册用户，游客不参与）———
  const pointUser = senderId ? await getPointUser(senderId) : null;
  const isGuest = !pointUser || pointUser.isGuest;
  // 游客参与积分相关操作时，按具体玩法给出明确提示
  const guestTip = (action: string) =>
    `${at}你现在是游客，还不能${action}。注册后就能签到、打劫、玩游戏赚积分啦～\n${GUEST_UPGRADE_TIP}`;
  // 游戏照常能玩，只在积分位置提示游客不参与
  const guestGameNote = isGuest ? '（游客不参与积分，注册后每局都能赚积分）' : '';

  // 每日签到
  if (/(签到|打卡)/.test(t)) {
    if (!settings.points) return null;
    if (isGuest) return guestTip('签到领积分');
    const result = await checkIn(pointUser!.id);
    if (!result.ok) {
      // 账号异常
      if (result.reason === 'nouser') return guestTip('签到领积分');
      // 今天已签到：展示当前状态
      const title = getTitle(result.exp);
      return (
        `${at}今天已经签到过啦～当前 ${result.points} 分。\n` +
        `🔥 连续签到 ${result.streak} 天 · 累计 ${result.total} 天　👑 ${title.name} Lv.${title.level}\n` +
        `明天再来～`
      );
    }
    const title = getTitle(result.exp);
    const bonusText = result.bonus > 0 ? `，连续奖励 +${result.bonus}` : '';
    const lines = [
      `${at}✅ 签到成功，积分 +${CHECK_IN_POINTS}${bonusText}，成长值 +${result.expGain}，当前 ${result.points} 分。`,
      `🔥 连续签到 ${result.streak} 天 · 累计 ${result.total} 天`,
      title.next
        ? `👑 头衔：${title.name} Lv.${title.level}（距「${title.next.name}」还差 ${title.remain} 成长值）`
        : `👑 头衔：${title.name} Lv.${title.level}（已满级）`,
    ];
    if (result.unlocked.length > 0) {
      lines.push(
        `🎖️ 解锁成就：${result.unlocked.map((b) => `${b.icon}${b.name}`).join('、')}`,
      );
    }
    return lines.join('\n');
  }

  // 头衔 / 成长值 / 等级规则与排名
  if (/(头衔|称号|成长值|等级|段位)/.test(t)) {
    if (!settings.points) return null;
    return titleReply(at, t, isGuest ? undefined : pointUser?.id);
  }

  // 打劫好友：每天 5 次，随机抢到或损失积分
  if (/(打劫|抢劫)/.test(t)) {
    if (!settings.points) return null;
    if (isGuest) return guestTip('打劫好友抢积分');
    const friend = await resolveMentionedFriend(text);
    if (!friend) {
      const someone = await resolveMentionedUser(text);
      if (someone && someone.id === pointUser!.id) {
        return `${at}打劫自己可不行 😂`;
      }
      if (someone) {
        return `${at}${someone.name} 还是游客，打劫不到积分。等 TA 注册后再来～`;
      }
      return `${at}想打劫谁？@一位注册好友试试，例如「@小明 打劫」或「打劫 @小明」。`;
    }
    if (friend.id === pointUser!.id) {
      return `${at}打劫自己可不行 😂`;
    }
    const result = await robPoints(pointUser!.id, friend);
    if (result.kind === 'limit') {
      return `${at}今天的 ${DAILY_ROB_LIMIT} 次打劫已经用完啦，明天再来～`;
    }
    if (result.kind === 'empty') {
      return `${at}${friend.name} 穷得叮当响，一分没抢到 😅 今日剩余 ${result.remaining} 次。`;
    }
    if (result.kind === 'success') {
      return `${at}💥 打劫成功！从 ${friend.name} 那里抢到 ${result.amount} 分，当前 ${result.points} 分。今日剩余 ${result.remaining} 次。`;
    }
    return `${at}😭 打劫失败，被 ${friend.name} 反手教育，扣了 ${result.amount} 分，当前 ${result.points} 分。今日剩余 ${result.remaining} 次。`;
  }

  // 送积分给好友
  if (/(送|赠|转).*积分|积分.*(送|赠|转)/.test(t)) {
    if (!settings.points) return null;
    if (isGuest) return guestTip('送积分给好友');
    const friend = await resolveMentionedFriend(text);
    const amountText = text
      .replace(/@\s*(景天小助手|小助手)/g, '')
      .match(/(\d+)/);
    const amount = amountText ? Number(amountText[1]) : 0;

    if (!friend) {
      return `${at}想送给谁？格式例如：「送 10 积分给 @好友」。`;
    }
    if (friend.id === pointUser!.id) {
      return `${at}不能送给自己哦～`;
    }
    if (!amount || amount < 1) {
      return `${at}请告诉我要送多少积分，例如「送 10 积分给 @${friend.name}」。`;
    }
    const points = await giftPoints(pointUser!.id, friend.id, friend.name, amount);
    if (points === null) {
      return `${at}积分不够啦，你当前只有 ${await getBalance(pointUser!.id)} 分。`;
    }
    return `${at}🎁 已送给 ${friend.name} ${amount} 分，你现在还剩 ${points} 分。`;
  }

  // 查询积分 / 排行榜
  if (/(积分|排名|排行榜|榜单)/.test(t)) {
    if (!settings.points) return null;
    if (isGuest) return guestTip('查看积分和排行榜');
    if (/(排名|排行榜|榜单)/.test(t)) {
      const [mine, top] = await Promise.all([
        getMyRank(pointUser!.id),
        getLeaderboard(10),
      ]);
      const list = top
        .map((u, index) => `${index + 1}. ${u.name} ${u.points} 分`)
        .join('\n');
      return `${at}🏆 积分排行榜：\n${list}\n\n你当前 ${mine.points} 分，排名第 ${mine.rank} 名。`;
    }
    const mine = await getMyRank(pointUser!.id);
    const [{ title }, profile] = await Promise.all([
      getTitleProfile(pointUser!.id),
      getCheckInProfile(pointUser!.id),
    ]);
    return (
      `${at}你当前有 ${mine.points} 分，积分排名第 ${mine.rank} 名。\n` +
      `👑 头衔：${title.name} Lv.${title.level}（成长值 ${title.exp}）\n` +
      `🔥 连续签到 ${profile.streak} 天 · 累计 ${profile.total} 天\n` +
      `直接发「签到」+${CHECK_IN_POINTS} 分，玩成语接龙 / 猜谜语 / 脑筋急转弯也能赚积分～`
    );
  }

  // 重置密码：机器人不碰账号安全，统一引导找管理员
  if (/(重置密码|重设密码|改密码|修改密码|找回密码|密码忘了|忘记密码|密码丢了)/.test(t)) {
    return `${at}密码我没法直接帮你重置，请联系管理员进行重置。`;
  }

  // 群内反馈 / 举报：放在打招呼、功能介绍之前，避免被「你好」「功能」等关键词抢先回复
  if (/(举报|反馈|问题|故障|bug|报错|建议|投诉|管理员)/i.test(t)) {
    if (!settings.collectIssue) return null;
    const issue = text.replace(/@\s*(景天小助手|小助手)/g, '').trim();
    // 内容太短时先问清具体问题，不要谎称已经记录
    if (issue.length < 4) {
      return `${at}想反馈或举报什么？把具体情况直接发给我，我会记录下来转告管理员～`;
    }
    return `${at}收到，已经记录成反馈，管理员会在后台看到并处理。\n想补充截图或查看回复，可以点头像 →「反馈 / 举报」。`;
  }

  // 群功能具体玩法：发图 / 引用 / @成员 / 群公告
  if (/(发图|发图片|上传图片|怎么引用|引用消息|@成员|圈人|群公告|公告)/.test(t)) {
    if (!settings.featureGuide) return null;
    return featureGuide(at);
  }
  if (/(你是谁|介绍|你能做什么|能干什么|会什么|功能|帮助|help|怎么用)/i.test(t)) {
    const capabilities = capabilityList(settings);
    if (capabilities.length === 0) {
      return `${at}我是${BOT_NAME} 🤖 现在管理员把我所有功能都关掉啦，暂时只能在这里发呆。`;
    }
    return `${at}我是${BOT_NAME} 🤖 群里的固定机器人。\n我能做这些：\n· ${capabilities.join('\n· ')}\n可以直接发指令，闲聊时 @我 就行～`;
  }
  if (/(你好|您好|嗨|hi|hello|在吗|早上好|下午好|晚上好)/i.test(t)) {
    if (!settings.chat) return null;
    return `${at}在的～我是${BOT_NAME}，一个住在群里的机器人。想聊天、玩游戏，@我 就行 🤖`;
  }

  // 成语接龙：开始 / 重开
  if (/(成语接龙|玩接龙|来局接龙)/.test(t) || (chain && /(重新开始|重开)/.test(t))) {
    if (!settings.games) return null;
    if (!conversationId) {
      return `${at}这里玩不了接龙，去景天大群 @我 试试～`;
    }
    const state = startChain(conversationId);
    return `${at}成语接龙开始！我先来：${state.last}\n请接一个「${state.last.slice(-1)}」字开头的四字成语～（3 分钟没人接会自动结束）`;
  }
  // 结束接龙：停止、结束、取消等说法都可以
  if (
    chain &&
    /(不玩了|不玩|别玩了|别接了|不接了|停止|停一下|停下|结束|结束吧|退出接龙|退出|取消|stop)/i.test(t)
  ) {
    if (!settings.games) return null;
    endChain(conversationId);
    return `${at}好的，这局接龙结束～想再玩就说「成语接龙」。`;
  }

  // 脑筋急转弯 / 猜谜语：两套题库分开出题，「下一题」沿用上一次的分类
  const wantBrain = BRAIN_RE.test(t);
  const wantRiddle = RIDDLE_RE.test(t);
  if (wantBrain || wantRiddle || NEXT_RIDDLE_RE.test(t)) {
    if (!settings.games) return null;
    const pending = conversationId ? getRiddle(conversationId) : null;
    const pool: RiddlePool = wantBrain
      ? 'brain'
      : wantRiddle
        ? 'riddle'
        : (pending?.pool ?? lastRiddlePool.get(conversationId) ?? 'brain');
    const list = pool === 'brain' ? BRAIN_TEASERS : RIDDLES;
    const riddle = pickFresh(list, conversationId, pool, (r) => r.question);
    if (conversationId) {
      riddleGames.set(conversationId, {
        riddle,
        pool,
        expiresAt: Date.now() + RIDDLE_TTL,
      });
      if (lastRiddlePool.size > 500) lastRiddlePool.clear();
      lastRiddlePool.set(conversationId, pool);
    }
    const label = pool === 'brain' ? '脑筋急转弯' : '猜字谜';
    return `${at}🤔 ${label}：${riddle.question}\n直接猜，或回复「答案」揭晓～`;
  }
  // 揭晓答案
  if (/(答案|公布|揭晓|不知道)/.test(t)) {
    if (!settings.games) return null;
    const state = conversationId ? getRiddle(conversationId) : null;
    if (state) {
      riddleGames.delete(conversationId);
      return `${at}💡 答案：${state.riddle.answer}\n再来一题就说「下一题」～`;
    }
    return `${at}现在没有待揭晓的题目～想玩就说「脑筋急转弯」或「猜谜语」。`;
  }

  // 讲笑话
  if (/(笑话|逗我|乐子|无聊)/.test(t)) {
    if (!settings.games) return null;
    return `${at}😄 ${pickFresh(JOKES, conversationId, 'joke', (j) => j)}\n还想听就说「讲个笑话」。`;
  }

  // 报时 + 下班倒计时
  if (/(几点|时间|报时|下班|倒计时|上班时间)/.test(t)) {
    if (!settings.timeReport) return null;
    return await workStatusReply(at);
  }

  // ——— 天气查询 ———
  if (/(天气|气温|温度|天气预报|下雨|带伞)/.test(t)) {
    if (!settings.weather) return null;
    return weatherReply(at, text, ip);
  }

  // ——— 日历 / 节日 / 放假 / 周末 ———
  if (CALENDAR_RE.test(t)) {
    if (!settings.calendar) return null;
    return await calendarReply(at, text);
  }

  // ——— 今日运势 / 抽签 ———
  if (/(运势|抽签|今日运势|今天运气|算一卦|卦象|运气|手气)/.test(t)) {
    if (!settings.fortune) return null;
    return `${at}${fortuneText(senderId ?? 0)}`;
  }

  // ——— 群活跃度速览 ———
  if (
    /(活跃度|今日活跃|群里.*活跃|谁最活跃|今日发言|今天.*发言|群里多少人|今天多少人|今天.*消息|群里.*消息)/.test(
      t,
    )
  ) {
    if (!settings.activity) return null;
    return activityReply(at, conversationId);
  }

  if (/(谢谢|感谢|辛苦|thx|thanks)/i.test(t)) {
    if (!settings.chat) return null;
    return `${at}不客气～能帮上忙就好，记得多摸鱼少加班 🐟`;
  }
  // 陪你唠嗑：情绪、吃饭、疲惫、摸鱼等日常话题
  if (/(累|好烦|烦躁|困|难过|emo|压力|焦虑|不开心|郁闷|崩溃|撑不住)/i.test(t)) {
    if (!settings.chat) return null;
    return `${at}${pick([
      '抱抱，辛苦啦～先深呼吸一下，别把自己逼太紧。',
      '我虽然帮不上大忙，但可以听你唠两句，说说怎么啦？',
      '今天已经做得很好了，剩下的交给明天吧。',
    ])} 🫂\n下班后记得好好休息。`;
  }
  if (/(吃什么|午饭|晚饭|饿|奶茶|咖啡|外卖)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}${pick([
      '先去吃饭，饿着肚子想不出好点子～',
      '这个世纪难题我也答不上来，但我投热乎的饭菜一票。',
      '少喝点咖啡，多喝热水 🍵',
    ])}`;
  }
  if (/(摸鱼|加班|打工|搬砖|打工魂)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}${pick([
      '摸鱼是打工人的正当权益，但别被领导抓到 🐟',
      '加班可以，记得让领导看见；不划算的班咱不硬加。',
      '搬砖归搬砖，下班铃一响我就提醒你跑。',
    ])}`;
  }
  if (/(夸我|表扬|厉害|优秀|棒|牛)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}那必须的！${name} 今天也很棒 ✨`;
  }
  if (/(哈哈|嘿嘿|笑死|好笑)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}${pick(['看把你乐的 😄', '笑得这么开心，是不是摸到鱼了？', '嘿嘿，开心就好～'])}`;
  }
  if (/(晚安|睡了|去睡|休息了)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}晚安～早点休息，明天见 🌙`;
  }
  if (/(早安|早上好)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}早安 ☀️ 新的一天也要记得吃早饭～`;
  }
  if (/(在干嘛|干嘛呢|忙什么|无聊|陪我聊)/.test(t)) {
    if (!settings.chat) return null;
    return `${at}我在群里值班呀 🤖 可以陪你唠嗑、玩成语接龙、猜谜语、脑筋急转弯，或者给你报个下班倒计时～`;
  }
  // 接龙进行中：校验用户接的成语
  if (chain && settings.games) {
    // 「下一个 / 换个」：机器人再出一个成语，换新的尾字继续
    if (/^(下一个|下一条|换一个|换个|换一个成语|再来一个|换一个吧)$/.test(body)) {
      const lastChar = chain.last.slice(-1);
      const next = nextChainIdiom(chain, lastChar);
      if (!next) {
        endChain(conversationId);
        return `${at}「${lastChar}」字开头的成语我想不出新的啦，这局算你赢～\n再来一局说「成语接龙」～`;
      }
      chain.used.add(next);
      chain.last = next;
      touchChain(conversationId, chain);
      return `${at}好，换一个：${next}\n轮到你了，请接「${next.slice(-1)}」字开头的成语～`;
    }
    if (idiom) {
      const lastChar = chain.last.slice(-1);
      if (!IDIOM_SET.has(idiom)) {
        return `${at}「${idiom}」不在我的成语词库里，换个常见的四字成语试试～`;
      }
      if (chain.used.has(idiom)) {
        return `${at}「${idiom}」已经用过啦，换一个「${lastChar}」开头的成语～`;
      }
      if (!idiom.startsWith(lastChar)) {
        return `${at}要接在上一个成语「${chain.last}」的尾字「${lastChar}」后面哦，换一个「${lastChar}」开头的成语～`;
      }
      chain.used.add(idiom);
      const bonus = settings.points
        ? (await gameBonus(pointUser, CHAIN_POINTS, '成语接龙', DAILY_CHAIN_LIMIT)) ||
          guestGameNote
        : '';
      const next = nextChainIdiom(chain, idiom.slice(-1));
      if (!next) {
        endChain(conversationId);
        return `${at}🎉 你赢了！${bonus}「${idiom.slice(-1)}」字开头的成语我接不上了。\n再来一局就说「成语接龙」～`;
      }
      chain.used.add(next);
      chain.last = next;
      touchChain(conversationId, chain);
      return `${at}✅ 接得漂亮：${idiom}${bonus}\n我接：${next}\n轮到你了，请接「${next.slice(-1)}」字开头的成语～`;
    }
    // 接龙进行中，但输入不是四字成语时给个提示
    if (body.length > 0 && body.length <= 12 && !/[?？]/.test(text)) {
      return `${at}接龙进行中～上一个成语是「${chain.last}」，请接一个「${chain.last.slice(-1)}」字开头的四字成语。`;
    }
  }

  // 脑筋急转弯进行中：简单猜答案
  const riddleState = conversationId ? getRiddle(conversationId) : null;
  if (settings.games && riddleState && body.length > 0 && body.length <= 12) {
    const hit = matchesRiddleGuess(riddleState.riddle, body);
    if (hit) {
      riddleGames.delete(conversationId);
      const poolLabel = riddleState.pool === 'brain' ? '脑筋急转弯' : '猜谜语';
      const bonus = settings.points
        ? (await gameBonus(pointUser, RIDDLE_POINTS, poolLabel, DAILY_RIDDLE_LIMIT)) ||
          guestGameNote
        : '';
      return `${at}🎉 答对了！${bonus}答案就是：${riddleState.riddle.answer}\n再来一题就说「下一题」～`;
    }
    return `${at}不对哦，再想想～回复「答案」看正确答案。`;
  }

  // 兜底闲聊：固定指令之外的话也按关键词接一句
  const small = settings.chat ? smallTalk(body, at) : null;
  if (small) return small;

  const tips: string[] = [];
  if (settings.chat) tips.push('陪你唠嗑');
  if (settings.games) tips.push('玩成语接龙 / 猜谜语 / 脑筋急转弯 / 讲笑话');
  if (settings.timeReport) tips.push('看下班倒计时');
  if (settings.points) tips.push('查积分');
  const snippet = body.replace(/@\S+/g, '').slice(0, 14);
  return `${at}${
    snippet ? `「${snippet}」这个我还接不太上，` : ''
  }${tips.length ? `不过我可以${tips.join('、')}，` : ''}也可以问我「能做什么」看看。`;
}

// 兜底闲聊：补充前面规则没覆盖到的日常说法，尽量贴合语境
function smallTalk(body: string, at: string) {
  if (!body) return null;
  const say = (s: string) => `${at}${s}`;

  if (/(对不起|抱歉|不好意思|sorry)/.test(body)) {
    return say('没关系，不用放在心上～');
  }
  if (/(再见|拜拜|先走了|我走了|下班回家|88)/.test(body)) {
    return say('好，路上小心～有事随时回来找我。');
  }
  if (/(开心|高兴|太好了|顺利|舒服)/.test(body)) {
    return say('看你心情不错，我也跟着高兴～');
  }
  if (/(星期几|几号|今天.*(周|号)|明天.*(周|号))/.test(body)) {
    const today = new Date().toLocaleDateString('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    });
    return say(`今天是 ${today}。`);
  }
  if (/(bug|报错|代码|需求|开会|会议|老板|上线|测试)/i.test(body)) {
    return say('听着像是一场硬仗。不方便在群里说的话，发「反馈 + 内容」，我记下来转给管理员。');
  }
  return null;
}

/**
 * 群消息命中机器人指令时，生成一条机器人回复
 * @机器人 一定会响应；签到、打劫等明确指令不 @机器人 也会响应
 */
export async function maybeBotReply(opts: {
  conversationId: string;
  text: string;
  senderName: string;
  senderId?: number;
  replyToId?: string;
  ip?: string;
}) {
  if (opts.conversationId !== PUBLIC_GROUP_ID) return null;
  if (!isBotCommandText(opts.text, opts.conversationId)) return null;

  const settings = await getBotSettings();
  if (!settings.enabled) return null;

  // 群内提问 / 反馈：落库成反馈记录，管理员在后台可见
  if (settings.collectIssue) {
    await collectIssue(opts).catch(() => {});
  }

  const reply = await buildBotReply(
    opts.text,
    opts.senderName,
    opts.conversationId,
    opts.senderId,
    opts.ip,
  );
  // 对应功能已关闭时不回复
  if (!reply) return null;

  const bot = await ensureBotUser();
  const message = await prisma.message.create({
    data: {
      conversationId: opts.conversationId,
      senderId: bot.id,
      content: reply,
      replyToId: opts.replyToId ?? null,
    },
  });
  await prisma.conversation
    .update({ where: { id: opts.conversationId }, data: { updatedAt: new Date() } })
    .catch(() => {});
  return message;
}

// 匿名速聊里明显在「使唤机器人」的词：这类走规则，其余按闲聊处理
const SPEED_CHAT_COMMAND_RE =
  /(@\s*(景天小助手|小助手)|签到|积分|余额|排行|成语|谜语|笑话|天气|时间|日期|帮助|能做什么|规则|反馈|打劫|赠送|头衔|等级)/;

/**
 * 陪聊人设口吻的一句话：只在后台开启了陪聊机器人时生效。
 * 匿名速聊里没有真人可匹配时，用它把话头接住，读起来像同事随口一说。
 */async function personaLiteReply(settings: BotSettings, text: string) {
  if (!settings.ambientEnabled || settings.ambientCount <= 0) return null;
  const body = (text ?? '').trim();
  // 「嗯」「哦」「😂」这种不接，避免变成抢话
  if (body.length < 2) return null;

  const rows = await prisma.botPersona.findMany({
    where: { enabled: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    take: Math.min(settings.ambientCount, 10),
    select: { style: true },
  });
  if (!rows.length) return null;

  const style = rows[Math.floor(Math.random() * rows.length)].style;
  const line =
    (looksLikeQuestion(body) ? ambientEcho(style, body) : null) ??
    ambientReaction(style, body);
  return line || null;
}

/**
 * 匿名速聊兜底：没有可匹配的伙伴时，机器人在匿名速聊私聊里陪用户聊天
 * 复用群聊机器人规则，回复写入 PrivateMessage 表
 * 规则答不上来时，用陪聊人设的口吻接一句，避免像在跟客服对话框说话
 */
export async function speedChatBotReply(opts: {
  conversationId: string;
  text: string;
  senderId: number;
  senderName: string;
  ip?: string;
}) {
  const settings = await getBotSettings();
  if (!settings.enabled) return null;

  // 明确的指令照旧走规则（签到、成语、天气…）；闲聊优先用人设口吻，
  // 规则答不上来再退回小助手的固定话术，避免匿名聊天像在跟客服对话框说话
  const commandLike = SPEED_CHAT_COMMAND_RE.test(opts.text);
  const askRules = () =>
    buildBotReply(opts.text, opts.senderName, opts.conversationId, opts.senderId, opts.ip);

  const reply = commandLike
    ? await askRules()
    : ((await personaLiteReply(settings, opts.text)) ?? (await askRules()));
  if (!reply) return null;

  // 私聊场景不需要「@昵称」前缀
  const prefix = `@${opts.senderName} `;
  const content = reply.startsWith(prefix) ? reply.slice(prefix.length) : reply;

  const bot = await ensureBotUser();
  const message = await prisma.privateMessage.create({
    data: {
      senderId: bot.id,
      receiverId: opts.senderId,
      conversationId: opts.conversationId,
      content,
    },
  });
  await prisma.conversation
    .update({ where: { id: opts.conversationId }, data: { updatedAt: new Date() } })
    .catch(() => {});
  publish({ type: 'message', conversationId: opts.conversationId });
  return message;
}

/**
 * 新成员入群欢迎：幂等（每人只欢迎一次），落库为机器人消息并 WS 广播
 * 用 welcomedAt 条件更新做原子去重：只有第一个把 welcomedAt 从 null 改成时间的请求会继续发消息
 */
export async function ensureWelcomeMessage(
  conversationId: string,
  userId: number,
  userName: string,
) {
  if (conversationId !== PUBLIC_GROUP_ID) return;
  // 非上班日 / 下班后不主动打招呼：群里没人，欢迎语只会变成隔夜噪音
  if (!(await isWorkingHours())) return;
  try {
    const settings = await getBotSettings();
    if (!settings.enabled || !settings.welcome) return;

    // 原子标记：并发入群时只有一个请求 count===1，避免重复欢迎
    const marked = await prisma.groupMember.updateMany({
      where: { conversationId, userId, welcomedAt: null },
      data: { welcomedAt: new Date() },
    });
    if (marked.count === 0) return;

    await ensureBotMembership(conversationId);
    const bot = await ensureBotUser();
    const name = (userName || '新朋友').trim();
    const text =
      `欢迎 @${name} 加入景天大群 🎉\n` +
      `我是景天小助手 🤖 @我 就能聊天，发「签到」领积分，说「能做什么」看我都会啥～`;
    await prisma.message.create({
      data: { conversationId, senderId: bot.id, content: text },
    });
    await prisma.conversation
      .update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
      .catch(() => {});
    publish({ type: 'message', conversationId });
    publish({ type: 'conversation' });
  } catch {
    // 欢迎失败不影响入群主流程
  }
}

/**
 * 群内 @机器人 提出的问题 / 反馈：记录到反馈表，供管理员在后台处理
 * 10 分钟内同一用户重复提交相同内容时不重复记录
 */
async function collectIssue(opts: {
  conversationId: string;
  text: string;
  senderName: string;
  senderId?: number;
}) {
  if (!opts.senderId) return;
  const cleaned = opts.text
    .replace(/@\s*(景天小助手|小助手)/g, '')
    .trim();
  if (cleaned.length < 4) return;
  if (!/(问题|反馈|故障|bug|报错|建议|投诉|管理员)/i.test(opts.text)) return;

  const title = `群内提问：${cleaned}`.slice(0, 50);
  const content = `来自景天大群 · ${opts.senderName}：${cleaned}`.slice(0, 2000);

  const recent = await prisma.feedback.findFirst({
    where: {
      userId: opts.senderId,
      title,
      createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (recent) return;

  await prisma.feedback.create({
    data: { userId: opts.senderId, type: 'feedback', title, content },
  });
}

/**
 * 每天在公共大群发一条机器人介绍；当天已发过则跳过
 */
export async function ensureDailyBotMessage(conversationId: string) {
  if (conversationId !== PUBLIC_GROUP_ID) return;

  // 非上班日 / 下班后不主动发消息：机器人只在提灯时间报到，归林后保持安静
  if (!(await isWorkingHours())) return;

  const settings = await getBotSettings();
  if (!settings.enabled || !settings.dailyHint) return;

  const now = new Date();
  const key = `${conversationId}:${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  if (dailyCache.has(key)) return;
  dailyCache.add(key);

  try {
    const bot = await ensureBotUser();
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);

    const existing = await prisma.message.findFirst({
      where: {
        conversationId,
        senderId: bot.id,
        content: { startsWith: DAILY_HINT_HEAD },
        createdAt: { gte: dayStart },
      },
      select: { id: true },
    });
    if (existing) return;

    await prisma.message.create({
      data: { conversationId, senderId: bot.id, content: dailyHintText(settings) },
    });
    await prisma.conversation
      .update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
      .catch(() => {});
  } catch {
    // 失败时移除缓存，下次访问再尝试
    dailyCache.delete(key);
  }
}
