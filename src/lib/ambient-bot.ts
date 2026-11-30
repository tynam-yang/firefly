// 群聊陪聊机器人：一组成员（拟人化账号）在群里「自然」说话
// - 冷场：超过 ambientIdleMinutes 没有真人发言，由一个机器人开个话题，
//   紧接着另外几个人设（含开话题的人自己）隔几秒附和一两句，像真在聊
// - 热闹：最近 10 分钟真人发言较多时，低概率接一句话（有冷却与每日上限）
// - 兜底：上一条是机器人时不连着说，避免自说自话；每天 / 每群都有上限
// 由 instrumentation.ts 在服务启动时挂一个 60 秒的扫描定时器。

import { prisma } from './prisma';
import { AMBIENT_MAX_COUNT, getBotSettings, type BotSettings } from './bot-settings';
import { publish } from './realtime';
import { isWorkingHours } from './work-hours';
import { PUBLIC_GROUP_ID } from './bot';
import {
  ambientBanter,
  ambientEcho,
  ambientReaction,
  coldOpener,
  looksLikeQuestion,
} from './ambient-lines';

const TICK_MS = 60_000;
const START_DELAY_MS = 15_000;
// 只在上班时间内活动：下班后不再发任何消息，不在深夜吵人
// 具体时段由 work-hours 统一判断（含周末与法定节假日），与站内其它功能保持一致
// 同一群两次机器人发言的最小间隔
const COOLDOWN_MS = 10 * 60_000;
// 「热闹」判定：最近 10 分钟真人消息数
const BUSY_WINDOW_MS = 10 * 60_000;
const BUSY_MIN_HUMAN = 4;
// 热闹时每分钟接话的概率（配合 10 分钟冷却，实际约 10 分钟一次）
const BUSY_CHANCE = 0.12;
// 上一条已经是机器人时，至少隔这么久才允许再开口
const BOT_MONOLOGUE_GAP_MS = 2 * 60 * 60_000;
// 冷场开了话题、还是没人回应时，隔一段时间换个人设再「嗨」一下：
// 第一次 15-25 分钟，之后逐次拉长，最多补 2 次，之后交给 2 小时那条规则兜底
const NUDGE_FIRST_MS = { min: 15 * 60_000, max: 25 * 60_000 };
const NUDGE_MAX = 2;
// 每群每日发言上限：人越多允许越多
const DAILY_CAP_MIN = 4;
const DAILY_CAP_MAX = 12;
// 冷场开了话题之后，多大比例会有人接着搭两句
const BANTER_CHANCE = 0.75;
// 一次话题最多再补几句（不含开场那句），别把冷场救成群聊轰炸
const BANTER_MAX_EXTRA = 3;
// 记住最近说过的话，避免复读
const RECENT_LIMIT = 16;

export type AmbientPersona = {
  id: string;
  name: string;
  style: string;
  avatar: string | null;
  userId: number;
  sort: number;
};

// 后台首次打开陪聊时用的默认人设：名字都像普通同事，风格各异
const DEFAULT_PERSONAS: { name: string; style: string; gender: string }[] = [
  { name: '小满', style: 'warm', gender: 'female' },
  { name: '阿枝', style: 'playful', gender: 'female' },
  { name: '陈皮', style: 'foodie', gender: 'male' },
  { name: '豆豆', style: 'curious', gender: 'female' },
  { name: '老周', style: 'calm', gender: 'male' },
  { name: '栗子', style: 'chill', gender: 'female' },
  { name: '阿澈', style: 'bookish', gender: 'male' },
  { name: '桃桃', style: 'playful', gender: 'female' },
  { name: '大牛', style: 'techy', gender: 'male' },
  { name: '南风', style: 'warm', gender: 'male' },
];

type AmbientState = {
  timer?: ReturnType<typeof setInterval>;
  boot?: ReturnType<typeof setTimeout>;
  recent: Map<string, string[]>;
  joined: Set<string>;
  // 每群正在进行的「搭话」流程还剩几步，避免同一个群叠好几条链
  banter: Map<string, number>;
  // 每群已经安排过的「无人回应再嗨」次数，防止一整天反复追问
  nudges: Map<string, number>;
  running?: boolean;
};

const globalScope = globalThis as unknown as { __fireflyAmbient?: AmbientState };

function state(): AmbientState {
  if (!globalScope.__fireflyAmbient) {
    globalScope.__fireflyAmbient = {
      recent: new Map(),
      joined: new Set(),
      banter: new Map(),
      nudges: new Map(),
    };
  }
  const s = globalScope.__fireflyAmbient;
  // dev 热更新会沿用旧的全局对象，缺字段时补上，别让新逻辑读到 undefined
  s.recent ??= new Map();
  s.joined ??= new Set();
  s.banter ??= new Map();
  s.nudges ??= new Map();
  return s;
}

function rememberLine(conversationId: string, line: string) {
  const s = state();
  const list = s.recent.get(conversationId) ?? [];
  list.push(line);
  if (list.length > RECENT_LIMIT) list.splice(0, list.length - RECENT_LIMIT);
  s.recent.set(conversationId, list);
}

function recentLines(conversationId: string): Set<string> {
  return new Set(state().recent.get(conversationId) ?? []);
}

/** 默认人设只写入一次：之后管理员改名 / 删空都不会再自动补 */
export async function ensureDefaultPersonas() {
  const cfg = await prisma.botConfig.upsert({
    where: { id: 'bot' },
    update: {},
    create: { id: 'bot' },
    select: { ambientSeeded: true },
  });
  if (cfg.ambientSeeded) return;

  const existing = await prisma.botPersona.count();
  if (existing === 0) {
    await prisma.botPersona.createMany({
      data: DEFAULT_PERSONAS.map((p, i) => ({
        name: p.name,
        style: p.style,
        gender: p.gender,
        sort: i,
      })),
    });
  }
  await prisma.botConfig
    .update({ where: { id: 'bot' }, data: { ambientSeeded: true } })
    .catch(() => {});
}

/**
 * 把启用中的人设映射到真实 User 行（isBot + botKind=ambient），
 * 名字以 BotPersona 为准，改名后同步过去
 */
async function resolvePersonaUsers(rows: { id: string; name: string; style: string; avatar: string | null; userId: number | null; sort: number }[]) {
  const out: AmbientPersona[] = [];
  for (const row of rows) {
    let userId = row.userId;
    if (userId) {
      const found = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } });
      if (!found) userId = null;
      else if (found.name !== row.name) {
        await prisma.user.update({ where: { id: userId }, data: { name: row.name } }).catch(() => {});
      }
    }
    if (!userId) {
      const user = await prisma.user.create({
        data: {
          name: row.name,
          avatar: row.avatar,
          role: 'employee',
          isGuest: false,
          isBot: true,
          botKind: 'ambient',
        },
      });
      await prisma.botPersona.update({ where: { id: row.id }, data: { userId: user.id } }).catch(() => {});
      userId = user.id;
    }
    out.push({ id: row.id, name: row.name, style: row.style, avatar: row.avatar, userId, sort: row.sort });
  }
  return out;
}

/** 保证机器人在群里是成员，成员列表 / 头像展示才正常；每个群只做一次 */
async function ensureMembership(conversationId: string, personas: AmbientPersona[]) {
  const s = state();
  const pending = personas.filter((p) => !s.joined.has(`${conversationId}:${p.userId}`));
  if (!pending.length) return;
  for (const p of pending) {
    await prisma.groupMember
      .upsert({
        where: { conversationId_userId: { conversationId, userId: p.userId } },
        update: {},
        create: { conversationId, userId: p.userId, role: 'member' },
      })
      .catch(() => {});
    s.joined.add(`${conversationId}:${p.userId}`);
  }
}

function choosePersona(personas: AmbientPersona[], avoidUserId?: number | null) {
  const pool = personas.length > 1 ? personas.filter((p) => p.userId !== avoidUserId) : personas;
  return pool[Math.floor(Math.random() * pool.length)] ?? personas[0];
}

function dayStart(at: Date) {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d;
}

type SpokenLine = {
  speaker: AmbientPersona;
  text: string;
  cold: boolean;
  remaining: number;
};

/**
 * 对单个群判断要不要说话。返回说出的内容，没说话返回 null
 */
async function maybeSpeak(
  conversationId: string,
  personas: AmbientPersona[],
  settings: BotSettings,
  now: Date,
): Promise<SpokenLine | null> {
  const personaIds = personas.map((p) => p.userId);

  const last = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    select: {
      content: true,
      createdAt: true,
      senderId: true,
      sender: { select: { isBot: true } },
    },
  });
  // 群里还没人说过话：不去打扰（避免新建群立刻被机器人占据）
  if (!last) return null;

  const lastBot = await prisma.message.findFirst({
    where: { conversationId, senderId: { in: personaIds } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const gapBot = lastBot ? now.getTime() - lastBot.createdAt.getTime() : Number.POSITIVE_INFINITY;
  if (gapBot < COOLDOWN_MS) return null;

  const lastHuman = await prisma.message.findFirst({
    where: { conversationId, sender: { isBot: false } },
    orderBy: { createdAt: 'desc' },
    select: { content: true, createdAt: true, senderId: true },
  });
  const humanGap = lastHuman
    ? now.getTime() - lastHuman.createdAt.getTime()
    : Number.POSITIVE_INFINITY;
  const idleMs = settings.ambientIdleMinutes * 60_000;

  // 真人刚说过话：这轮冷场结束了，把「再嗨」的次数清零，下次冷场重新算
  if (humanGap < idleMs) state().nudges.delete(conversationId);

  let text: string | null = null;
  // 说话的人和说话的口吻必须是同一个，否则会「用吃货的词配老周的名字」
  let speaker: AmbientPersona | null = null;
  // 是否是「冷场开话题」：这种情况才接着安排几个人附和一嘴
  let cold = false;

  if (last.sender.isBot) {
    // 上一条已经是机器人：只在群里确实又静了很久时才再开一次，防止机器人自说自话
    if (gapBot < BOT_MONOLOGUE_GAP_MS) return null;
    if (humanGap < idleMs) return null;
    speaker = choosePersona(personas);
    text = coldOpener(speaker.style, now, recentLines(conversationId));
    cold = true;
  } else if (humanGap >= idleMs) {
    // 冷场：开个话题
    speaker = choosePersona(personas, lastHuman?.senderId);
    text = coldOpener(speaker.style, now, recentLines(conversationId));
    cold = true;
  } else {
    // 热闹：偶尔接一句，优先跟着对方的话头
    const busyCount = await prisma.message.count({
      where: {
        conversationId,
        createdAt: { gte: new Date(now.getTime() - BUSY_WINDOW_MS) },
        sender: { isBot: false },
      },
    });
    if (busyCount < BUSY_MIN_HUMAN || Math.random() >= BUSY_CHANCE) return null;
    speaker = choosePersona(personas, lastHuman?.senderId);
    const content = last.content ?? '';
    if (looksLikeQuestion(content)) {
      text =
        ambientEcho(speaker.style, content) ??
        ambientReaction(speaker.style, content, recentLines(conversationId));
    } else {
      text = ambientReaction(speaker.style, content, recentLines(conversationId));
    }
  }

  if (!text || !speaker) return null;

  // 每群每日上限：机器人们合计不刷屏
  const sentToday = await prisma.message.count({
    where: { conversationId, senderId: { in: personaIds }, createdAt: { gte: dayStart(now) } },
  });
  const cap = dailyCap(personas);
  if (sentToday >= cap) return null;

  await postAmbientLine(conversationId, personas, speaker, text);

  // 剩下今天还能说几句：搭话流程不能超预算
  return { speaker, text, cold, remaining: Math.max(0, cap - sentToday - 1) };
}

/** 每群每天机器人合计能说几句 */
function dailyCap(personas: AmbientPersona[]) {
  return Math.max(DAILY_CAP_MIN, Math.min(DAILY_CAP_MAX, personas.length * 2));
}

/** 写一条机器人消息：进群、落库、刷新会话、广播，一处收口 */
async function postAmbientLine(
  conversationId: string,
  personas: AmbientPersona[],
  speaker: AmbientPersona,
  text: string,
) {
  await ensureMembership(conversationId, personas);
  await prisma.message.create({
    data: { conversationId, senderId: speaker.userId, content: text },
  });
  await prisma.conversation
    .update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
    .catch(() => {});
  publish({ type: 'message', conversationId });
  rememberLine(conversationId, text);
}

function randomBetween(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * 冷场开场之后：隔几秒安排一两个人附和，最后让开话题的人回一句。
 * 只排时间，不立即发；到点会重新检查开关、上限和真人是否已接话。
 */
function scheduleBanter(conversationId: string, personas: AmbientPersona[], opening: SpokenLine): boolean {
  if (personas.length < 2 || opening.remaining <= 0) return false;
  if (Math.random() >= BANTER_CHANCE) return false;
  const s = state();
  // 同一个群不叠加多条搭话链
  if ((s.banter.get(conversationId) ?? 0) > 0) return false;

  const others = personas.filter((p) => p.userId !== opening.speaker.userId);
  if (!others.length) return false;

  type Step = { speaker: AmbientPersona; role: 'follow' | 'reply'; delay: number };
  const steps: Step[] = [];

  // 1) 别人先应一句
  const first = others[Math.floor(Math.random() * others.length)];
  steps.push({ speaker: first, role: 'follow', delay: randomBetween(5_000, 12_000) });

  // 2) 人设够多时，再来一个人顺着说一句
  if (others.length >= 2 && Math.random() < 0.45) {
    const rest = others.filter((p) => p.userId !== first.userId);
    const second = rest[Math.floor(Math.random() * rest.length)];
    steps.push({ speaker: second, role: 'follow', delay: randomBetween(15_000, 28_000) });
  }

  // 3) 开话题的人回一句，把话头收住（也可以不回）
  if (Math.random() < 0.6) {
    steps.push({
      speaker: opening.speaker,
      role: 'reply',
      delay: randomBetween(24_000, 42_000),
    });
  }

  const plan = steps
    .sort((a, b) => a.delay - b.delay)
    .slice(0, Math.min(BANTER_MAX_EXTRA, opening.remaining));
  if (!plan.length) return false;

  s.banter.set(conversationId, plan.length);
  for (const step of plan) {
    const timer = setTimeout(() => {
      void runBanterStep(conversationId, personas, step.speaker, step.role)
        .catch(() => {})
        .finally(() => {
          const left = (s.banter.get(conversationId) ?? 1) - 1;
          if (left > 0) s.banter.set(conversationId, left);
          else s.banter.delete(conversationId);
        });
    }, step.delay);
    (timer as unknown as { unref?: () => void }).unref?.();
  }
  return true;
}

/** 搭话的一步：到点时再看一眼群，真人插话 / 超上限 / 关了开关就收住 */
async function runBanterStep(
  conversationId: string,
  personas: AmbientPersona[],
  speaker: AmbientPersona,
  role: 'follow' | 'reply',
) {
  const settings = await getBotSettings();
  if (!settings.enabled || !settings.ambientEnabled || settings.ambientCount <= 0) return;

  // 到点时已经下班了就不再说话
  if (!(await isWorkingHours())) return;

  const now = new Date();
  const last = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    select: { content: true, senderId: true, sender: { select: { isBot: true } } },
  });
  // 真人已经接话了，或者群空了：不抢话
  if (!last || !last.sender.isBot) return;
  // 不紧接着自己再说一句
  if (last.senderId === speaker.userId) return;

  const personaIds = personas.map((p) => p.userId);
  const sentToday = await prisma.message.count({
    where: { conversationId, senderId: { in: personaIds }, createdAt: { gte: dayStart(now) } },
  });
  if (sentToday >= dailyCap(personas)) return;

  const text = ambientBanter(speaker.style, last.content ?? '', role, recentLines(conversationId));
  await postAmbientLine(conversationId, personas, speaker, text);
}

/**
 * 冷场开了话题、还是没人回应时，隔一段时间换个人设再「嗨」一下。
 * 只排时间不立即发：到点会重新确认还在上班、开关没关、仍没人接话、没超每日上限。
 */
function scheduleNudge(conversationId: string, personas: AmbientPersona[], attempt = 1) {
  if (attempt > NUDGE_MAX || !personas.length) return;
  // 第二次开始间隔拉长，避免一直追问
  const delay = randomBetween(NUDGE_FIRST_MS.min, NUDGE_FIRST_MS.max) * attempt;
  const timer = setTimeout(() => {
    void runNudge(conversationId, personas, attempt).catch(() => {});
  }, delay);
  (timer as unknown as { unref?: () => void }).unref?.();
}

async function runNudge(conversationId: string, personas: AmbientPersona[], attempt: number) {
  const settings = await getBotSettings();
  if (!settings.enabled || !settings.ambientEnabled) return;
  if (!(await isWorkingHours())) return;

  const now = new Date();
  const last = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: { createdAt: 'desc' },
    select: { content: true, senderId: true, sender: { select: { isBot: true } } },
  });
  // 有人接话了，这轮冷场就算过去了，不再追问
  if (!last || !last.sender.isBot) {
    state().nudges.delete(conversationId);
    return;
  }

  const personaIds = personas.map((p) => p.userId);
  const sentToday = await prisma.message.count({
    where: { conversationId, senderId: { in: personaIds }, createdAt: { gte: dayStart(now) } },
  });
  if (sentToday >= dailyCap(personas)) return;

  // 换个人设开口，别让同一个人一直自说自话
  const speaker = choosePersona(personas, last.senderId);
  await postAmbientLine(
    conversationId,
    personas,
    speaker,
    coldOpener(speaker.style, now, recentLines(conversationId)),
  );
  const s = state();
  s.nudges.set(conversationId, attempt);

  // 还是没人理，隔更久再试最后一次
  if (attempt < NUDGE_MAX) scheduleNudge(conversationId, personas, attempt + 1);
}

export type AmbientTickResult = {
  scanned: number;
  sent: number;
  // 本次有几处安排了「其他人接着搭话」
  banter?: number;
  reason?: string;
};

/**
 * 扫描一轮：给冷场 / 热闹的群安排一句话。
 * 供定时器调用，也可在测试里手动调用。
 */
export async function runAmbientTick(now: Date = new Date()): Promise<AmbientTickResult> {
  const settings = await getBotSettings();
  if (!settings.enabled) return { scanned: 0, sent: 0, reason: 'bot-disabled' };
  if (!settings.ambientEnabled) return { scanned: 0, sent: 0, reason: 'ambient-disabled' };

  const count = Math.min(AMBIENT_MAX_COUNT, settings.ambientCount);
  if (count <= 0) return { scanned: 0, sent: 0, reason: 'count-zero' };

  // 下班后不再发言：上班时间由 work-hours 统一判断（含周末与节假日）
  if (!(await isWorkingHours())) {
    return { scanned: 0, sent: 0, reason: 'off-hours' };
  }

  await ensureDefaultPersonas();
  const rows = await prisma.botPersona.findMany({
    where: { enabled: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    take: count,
  });
  if (!rows.length) return { scanned: 0, sent: 0, reason: 'no-persona' };

  const personas = await resolvePersonaUsers(rows);
  if (!personas.length) return { scanned: 0, sent: 0, reason: 'no-persona-user' };

  // 只在景天大群活动：其它群不再冒出陪聊机器人
  const groups = await prisma.conversation.findMany({
    where: { id: PUBLIC_GROUP_ID, type: 'group', deletedAt: null, banned: false },
    select: {
      id: true,
      members: { select: { userId: true, user: { select: { isBot: true } } } },
    },
    take: 1,
  });

  let sent = 0;
  let banter = 0;
  for (const group of groups) {
    const humans = group.members.filter((m) => !m.user.isBot).length;
    if (humans < 1) continue;
    try {
      const said = await maybeSpeak(group.id, personas, settings, now);
      if (!said) continue;
      sent += 1;
      if (said.cold) {
        // 冷场开的话题，接着让几个人附和两句，别让那句话孤零零挂着
        if (scheduleBanter(group.id, personas, said)) banter += 1;
        // 连附和都没人接：隔 15-25 分钟换个人设再嗨一次，最多两次
        scheduleNudge(group.id, personas, 1);
      }
    } catch {
      // 单个群出错不影响其他群
    }
  }

  return { scanned: groups.length, sent, banter };
}

/** 启动后台扫描：单进程一次，HMR / 多次调用都不会重复挂定时器 */
export function ensureAmbientScheduler() {
  const s = state();
  if (s.timer) return;
  s.timer = setInterval(() => {
    if (s.running) return;
    s.running = true;
    void runAmbientTick()
      .catch(() => {})
      .finally(() => {
        s.running = false;
      });
  }, TICK_MS);
  // 不让定时器拖住进程退出（Node 环境有 unref）
  (s.timer as unknown as { unref?: () => void }).unref?.();
  s.boot = setTimeout(() => {
    void runAmbientTick().catch(() => {});
  }, START_DELAY_MS);
  (s.boot as unknown as { unref?: () => void }).unref?.();
}

export const AMBIENT_DEFAULTS = DEFAULT_PERSONAS;
