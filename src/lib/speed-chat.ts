// 匿名速聊：隐藏双方真实身份的临时会话
// - 仅注册用户可发起，从当天登录过的注册用户中随机匹配
// - 匹配不到时由萤火虫小助手兜底陪聊
// - 会话当天有效，次日不再出现在会话列表

import { prisma } from './prisma';

// 匿名速聊默认展示名（兜底会话单独命名，保留机器人标识）
export const SPEED_CHAT_NAME = '匿名速聊';
export const SPEED_CHAT_BOT_NAME = `匿名速聊 · 萤火虫小助手`;

// 当天剩余时间里有效的过期时间：次日 00:00
export function speedChatExpiry() {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d;
}

// 匿名会话展示名：真人会话带随机代号，便于区分；兜底会话直接展示机器人
export function speedChatDisplayName(conv: { id: string; name: string | null }) {
  if (conv.name?.includes('小助手')) return conv.name;
  return `${SPEED_CHAT_NAME} #${conv.id.slice(-4).toUpperCase()}`;
}

// 匿名会话中对方的统一称呼与头像占位（不返回任何真实身份信息）
export const ANONYMOUS_PARTNER = { id: -1, name: '神秘萤火虫', avatar: null };

/**
 * 匿名速聊消息脱敏：非本人、非机器人的发送者统一替换为匿名身份
 * 自己与机器人的消息保留原样（自己不会被自己隐藏，机器人需明确标识）
 * 同时抹掉对方真实用户 ID，避免被用于发起定向私聊
 */
export function anonymizePrivateMessage<T>(m: T, meId: number): T {
  const msg = m as unknown as {
    senderId?: number;
    receiverId?: number;
    sender?: { id: number; isBot?: boolean };
    replyTo?: { senderId?: number; sender?: { id: number; isBot?: boolean } | null } | null;
  };
  if (!msg.sender) return m;

  const keep = msg.senderId === meId || !!msg.sender.isBot;
  // 只保留展示必需的白名单字段，避免真实姓名、手机号等随 sender 一起返回
  const mask = <S extends { id: number; isBot?: boolean }>(sender: S): S => {
    if (!sender || sender.id === meId || sender.isBot) return sender;
    return {
      ...ANONYMOUS_PARTNER,
      isBot: false,
      isGuest: false,
    } as unknown as S;
  };

  const out = { ...msg, sender: mask(msg.sender) } as typeof msg;
  if (!keep) out.senderId = ANONYMOUS_PARTNER.id;
  // 自己消息里的 receiverId 指向对方，同样替换为匿名 ID
  if (msg.senderId === meId && msg.receiverId != null && msg.receiverId !== meId) {
    out.receiverId = ANONYMOUS_PARTNER.id;
  }
  if (msg.replyTo?.sender) {
    out.replyTo = {
      ...msg.replyTo,
      senderId: ANONYMOUS_PARTNER.id,
      sender: mask(msg.replyTo.sender),
    };
  }
  return out as T;
}

// 当天的起点（本地时区）
export function todayStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// 当天登录过的注册用户（排除自己、游客、机器人、封禁与注销账号、拉黑关系）
export async function todayActiveCandidates(excludeUserId: number) {
  const logs = await prisma.loginLog.findMany({
    where: {
      createdAt: { gte: todayStart() },
      success: true,
      user: {
        isGuest: false,
        isBot: false,
        banned: false,
        deletedAt: null,
        id: { not: excludeUserId },
        // 拉黑关系双向排除：不能匹配到拉黑我的人，也不能匹配到我拉黑的人
        blocksSent: { none: { blockedId: excludeUserId } },
        blocksReceived: { none: { blockerId: excludeUserId } },
      },
    },
    select: { userId: true },
    distinct: ['userId'],
  });
  return logs.map((l) => l.userId).filter((id) => id !== excludeUserId);
}

// 当天仍然有效的匿名速聊会话
export async function todaySpeedChats(userId: number) {
  return prisma.conversation.findMany({
    where: {
      type: 'private',
      anonymous: true,
      deletedAt: null,
      members: { some: { userId } },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: {
      members: { include: { user: { select: { id: true, isBot: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

// 销毁匿名速聊：消息、成员关系与会话一并删除，双方列表同时移除
export async function destroySpeedChat(conversationId: string) {
  await prisma.$transaction(async (tx) => {
    // 先解除引用关系，避免自引用外键阻塞删除
    await tx.privateMessage.updateMany({
      where: { conversationId },
      data: { replyToId: null },
    });
    await tx.privateMessage.deleteMany({ where: { conversationId } });
    await tx.groupMember.deleteMany({ where: { conversationId } });
    await tx.conversation.delete({ where: { id: conversationId } });
  });
}
