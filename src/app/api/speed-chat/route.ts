import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { publish } from '@/lib/realtime';
import { getBotSettings } from '@/lib/bot-settings';
import { ensureBotUser } from '@/lib/bot';
import {
  SPEED_CHAT_NAME,
  SPEED_CHAT_BOT_NAME,
  destroySpeedChat,
  speedChatDisplayName,
  speedChatExpiry,
  todayActiveCandidates,
  todaySpeedChats,
  todayStart,
} from '@/lib/speed-chat';
import { hasBlockBetween } from '@/lib/blocks';
import { NextResponse } from 'next/server';

// 当日参与过匿名速聊的人数（去重、排除机器人），用于游客引导卡片
export async function GET() {
  const today = todayStart();
  const rows = await prisma.conversation.findMany({
    where: { anonymous: true, createdAt: { gte: today } },
    select: {
      members: { select: { userId: true, user: { select: { isBot: true } } } },
    },
  });

  const ids = new Set<number>();
  for (const conv of rows) {
    for (const m of conv.members) {
      if (!m.user.isBot) ids.add(m.userId);
    }
  }
  return NextResponse.json({ participants: ids.size });
}

// 随机匿名速聊：注册用户从当日登录过的注册用户中随机匹配一位
// 匹配不到时由萤火虫小助手兜底陪聊
export async function POST() {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }
  if (user.isGuest) {
    return NextResponse.json(
      { error: '匿名速聊仅对注册用户开放，登录注册后即可使用' },
      { status: 403 },
    );
  }
  if (!isWorkingHours()) {
    return NextResponse.json({ error: '下班了，萤火虫已归林 🕯️' }, { status: 403 });
  }

  const existing = await todaySpeedChats(user.id);
  // 当天已匹配到真人：直接回到该会话，避免重复建会话
  const matchedConv = existing.find((c) =>
    c.members.some((m) => m.userId !== user.id && !m.user.isBot),
  );
  if (matchedConv) {
    const partner = matchedConv.members.find((m) => m.userId !== user.id && !m.user.isBot);
    // 中途出现拉黑关系后，匿名速聊不再可用，销毁旧会话重新匹配
    if (partner && (await hasBlockBetween(user.id, partner.userId))) {
      await destroySpeedChat(matchedConv.id).catch(() => {});
    } else {
      return NextResponse.json({
        id: matchedConv.id,
        name: speedChatDisplayName(matchedConv),
        matched: true,
        fallback: false,
        reused: true,
      });
    }
  }

  const candidates = await todayActiveCandidates(user.id);

  // 没有可匹配的用户：用机器人兜底陪聊
  if (candidates.length === 0) {
    const settings = await getBotSettings();
    if (!settings.enabled) {
      return NextResponse.json(
        { error: '暂时没有可匹配的伙伴，机器人也在休息，稍后再试试吧' },
        { status: 404 },
      );
    }

    const bot = await ensureBotUser();
    const botConv = existing.find((c) =>
      c.members.some((m) => m.user.isBot),
    );
    if (botConv) {
      return NextResponse.json({
        id: botConv.id,
        name: speedChatDisplayName(botConv),
        matched: false,
        fallback: true,
        reused: true,
      });
    }

    const conv = await prisma.conversation.create({
      data: {
        type: 'private',
        isPublic: false,
        anonymous: true,
        expiresAt: speedChatExpiry(),
        name: SPEED_CHAT_BOT_NAME,
        members: {
          create: [{ userId: user.id, role: 'member' }, { userId: bot.id, role: 'member' }],
        },
      },
    });
    await prisma.privateMessage.create({
      data: {
        senderId: bot.id,
        receiverId: user.id,
        conversationId: conv.id,
        content:
          '现在暂时没有其他伙伴可以匹配，我先来陪你聊聊吧～\n' +
          '直接发消息就行，这个匿名速聊仅今天有效。',
      },
    });
    publish({ type: 'conversation' });

    return NextResponse.json({
      id: conv.id,
      name: speedChatDisplayName(conv),
      matched: false,
      fallback: true,
      reused: false,
    });
  }

  // 随机匹配一位当日登录过的注册用户
  const targetUserId = candidates[Math.floor(Math.random() * candidates.length)];
  const conv = await prisma.conversation.create({
    data: {
      type: 'private',
      isPublic: false,
      anonymous: true,
      expiresAt: speedChatExpiry(),
      name: SPEED_CHAT_NAME,
      members: {
        create: [
          { userId: user.id, role: 'member' },
          { userId: targetUserId, role: 'member' },
        ],
      },
    },
  });
  // 通知双方会话列表出现新的匿名速聊
  publish({ type: 'conversation' });

  return NextResponse.json({
    id: conv.id,
    name: speedChatDisplayName(conv),
    matched: true,
    fallback: false,
    reused: false,
  });
}
