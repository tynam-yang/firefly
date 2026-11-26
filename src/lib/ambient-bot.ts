// 群聊陪聊机器人：一组成员（拟人化账号）在群里「自然」说话
// - 冷场：超过 ambientIdleMinutes 没有真人发言，由一个机器人开个话题
// - 热闹：最近 10 分钟真人发言较多时，低概率接一句话（有冷却与每日上限）
// - 兜底：上一条是机器人时不连着说，避免自说自话；每天 / 每群都有上限
// 由 instrumentation.ts 在服务启动时挂一个 60 秒的扫描定时器。

import { prisma } from './prisma';
import { AMBIENT_MAX_COUNT, getBotSettings, type BotSettings } from './bot-settings';
import { publish } from './realtime';
import {
  ambientEcho,
  ambientReaction,
  coldOpener,
  looksLikeQuestion,
} from './ambient-lines';

const TICK_MS = 60_000;
const START_DELAY_MS = 15_000;
// 只在有人可能看群的时间段活动，深夜不吵人
const ACTIVE_FROM_HOUR = 7;
const ACTIVE_TO_HOUR = 23;
// 同一群两次机器人发言的最小间隔
const COOLDOWN_MS = 10 * 60_000;
// 「热闹」判定：最近 10 分钟真人消息数
const BUSY_WINDOW_MS = 10 * 60_000;
const BUSY_MIN_HUMAN = 4;
// 热闹时每分钟接话的概率（配合 10 分钟冷却，实际约 10 分钟一次）
const BUSY_CHANCE = 0.12;
// 上一条已经是机器人时，至少隔这么久才允许再开口
const BOT_MONOLOGUE_GAP_MS = 2 * 60 * 60_000;
// 每群每日发言上限：人越多允许越多
const DAILY_CAP_MIN = 4;
const DAILY_CAP_MAX = 12;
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
  running?: boolean;
};

const globalScope = globalThis as unknown as { __fireflyAmbient?: AmbientState };

function state(): AmbientState {
  if (!globalScope.__fireflyAmbient) {
    globalScope.__fireflyAmbient = { recent: new Map(), joined: new Set() };
  }
  return globalScope.__fireflyAmbient;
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

/**
 * 对单个群判断要不要说话。返回说出的内容，没说话返回 null
 */
async function maybeSpeak(
  conversationId: string,
  personas: AmbientPersona[],
  settings: BotSettings,
  now: Date,
): Promise<string | null> {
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

  let text: string | null = null;
  // 说话的人和说话的口吻必须是同一个，否则会「用吃货的词配老周的名字」
  let speaker: AmbientPersona | null = null;

  if (last.sender.isBot) {
    // 上一条已经是机器人：只在群里确实又静了很久时才再开一次，防止机器人自说自话
    if (gapBot < BOT_MONOLOGUE_GAP_MS) return null;
    if (humanGap < idleMs) return null;
    speaker = choosePersona(personas);
    text = coldOpener(speaker.style, now, recentLines(conversationId));
  } else if (humanGap >= idleMs) {
    // 冷场：开个话题
    speaker = choosePersona(personas, lastHuman?.senderId);
    text = coldOpener(speaker.style, now, recentLines(conversationId));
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
  const cap = Math.max(DAILY_CAP_MIN, Math.min(DAILY_CAP_MAX, personas.length * 2));
  if (sentToday >= cap) return null;

  await ensureMembership(conversationId, personas);

  await prisma.message.create({
    data: { conversationId, senderId: speaker.userId, content: text },
  });
  await prisma.conversation
    .update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
    .catch(() => {});
  publish({ type: 'message', conversationId });
  rememberLine(conversationId, text);
  return text;
}

export type AmbientTickResult = {
  scanned: number;
  sent: number;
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

  const hour = now.getHours();
  if (hour < ACTIVE_FROM_HOUR || hour >= ACTIVE_TO_HOUR) {
    return { scanned: 0, sent: 0, reason: 'quiet-hours' };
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

  // 只在公开群里活动：成员自己建的小群不应该突然冒出陌生人
  const groups = await prisma.conversation.findMany({
    where: { type: 'group', deletedAt: null, banned: false, isPublic: true },
    select: {
      id: true,
      members: { select: { userId: true, user: { select: { isBot: true } } } },
    },
    take: 100,
  });

  let sent = 0;
  for (const group of groups) {
    const humans = group.members.filter((m) => !m.user.isBot).length;
    if (humans < 1) continue;
    try {
      const said = await maybeSpeak(group.id, personas, settings, now);
      if (said) sent += 1;
    } catch {
      // 单个群出错不影响其他群
    }
  }

  return { scanned: groups.length, sent };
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
