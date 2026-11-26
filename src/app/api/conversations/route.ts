import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { ensureBotMembership, ensureWelcomeMessage } from '@/lib/bot';
import {
  ANONYMOUS_PARTNER,
  speedChatDisplayName,
} from '@/lib/speed-chat';
import { NextRequest, NextResponse } from 'next/server';

// 公共群聊 ID（系统默认）
const PUBLIC_GROUP_ID = 'public-firefly';
// 公共大群的展示名：改名后老库里的群名也在这里同步，不用手工迁移
const PUBLIC_GROUP_NAME = '景天大群';

// 获取当前用户可见的所有会话
export async function GET() {
  const user = await getCurrentUser();

  // 确保公共大群存在且用户是成员
  let publicConv = await prisma.conversation.findUnique({
    where: { id: PUBLIC_GROUP_ID },
  });

  if (!publicConv) {
    publicConv = await prisma.conversation.create({
      data: {
        id: PUBLIC_GROUP_ID,
        type: 'group',
        name: PUBLIC_GROUP_NAME,
        description: '所有打工人的快乐老家',
        isPublic: true,
        requireApprove: false,
        owner: { connect: { id: user.id } },
      },
    });
  } else if (publicConv.name !== PUBLIC_GROUP_NAME) {
    // 系统大群名固定跟随产品名：历史数据里叫「萤火虫大群」，这里一次性纠正
    publicConv = await prisma.conversation.update({
      where: { id: PUBLIC_GROUP_ID },
      data: { name: PUBLIC_GROUP_NAME },
    });
  }

  await prisma.groupMember.upsert({
    where: {
      conversationId_userId: {
        conversationId: publicConv.id,
        userId: user.id,
      },
    },
    update: {},
    create: {
      conversationId: publicConv.id,
      userId: user.id,
      role: user.id === publicConv.ownerId ? 'owner' : 'member',
    },
  });

  // 公共大群常驻一个机器人成员
  await ensureBotMembership(publicConv.id).catch(() => {});

  // 新成员入群欢迎（幂等：已欢迎过会自动跳过，不重复发）
  await ensureWelcomeMessage(publicConv.id, user.id, user.name).catch(() => {});

  // 群聊会话：我加入的 + 所有公开群（未加入也直接显示在列表中）
  const groupConvs = await prisma.conversation.findMany({
    where: {
      type: 'group',
      deletedAt: null,
      OR: [{ isPublic: true }, { members: { some: { userId: user.id } } }],
    },
    include: {
      members: {
        include: { user: true },
        orderBy: { joinedAt: 'asc' },
      },
      messages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        include: { sender: { select: { name: true } } },
      },
      privateMessages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        include: { sender: { select: { name: true } } },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  // 获取私聊会话
  const privateConvs = await prisma.conversation.findMany({
    where: {
      type: 'private',
      deletedAt: null,
      members: { some: { userId: user.id } },
      AND: [
        // 还没有任何消息的普通私聊不进入列表：只点了头像不算建立会话；
        // 匿名速聊即使还没发言也展示，方便刚匹配的双方进入
        { OR: [{ privateMessages: { some: {} } }, { anonymous: true }] },
        // 匿名速聊仅当天有效，过期后不再出现在列表
        { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      ],
    },
    include: {
      members: {
        include: { user: true },
      },
      messages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        include: { sender: { select: { name: true } } },
      },
      privateMessages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        include: { sender: { select: { name: true } } },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  // 计算未读数：对每个已加入会话，统计 createdAt > 我上次已读时间 的消息数
  // 只有两个人的群视为私聊：非成员不可见
  const visibleGroupConvs = groupConvs.filter(
    (c) => c.members.length !== 2 || c.members.some((m) => m.userId === user.id),
  );
  const allConvs = [...visibleGroupConvs, ...privateConvs];

  // 今日发言人数：统计当天在群内发过消息的去重人数
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const todaySpeakers = new Map<string, number>();
  const groupIds = visibleGroupConvs.map((c) => c.id);
  if (groupIds.length > 0) {
    const speakers = await prisma.message.groupBy({
      by: ['conversationId', 'senderId'],
      where: { conversationId: { in: groupIds }, createdAt: { gte: dayStart } },
    });
    for (const s of speakers) {
      todaySpeakers.set(s.conversationId, (todaySpeakers.get(s.conversationId) ?? 0) + 1);
    }
  }

  const myMemberships = new Map<string, Date | null>();
  const pinnedMap = new Map<string, boolean>();
  const hiddenIds = new Set<string>();
  const roleMap = new Map<string, string | null>();
  for (const c of allConvs) {
    const me = c.members.find((m) => m.userId === user.id);
    myMemberships.set(c.id, me?.lastReadAt ?? null);
    roleMap.set(c.id, me?.role ?? null);
    if (me?.pinnedAt) pinnedMap.set(c.id, true);
    if (me?.hiddenAt) hiddenIds.add(c.id);
  }

  // 群公告已读时间：用原生 SQL 单独取。
  // 这一列是后加的，走 Prisma 类型化字段会依赖客户端是否已重新生成（未重启时读不到），
  // 原生查询不依赖生成的 datamodel，新老客户端都能取到。
  const announcementSeenMap = new Map<string, Date | null>();
  try {
    const seenRows = await prisma.$queryRawUnsafe<
      Array<{ conversationId: string; announcementSeenAt: Date | string | null }>
    >(
      'SELECT "conversationId", "announcementSeenAt" FROM "GroupMember" WHERE "userId" = ?',
      user.id,
    );
    for (const row of seenRows) {
      announcementSeenMap.set(
        row.conversationId,
        row.announcementSeenAt ? new Date(row.announcementSeenAt) : null,
      );
    }
  } catch {
    // 老库还没有这一列时忽略：前端会回落到本地记录，不影响其他功能
  }

  const all = allConvs
    // 用户主动删除的会话不再展示
    .filter((c) => !hiddenIds.has(c.id))
    .map((c) => {
    const joined = c.type === 'private' || c.members.some((m) => m.userId === user.id);
    // 私聊消息存在 PrivateMessage 表，群聊存在 Message 表
    const lastMsg = c.type === 'private' ? c.privateMessages[0] : c.messages[0];
    const lastReadAt = myMemberships.get(c.id);
    // 匿名速聊：隐藏对方真实身份，只展示匿名代号与统一称呼
    const anonymous = c.type === 'private' && c.anonymous;
    const botMember = c.members.find((m) => m.user.isBot && m.userId !== user.id);
    const anonymousSenderName = (senderId?: number) => {
      if (!anonymous || !senderId) return null;
      if (senderId === user.id) return '我';
      if (senderId === botMember?.userId) return botMember.user.name;
      return ANONYMOUS_PARTNER.name;
    };
    return {
      id: c.id,
      type: c.type,
      name: anonymous ? speedChatDisplayName(c) : (c.name ?? getPrivateName(c, user.id)),
      description: c.description,
      isPublic: c.isPublic,
      requireApprove: c.requireApprove,
      memberCount: c.members.length,
      anonymous,
      // 当天发言人数（去重），私聊恒为 0
      todaySpeakers: c.type === 'group' ? (todaySpeakers.get(c.id) ?? 0) : 0,
      joined,
      pinned: pinnedMap.get(c.id) ?? false,
      banned: c.banned,
      myRole: roleMap.get(c.id) ?? null,
      // 群公告：每个群仅一条，无公告时为 null
      announcement:
        c.type === 'group' && c.announcement
          ? {
              content: c.announcement,
              createdAt: c.announcementAt,
              by: c.announcementBy,
            }
          : null,
      // 我已读公告的时间（服务端持久化，重启 / 换设备后依然有效）
      announcementSeenAt: announcementSeenMap.get(c.id) ?? null,
      lastActivity: c.updatedAt,
      // 最后一条消息预览
      lastMessage: lastMsg
        ? {
            senderName:
              anonymousSenderName(lastMsg.senderId) ?? lastMsg.sender?.name ?? '未知',
            content: lastMsg.content,
            createdAt: lastMsg.createdAt,
          }
        : null,
      // 群头像：取前 9 个成员用于钉钉风格群头像；私聊取对方头像
      memberAvatars:
        c.type === 'group'
          ? c.members.slice(0, 9).map((m) => ({
              id: m.user.id,
              name: m.user.name,
              avatar: m.user.avatar,
            }))
          : anonymous && !botMember
            ? [{ ...ANONYMOUS_PARTNER }]
            : c.members
                .filter((m) => m.user.id !== user.id)
                .slice(0, 1)
                .map((m) => ({
                  id: m.user.id,
                  name: m.user.name,
                  avatar: m.user.avatar,
                })),
    };
  });

  // 未读数：对已加入的会话逐条 count（会话量小，可接受）
  for (const item of all) {
    const lastReadAt = myMemberships.get(item.id);
    if (!item.joined) {
      (item as any).unreadCount = 0;
      continue;
    }
    const where: any = {
      conversationId: item.id,
      senderId: { not: user.id },
    };
    if (lastReadAt) where.createdAt = { gt: lastReadAt };
    // 私聊消息存在 PrivateMessage 表，群聊存在 Message 表
    (item as any).unreadCount =
      item.type === 'private'
        ? await prisma.privateMessage.count({ where })
        : await prisma.message.count({ where });
  }

  // 置顶会话排在最前，其余按最后活跃时间倒序
  all.sort((a, b) => {
    const pa = a.pinned ? 1 : 0;
    const pb = b.pinned ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime();
  });

  return NextResponse.json(all);
}

function getPrivateName(conv: any, currentUserId: number): string {
  const other = conv.members.find((m: any) => m.userId !== currentUserId);
  return other?.user?.name ?? '私聊';
}

// 创建新群聊
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }
  const { name, description, isPublic, requireApprove } = await req.json();

  if (!name || name.trim().length < 2) {
    return NextResponse.json({ error: '群名至少 2 个字' }, { status: 400 });
  }

  const conv = await prisma.conversation.create({
    data: {
      type: 'group',
      name: name.trim(),
      description: description ?? '',
      isPublic: isPublic !== false,
      requireApprove: requireApprove === true,
      ownerId: user.id,
      members: {
        create: {
          userId: user.id,
          role: 'owner',
        },
      },
    },
    include: { members: true },
  });

  return NextResponse.json({
    id: conv.id,
    type: conv.type,
    name: conv.name,
    isPublic: conv.isPublic,
    requireApprove: conv.requireApprove,
    memberCount: 1,
    joined: true,
    memberAvatars: [
      { id: user.id, name: user.name, avatar: user.avatar ?? null },
    ],
  });
}
