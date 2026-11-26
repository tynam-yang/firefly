import { NextRequest, NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import {
  AMBIENT_IDLE_MAX,
  AMBIENT_IDLE_MIN,
  AMBIENT_MAX_COUNT,
  BOT_SETTING_KEYS,
  clampAmbientCount,
  clampIdleMinutes,
  getBotSettings,
  invalidateBotSettingsCache,
  updateBotSettings,
  type BotSettings,
} from '@/lib/bot-settings';
import { prisma } from '@/lib/prisma';
import { ensureDefaultPersonas } from '@/lib/ambient-bot';
import { PERSONA_STYLES, STYLE_SET } from '@/lib/ambient-lines';

const PERSONA_NAME_MAX = 8;
const PERSONA_NAME_MIN = 1;

type PersonaInput = {
  id?: string;
  name?: string;
  style?: string;
  enabled?: boolean;
};

async function loadPersonas() {
  return prisma.botPersona.findMany({
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, style: true, enabled: true, sort: true, userId: true },
  });
}

function settingsPayload(settings: BotSettings, personas: Awaited<ReturnType<typeof loadPersonas>>) {
  return {
    ...settings,
    personas,
    styles: PERSONA_STYLES,
    limits: {
      maxCount: AMBIENT_MAX_COUNT,
      idleMin: AMBIENT_IDLE_MIN,
      idleMax: AMBIENT_IDLE_MAX,
      nameMax: PERSONA_NAME_MAX,
    },
  };
}

// 读取机器人设置（含陪聊机器人的开关、数量与人设名单）
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  // 首次打开后台时把默认人设补上，管理员直接改名即可
  await ensureDefaultPersonas().catch(() => {});
  const [settings, personas] = await Promise.all([getBotSettings(), loadPersonas()]);
  return NextResponse.json(settingsPayload(settings, personas));
}

/**
 * 保存人设名单：按提交顺序重排，未提交的删除。
 * 名字唯一、最多 10 个、1-8 字；改完立刻同步到对应的 User 行，群里马上生效。
 */
async function savePersonas(input: PersonaInput[]) {
  const cleaned = input.map((p, i) => ({
    id: typeof p.id === 'string' && p.id ? p.id : undefined,
    name: String(p.name ?? '').trim(),
    style: STYLE_SET.has(String(p.style)) ? String(p.style) : 'warm',
    enabled: p.enabled !== false,
    sort: i,
  }));

  if (cleaned.length > AMBIENT_MAX_COUNT) {
    return { error: `最多只能有 ${AMBIENT_MAX_COUNT} 个陪聊机器人` } as const;
  }
  const seen = new Set<string>();
  for (const p of cleaned) {
    if (p.name.length < PERSONA_NAME_MIN || p.name.length > PERSONA_NAME_MAX) {
      return { error: `名称需要 ${PERSONA_NAME_MIN}-${PERSONA_NAME_MAX} 个字：「${p.name}」` } as const;
    }
    if (seen.has(p.name)) {
      return { error: `名称重复：「${p.name}」` } as const;
    }
    seen.add(p.name);
  }

  const existing = await prisma.botPersona.findMany({ select: { id: true } });
  const existingIds = new Set(existing.map((p) => p.id));
  const keepIds = new Set(cleaned.filter((p) => p.id && existingIds.has(p.id)).map((p) => p.id!));

  // 未提交的人设删除（对应的 User 保留，历史消息还要显示原发送者）
  await prisma.botPersona.deleteMany({ where: { id: { notIn: [...keepIds] } } });

  for (const p of cleaned) {
    if (p.id && existingIds.has(p.id)) {
      const row = await prisma.botPersona.update({
        where: { id: p.id },
        data: { name: p.name, style: p.style, enabled: p.enabled, sort: p.sort },
      });
      if (row.userId) {
        await prisma.user
          .update({ where: { id: row.userId }, data: { name: p.name } })
          .catch(() => {});
      }
    } else {
      const row = await prisma.botPersona.create({
        data: { name: p.name, style: p.style, enabled: p.enabled, sort: p.sort },
      });
      // 先建账号：这样后台一保存，群里立刻就有这个人
      const user = await prisma.user.create({
        data: {
          name: p.name,
          role: 'employee',
          isGuest: false,
          isBot: true,
          botKind: 'ambient',
        },
      });
      await prisma.botPersona.update({
        where: { id: row.id },
        data: { userId: user.id },
      });
    }
  }

  return { ok: true } as const;
}

// 修改机器人设置：布尔开关 + 陪聊机器人参数 + 人设名单
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const patch: Partial<BotSettings> = {};

  for (const key of BOT_SETTING_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      return NextResponse.json({ error: `参数 ${key} 必须是布尔值` }, { status: 400 });
    }
    patch[key] = value;
  }

  if (body.ambientEnabled !== undefined) {
    if (typeof body.ambientEnabled !== 'boolean') {
      return NextResponse.json({ error: '参数 ambientEnabled 必须是布尔值' }, { status: 400 });
    }
    patch.ambientEnabled = body.ambientEnabled;
  }
  if (body.ambientCount !== undefined) {
    const raw = Number(body.ambientCount);
    if (!Number.isFinite(raw) || raw < 0 || raw > AMBIENT_MAX_COUNT) {
      return NextResponse.json(
        { error: `启动数量需要在 0-${AMBIENT_MAX_COUNT} 之间` },
        { status: 400 },
      );
    }
    patch.ambientCount = clampAmbientCount(raw);
  }
  if (body.ambientIdleMinutes !== undefined) {
    const raw = Number(body.ambientIdleMinutes);
    if (!Number.isFinite(raw) || raw < AMBIENT_IDLE_MIN || raw > AMBIENT_IDLE_MAX) {
      return NextResponse.json(
        { error: `冷场时间需要在 ${AMBIENT_IDLE_MIN}-${AMBIENT_IDLE_MAX} 分钟之间` },
        { status: 400 },
      );
    }
    patch.ambientIdleMinutes = clampIdleMinutes(raw);
  }

  const hasPersonas = Array.isArray(body.personas);
  if (hasPersonas) {
    const result = await savePersonas(body.personas as PersonaInput[]);
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
  }

  if (Object.keys(patch).length === 0 && !hasPersonas) {
    return NextResponse.json({ error: '没有需要修改的设置' }, { status: 400 });
  }

  const settings = Object.keys(patch).length > 0 ? await updateBotSettings(patch) : await getBotSettings();
  invalidateBotSettingsCache();
  const personas = await loadPersonas();
  return NextResponse.json(settingsPayload(settings, personas));
}
