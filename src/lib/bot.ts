// 萤火虫小助手：固定身份的系统机器人
// - 在公共大群中，被 @ 时按固定规则回复
// - 每天在公共大群发一条「我是机器人、能做什么」的提示

import { prisma } from './prisma';
import { getWorkSchedule } from './work-hours';
import { getBotSettings, type BotSettings } from './bot-settings';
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
  getLeaderboard,
  getMyRank,
  getPointUser,
  giftPoints,
  robPoints,
  type PointUser,
} from './points';

export const BOT_NAME = '萤火虫小助手';
export const PUBLIC_GROUP_ID = 'public-firefly';

// 当前开启的能力列表（随后台设置变化）
function capabilityList(settings: BotSettings) {
  const list: string[] = [];
  if (settings.chat) list.push('陪你唠嗑、打招呼');
  if (settings.games) list.push('成语接龙、脑筋急转弯、讲笑话');
  if (settings.points) list.push('积分：签到、送好友积分、每天 5 次打劫、积分排行');
  if (settings.featureGuide) list.push('介绍群功能（发图、引用、@成员、群公告）');
  if (settings.timeReport) list.push('报时、提醒下班倒计时');
  if (settings.collectIssue) list.push('收集问题并转告管理员');
  return list;
}

// 每日提示的固定开头：用于判断「今天是否已发过」，避免改文案后重复发送
const DAILY_HINT_HEAD = '大家好，我是萤火虫小助手 🤖 一个住在群里的机器人。';

function dailyHintText(settings: BotSettings) {
  const capabilities = capabilityList(settings);
  return `${DAILY_HINT_HEAD}

每天我都会来报到一次，顺便介绍下自己：
· 想找我聊天，直接 @萤火虫小助手
· 签到、打劫、查积分、玩成语接龙等指令，直接发送即可，不用 @我
· 我会：${capabilities.join('；')}
· 有问题也可以 @我，我会记录下来转告管理员，也可以点头像 →「反馈 / 举报」

我是机器人，回复由固定规则生成，请多包涵~`;
}

// 成语接龙词库（常用四字成语，用于接龙与校验）
const IDIOMS = [
  '一心一意', '意气风发', '发扬光大', '大器晚成', '成千上万',
  '万紫千红', '红光满面', '面面俱到', '到此为止', '止于至善',
  '善始善终', '终身大事', '事半功倍', '倍道兼行', '行云流水',
  '水到渠成', '成家立业', '业精于勤', '勤能补拙', '拙嘴笨舌',
  '舌战群儒', '儒雅风流', '流连忘返', '返老还童', '童言无忌',
  '一鸣惊人', '人山人海', '海阔天空', '空前绝后', '后来居上',
  '上善若水', '水落石出', '出人头地', '地大物博', '博学多才',
  '才华横溢', '溢于言表', '表里如一', '一如既往', '往事如烟',
  '烟消云散', '散兵游勇', '勇往直前', '前赴后继', '继往开来',
  '来日方长', '长驱直入', '入木三分', '分秒必争', '争先恐后',
  '后生可畏', '畏首畏尾', '尾大不掉', '掉以轻心', '心旷神怡',
  '怡然自得', '得心应手', '手到擒来', '来者不拒', '拒之门外',
  '外强中干', '干柴烈火', '火上浇油', '油嘴滑舌', '舌灿莲花',
  '花好月圆', '圆满成功', '功成名就', '就事论事', '胸有成竹',
  '竹报平安', '安居乐业', '画龙点睛', '守株待兔', '兔死狐悲',
  '悲欢离合', '合情合理', '理直气壮', '壮志凌云', '云开见日',
  '日新月异', '异想天开', '开天辟地', '地久天长', '长话短说',
  '说一不二', '二话不说', '说三道四', '四面楚歌', '歌舞升平',
  '平步青云', '云淡风轻', '轻描淡写', '百发百中', '中流砥柱',
  '马到成功', '功败垂成', '成竹在胸', '胸怀大志', '志同道合',
  '合而为一', '一举两得', '得道多助', '助人为乐', '乐此不疲',
  '疲于奔命', '命中注定', '定国安邦', '风调雨顺', '顺理成章',
  '温故知新', '新陈代谢', '谢天谢地', '地灵人杰', '物美价廉',
  '廉洁奉公', '公事公办', '道听途说', '说长道短', '短兵相接',
  '接二连三', '三心二意', '意味深长', '长年累月', '月下老人',
  '人定胜天', '天马行空', '空穴来风', '风吹草动', '动人心弦',
  '弦外之音', '音容笑貌', '貌合神离', '离经叛道',
];
const IDIOM_SET = new Set(IDIOMS);

// 成语接龙状态：按会话保存，多人共玩一条龙
type ChainState = { last: string; used: Set<string>; expiresAt: number };
const chainGames = new Map<string, ChainState>();
const CHAIN_TTL = 2 * 60 * 60 * 1000; // 2 小时

// 脑筋急转弯
type Riddle = { question: string; answer: string; keywords: string[] };
const RIDDLES: Riddle[] = [
  { question: '什么东西越洗越脏？', answer: '水', keywords: ['水'] },
  { question: '什么东西天气越热，爬得越高？', answer: '温度计里的水银柱', keywords: ['温度计', '水银'] },
  { question: '什么车子寸步难行？', answer: '风车', keywords: ['风车'] },
  { question: '什么人不怕冷？', answer: '雪人', keywords: ['雪人'] },
  { question: '什么东西有头无脚？', answer: '砖头', keywords: ['砖头'] },
  { question: '什么东西打破了才能用？', answer: '鸡蛋', keywords: ['鸡蛋', '蛋'] },
  { question: '什么书在书店里买不到？', answer: '秘书', keywords: ['秘书'] },
  { question: '什么东西晚上才会长出尾巴？', answer: '流星', keywords: ['流星'] },
  { question: '大象的左耳朵像什么？', answer: '像它的右耳朵', keywords: ['右耳', '右耳朵'] },
  { question: '什么水永远用不完？', answer: '口水', keywords: ['口水'] },
  { question: '什么东西有五个头，但人一点也不觉得奇怪？', answer: '手（五个手指头）', keywords: ['手', '手指'] },
  { question: '什么动物最容易摔倒？', answer: '狐狸，因为脚滑（狡猾）', keywords: ['狐狸'] },
  { question: '什么水果最忙？', answer: '芒果，因为它很“忙”', keywords: ['芒果'] },
  { question: '什么布剪不断？', answer: '瀑布', keywords: ['瀑布'] },
  { question: '什么人一年只工作一天？', answer: '圣诞老人', keywords: ['圣诞老人', '圣诞'] },
  { question: '什么东西越分享越多？', answer: '快乐', keywords: ['快乐', '开心'] },
  { question: '什么门永远关不上？', answer: '球门', keywords: ['球门'] },
  { question: '什么字大家都会念错？', answer: '「错」字', keywords: ['错字', '错'] },
  { question: '什么东西倒立以后会增加一半？', answer: '数字 6', keywords: ['6', '六'] },
  { question: '小明从一楼跳下来，为什么一点事都没有？', answer: '他是从一楼的第一级台阶往下跳的', keywords: ['台阶', '一级', '一楼台阶'] },
];
type RiddleState = { riddle: Riddle; expiresAt: number };
const riddleGames = new Map<string, RiddleState>();
const RIDDLE_TTL = 30 * 60 * 1000; // 30 分钟

const JOKES = [
  '为什么程序员总是分不清万圣节和圣诞节？因为 Oct 31 == Dec 25。',
  '老板问我最大的缺点是什么，我说：太诚实。老板说：我不觉得啊。我说：我没问你。',
  '一只蚂蚁在沙漠里走，为什么身后留下一串字？因为它在写日记。',
  '什么动物最没有方向感？麋鹿，因为它总是迷路。',
  '蜗牛为什么爬得那么慢？因为它不想闯红灯。',
  '鱼为什么不上岸？因为岸上有猫。',
  '老师让用「果然」造句，小明说：我先吃水果，然后喝水。',
  '为什么手机总是很累？因为它每天都在被“充”电。',
];

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function getChain(key: string) {
  const state = chainGames.get(key);
  if (!state) return null;
  if (state.expiresAt < Date.now()) {
    chainGames.delete(key);
    return null;
  }
  return state;
}

function startChain(key: string) {
  const last = pick(IDIOMS);
  const state: ChainState = {
    last,
    used: new Set([last]),
    expiresAt: Date.now() + CHAIN_TTL,
  };
  chainGames.set(key, state);
  return state;
}

function nextChainIdiom(state: ChainState, char: string) {
  const candidates = IDIOMS.filter(
    (idiom) => idiom.startsWith(char) && !state.used.has(idiom),
  );
  return candidates.length ? pick(candidates) : null;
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

// 单字答案要求完全一致，避免「手机」误判成「手」
function matchesRiddleGuess(riddle: Riddle, body: string) {
  return riddle.keywords.some((k) =>
    k.length > 1 ? body.includes(k) : body === k,
  );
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
      // 兼容历史数据：按 isBot 标记查找，而不是依赖固定 ID
      const existing = await prisma.user.findFirst({ where: { isBot: true } });
      if (existing) {
        if (existing.name !== BOT_NAME) {
          await prisma.user
            .update({ where: { id: existing.id }, data: { name: BOT_NAME } })
            .catch(() => {});
        }
        return existing;
      }
      return prisma.user.create({
        data: {
          name: BOT_NAME,
          role: 'employee',
          isGuest: false,
          isBot: true,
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
function workStatusReply(at: string) {
  const now = new Date();
  const { isWorking, nextChangeAt, nextChangeLabel } = getWorkSchedule();
  const remain = durationText(nextChangeAt.getTime() - now.getTime());

  if (isWorking) {
    return `${at}现在是 ${clockText(now)}，距离 ${clockText(nextChangeAt)} 下班还有 ${remain} ⏳\n再坚持一下，萤火虫陪你一起倒计时～`;
  }
  return `${at}现在是 ${clockText(now)}，${nextChangeLabel === '上班' ? `${clockText(nextChangeAt)} 上班前还有 ${remain}，先歇一会儿` : '已经下班啦'} ☕\n下班后萤火虫就归林了 🕯️`;
}

// 群功能小抄：发图、引用、@成员、群公告
function featureGuide(at: string) {
  return `${at}群功能小抄来啦 📖
· 发图：点输入框旁的图片按钮，或直接粘贴 / 拖入图片，确认后跟文字一起发
· 引用：点一下任意消息气泡，即可引用回复
· @成员：输入 @ 选择成员；单击头像插入 @，双击头像发起私聊
· 群公告：在群聊顶部公告栏查看，萤火虫大群的公告由管理员发布`;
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
  const cleaned = text.replace(/@\s*(萤火虫小助手|小助手)/g, '');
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
    .replace(/@\s*(萤火虫小助手|小助手)/g, '')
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
  if (/(成语接龙|玩接龙|来局接龙|脑筋急转弯|急转弯|猜谜语|猜谜|谜语|谜题|猜一猜|出个题|考考我|下一题|换一题|再来一题|再出一题)/.test(plain)) {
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

  // 报时 / 下班倒计时
  if (/^(几点了?|现在几点|报个?时|还有多久下班|几点下班|下班倒计时)$/.test(plain)) return true;

  // 功能介绍
  if (/^(你是谁|你能做什么|能做什么|会什么|帮助|help|怎么用)$/.test(plain)) return true;

  return false;
}

/** 是否属于机器人指令：@机器人，或无需 @ 的明确指令 */
export function isBotCommandText(text: string, conversationId: string): boolean {
  return (
    /@\s*(萤火虫小助手|小助手)/.test(text) || isImplicitCommand(text, conversationId)
  );
}

/** 规则回复：根据 @ 的内容给出不同回答（积分功能需要注册用户，游客不参与） */
export async function buildBotReply(
  text: string,
  senderName: string,
  conversationId = '',
  senderId?: number,
): Promise<string | null> {
  const settings = await getBotSettings();
  // 总开关关闭时不产生任何回复
  if (!settings.enabled) return null;

  const name = senderName || '朋友';
  const t = text.replace(/\s+/g, '');
  const at = `@${name} `;
  // 去掉 @ 前缀和标点，得到用户实际输入的内容
  const body = text
    .replace(/@\s*(萤火虫小助手|小助手)/g, '')
    .replace(/[\s，。！？、,.!?~～]/g, '');
  const idiom = /^[\u4e00-\u9fff]{4}$/.test(body) ? body : '';
  const chain = conversationId ? getChain(conversationId) : null;

  // ——— 积分相关（仅注册用户，游客不参与）———
  const pointUser = senderId ? await getPointUser(senderId) : null;
  const isGuest = !pointUser || pointUser.isGuest;
  // 游客参与积分相关操作时，按具体玩法给出明确提示
  const guestTip = (action: string) =>
    `${at}你现在是游客，还不能${action}。注册后就能签到、打劫、玩游戏赚积分啦～`;
  // 游戏照常能玩，只在积分位置提示游客不参与
  const guestGameNote = isGuest ? '（游客不参与积分，注册后每局都能赚积分）' : '';

  // 每日签到
  if (/(签到|打卡)/.test(t)) {
    if (!settings.points) return null;
    if (isGuest) return guestTip('签到领积分');
    const result = await checkIn(pointUser!.id);
    if (result.ok) {
      return `${at}✅ 签到成功，积分 +${CHECK_IN_POINTS}，当前 ${result.points} 分。`;
    }
    if (result.reason === 'done') {
      return `${at}今天已经签到过啦，当前 ${result.points} 分，明天再来～`;
    }
    return guestTip('签到领积分');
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
      .replace(/@\s*(萤火虫小助手|小助手)/g, '')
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
      return `${at}🏆 积分排行榜：\n${list}\n\n你当前 ${mine.points} 分，排名第 ${mine.rank} / ${mine.total}。`;
    }
    const mine = await getMyRank(pointUser!.id);
    return `${at}你当前有 ${mine.points} 分，排名第 ${mine.rank} / ${mine.total}。\n直接发「签到」+${CHECK_IN_POINTS} 分，玩成语接龙 / 脑筋急转弯也能赚积分～`;
  }

  // 群内反馈 / 举报：放在打招呼、功能介绍之前，避免被「你好」「功能」等关键词抢先回复
  if (/(举报|反馈|问题|故障|bug|报错|建议|投诉|管理员)/i.test(t)) {
    if (!settings.collectIssue) return null;
    const issue = text.replace(/@\s*(萤火虫小助手|小助手)/g, '').trim();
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
      return `${at}这里玩不了接龙，去萤火虫大群 @我 试试～`;
    }
    const state = startChain(conversationId);
    return `${at}成语接龙开始！我先来：${state.last}\n请接一个「${state.last.slice(-1)}」字开头的四字成语～`;
  }
  // 结束接龙：停止、结束、取消等说法都可以
  if (
    chain &&
    /(不玩了|不玩|别玩了|别接了|不接了|停止|停一下|停下|结束|结束吧|退出接龙|退出|取消|stop)/i.test(t)
  ) {
    if (!settings.games) return null;
    chainGames.delete(conversationId);
    return `${at}好的，这局接龙结束～想再玩就说「成语接龙」。`;
  }

  // 脑筋急转弯：出题 / 下一题；说「猜谜语」也可以进入
  if (
    /(脑筋急转弯|急转弯|猜谜语|猜谜|谜语|谜题|猜一猜|猜个谜|出个题|考考我|下一题|换一题|再来一题|再出一题)/.test(
      t,
    )
  ) {
    if (!settings.games) return null;
    const riddle = pick(RIDDLES);
    if (conversationId) {
      riddleGames.set(conversationId, {
        riddle,
        expiresAt: Date.now() + RIDDLE_TTL,
      });
    }
    return `${at}🤔 脑筋急转弯：${riddle.question}\n直接猜，或回复「答案」揭晓～`;
  }
  // 揭晓答案
  if (/(答案|公布|揭晓|不知道)/.test(t)) {
    if (!settings.games) return null;
    const state = conversationId ? getRiddle(conversationId) : null;
    if (state) {
      riddleGames.delete(conversationId);
      return `${at}💡 答案：${state.riddle.answer}\n再来一题就说「下一题」～`;
    }
    return `${at}现在没有待揭晓的题目～想玩就说「脑筋急转弯」。`;
  }

  // 讲笑话
  if (/(笑话|逗我|乐子|无聊)/.test(t)) {
    if (!settings.games) return null;
    return `${at}😄 ${pick(JOKES)}\n还想听就说「讲个笑话」。`;
  }

  // 报时 + 下班倒计时
  if (/(几点|时间|报时|下班|倒计时|上班时间)/.test(t)) {
    if (!settings.timeReport) return null;
    return workStatusReply(at);
  }
  if (/(谢谢|感谢|辛苦|thx|thanks)/i.test(t)) {
    if (!settings.chat) return null;
    return `${at}不客气～能帮上忙就好，记得多摸鱼少加班 🐟`;
  }
  if (/天气/.test(t)) {
    if (!settings.chat) return null;
    return `${at}我暂时还看不到天气数据，出门前记得自己看一眼窗外～`;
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
    return `${at}我在群里值班呀 🤖 可以陪你唠嗑、玩成语接龙、猜脑筋急转弯，或者给你报个下班倒计时～`;
  }
  // 接龙进行中：校验用户接的成语
  if (chain && settings.games) {
    // 「下一个 / 换个」：机器人再出一个成语，换新的尾字继续
    if (/^(下一个|下一条|换一个|换个|换一个成语|再来一个|换一个吧)$/.test(body)) {
      const lastChar = chain.last.slice(-1);
      const next = nextChainIdiom(chain, lastChar);
      if (!next) {
        chainGames.delete(conversationId);
        return `${at}「${lastChar}」字开头的成语我想不出新的啦，这局算你赢～\n再来一局说「成语接龙」～`;
      }
      chain.used.add(next);
      chain.last = next;
      chain.expiresAt = Date.now() + CHAIN_TTL;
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
        chainGames.delete(conversationId);
        return `${at}🎉 你赢了！${bonus}「${idiom.slice(-1)}」字开头的成语我接不上了。\n再来一局就说「成语接龙」～`;
      }
      chain.used.add(next);
      chain.last = next;
      chain.expiresAt = Date.now() + CHAIN_TTL;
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
      const bonus = settings.points
        ? (await gameBonus(pointUser, RIDDLE_POINTS, '脑筋急转弯', DAILY_RIDDLE_LIMIT)) ||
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
  if (settings.games) tips.push('玩成语接龙 / 脑筋急转弯 / 讲笑话');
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
    .replace(/@\s*(萤火虫小助手|小助手)/g, '')
    .trim();
  if (cleaned.length < 4) return;
  if (!/(问题|反馈|故障|bug|报错|建议|投诉|管理员)/i.test(opts.text)) return;

  const title = `群内提问：${cleaned}`.slice(0, 50);
  const content = `来自萤火虫大群 · ${opts.senderName}：${cleaned}`.slice(0, 2000);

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
