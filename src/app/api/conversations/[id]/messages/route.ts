import { prisma } from '@/lib/prisma';
import { getCurrentUser, getStaleSessionUid } from '@/lib/auth';
import { isWorkingHours } from '@/lib/work-hours';
import { moderateText, checkPolitical, checkSensitiveLink } from '@/lib/moderation';
import { getCustomBlockedWords } from '@/lib/blocked-words';
import { blockIfIpBanned, banIp, banIpsOfUser, getClientIp } from '@/lib/ip-ban';
import { ensureBotMembership, ensureDailyBotMessage, ensureWelcomeMessage, isBotCommandText, maybeBotReply, speedChatBotReply } from '@/lib/bot';
import { anonymizePrivateMessage } from '@/lib/speed-chat';
import { hasBlockBetween } from '@/lib/blocks';
import { isUploadUrl } from '@/lib/upload-paths';
import { publish } from '@/lib/realtime';
import { awardInteractionExp } from '@/lib/titles';
import { trackEvent } from '@/lib/analytics';
import { NextRequest, NextResponse } from 'next/server';

// 公共大群 ID（系统默认）
const PUBLIC_GROUP_ID = 'public-firefly';

// 防刷屏：同一用户连续发送同一条消息达到该数量即拦截
const SPAM_REPEAT_LIMIT = 3;
// 涉政敏感言论：同一天累计达到该次数即封禁账号与 IP
const POLITICAL_BAN_THRESHOLD = 3;
const POLITICAL_BAN_DAYS = 3;

// 获取群聊消息
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getCurrentUser();
  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get('cursor');
  const limit = parseInt(searchParams.get('limit') ?? '50', 10);

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) return NextResponse.json({ error: '会话不存在' }, { status: 404 });

  // 公共大群：确保机器人是成员，并每天发一条自我介绍
  if (id === PUBLIC_GROUP_ID) {
    await ensureBotMembership(id).catch(() => {});
    await ensureDailyBotMessage(id).catch(() => {});
  }

  // 检查成员权限
  const isMember = await prisma.groupMember.findFirst({
    where: { conversationId: id, userId: user.id },
  });

  if (!isMember && conv.type === 'group' && id !== 'public-firefly') {
    // 只有两个人的群视为私聊，其他人不能查看或加入
    const memberCount = await prisma.groupMember.count({
      where: { conversationId: id },
    });
    if (memberCount === 2 && id !== PUBLIC_GROUP_ID) {
      return NextResponse.json({ error: '这是私聊，无权访问' }, { status: 403 });
    }
    // 自动加入公开群
    if (conv.isPublic && !conv.requireApprove) {
      await prisma.groupMember.create({
        data: { conversationId: id, userId: user.id, role: 'member' },
      });
      // 新成员入群欢迎（仅公共大群生效，幂等）
      await ensureWelcomeMessage(id, user.id, user.name).catch(() => {});
    } else {
      return NextResponse.json({ error: '无权访问' }, { status: 403 });
    }
  }

  // 私聊消息仅限参与者读取
  if (conv.type === 'private' && !isMember) {
    return NextResponse.json({ error: '无权访问' }, { status: 403 });
  }

  // 私聊消息
  if (conv.type === 'private') {
    const messages = await prisma.privateMessage.findMany({
      where: {
        conversationId: id,
      },
      include: {
        sender: true,
        replyTo: { include: { sender: true } },
      },
      orderBy: { createdAt: 'desc' },
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0, // cursor 本身会被包含，向后翻页时跳过
      take: Math.min(limit, 100),
    });
    const list = messages.reverse();
    // 匿名速聊：隐藏对方真实昵称与头像
    return NextResponse.json(
      conv.anonymous ? list.map((m) => anonymizePrivateMessage(m, user.id)) : list,
    );
  }

  // 群聊消息
  const messages = await prisma.message.findMany({
    where: { conversationId: id },
    include: {
      sender: true,
      replyTo: { include: { sender: true } },
    },
    orderBy: { createdAt: 'desc' },
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0, // cursor 本身会被包含，向后翻页时跳过
    take: Math.min(limit, 100),
  });

  return NextResponse.json(messages.reverse());
}

// 发送群聊消息
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // 关联被封禁用户的 IP 在封禁期内不允许发言
  const ipBlocked = await blockIfIpBanned(req.headers);
  if (ipBlocked) return ipBlocked;

  // 会话过期不能当成“没登录”：getCurrentUser 会顺手建一个游客，
  // 结果是登录用户的消息被记到陌生人名下。这里直接返回 401，由前端引导重新登录。
  const staleUid = await getStaleSessionUid();
  if (staleUid) {
    const staleUser = await prisma.user.findUnique({
      where: { id: staleUid },
      select: { isGuest: true, deletedAt: true },
    });
    if (staleUser && !staleUser.isGuest && !staleUser.deletedAt) {
      return NextResponse.json({ error: '登录已过期，请重新登录' }, { status: 401 });
    }
  }

  const user = await getCurrentUser();
  if (user.banned) {
    return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
  }

  if (!(await isWorkingHours())) {
    return NextResponse.json(
      { error: '下班了，景天也打烊了 🌿' },
      { status: 403 },
    );
  }

  const { id } = await params;
  const { content, imageUrl, replyToId } = await req.json();

  const text = typeof content === 'string' ? content.trim() : '';
  // 仅允许站内上传的图片路径（支持 chat/<会话>/<年月>/ 这类多级目录），避免外部链接注入
  const image = isUploadUrl(imageUrl) ? imageUrl : null;
  const providedImage = typeof imageUrl === 'string' && imageUrl.trim().length > 0;

  // 纯图片消息合法：正文可为空，只要有图片即可
  if (text.length === 0 && !image) {
    return NextResponse.json(
      { error: providedImage ? '图片地址不合法，请重新上传' : '消息不能为空' },
      { status: 400 },
    );
  }

  // 敏感词屏蔽（内置词库 + 后台自定义屏蔽词）
  const customWords = await getCustomBlockedWords();
  const moderated = moderateText(text, customWords);
  // 图片消息用占位文案，便于会话列表预览与引用展示
  const finalContent = moderated.text || (image ? '[图片]' : '');

  const conv = await prisma.conversation.findUnique({ where: { id } });
  if (!conv) return NextResponse.json({ error: '会话不存在' }, { status: 404 });

  // 已被后台封禁的群聊禁止发言
  if (conv.type === 'group' && conv.banned) {
    return NextResponse.json({ error: '该群聊已被封禁，无法发送消息' }, { status: 403 });
  }

  // 色情网站 / 敏感引流链接：一经发现直接永久封禁账号
  const sensitiveLink = checkSensitiveLink(text);
  if (sensitiveLink.hit) {
    await prisma.moderationAlert
      .create({
        data: {
          conversationId: id,
          conversationName: conv.name ?? (conv.type === 'private' ? '私聊' : null),
          senderId: user.id,
          senderName: user.name,
          content: text.slice(0, 500),
          severity: 'extreme',
          imageUrl: image,
        },
      })
      .catch(() => {});

    await prisma.user
      .update({ where: { id: user.id }, data: { banned: true, bannedUntil: null } })
      .catch(() => {});
    await banIpsOfUser(user.id).catch(() => {});
    const ip = getClientIp(req.headers);
    if (ip) await banIp(ip, user.id, '发布色情/敏感网站').catch(() => {});

    return NextResponse.json(
      { error: '发布色情或敏感网站内容，账号已被永久封禁' },
      { status: 403 },
    );
  }

  // 涉政敏感言论：整条拦截并记一次违规，当天累计 3 次封禁账号与 IP 3 天
  const political = checkPolitical(text);
  if (political.hit) {
    await prisma.moderationAlert
      .create({
        data: {
          conversationId: id,
          conversationName: conv.name ?? (conv.type === 'private' ? '私聊' : null),
          senderId: user.id,
          senderName: user.name,
          content: text,
          severity: 'political',
          imageUrl: image,
        },
      })
      .catch(() => {});

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const todayCount = await prisma.moderationAlert.count({
      where: { senderId: user.id, severity: 'political', createdAt: { gte: dayStart } },
    });

    if (todayCount >= POLITICAL_BAN_THRESHOLD) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          banned: true,
          bannedUntil: new Date(Date.now() + POLITICAL_BAN_DAYS * 24 * 3600_000),
        },
      });
      await banIpsOfUser(user.id);
      const ip = getClientIp(req.headers);
      if (ip) await banIp(ip, user.id, '发布涉政敏感言论');

      return NextResponse.json(
        {
          error: `今日多次发布涉政敏感言论，账号与当前 IP 已被封禁 ${POLITICAL_BAN_DAYS} 天`,
        },
        { status: 403 },
      );
    }

    return NextResponse.json(
      {
        error: `该内容涉及敏感话题，已被拦截（今日第 ${todayCount} 次，累计 ${POLITICAL_BAN_THRESHOLD} 次将封禁账号）`,
      },
      { status: 403 },
    );
  }

  // 确保用户是成员
  let isMember = await prisma.groupMember.findFirst({
    where: { conversationId: id, userId: user.id },
  });

  // 自动加入公开群
  if (!isMember && conv.isPublic && !conv.requireApprove) {
    // 只有两个人的群视为私聊，其他人不能加入发言
    const memberCount = await prisma.groupMember.count({
      where: { conversationId: id },
    });
    if (memberCount === 2 && id !== PUBLIC_GROUP_ID) {
      return NextResponse.json({ error: '这是私聊，无法加入' }, { status: 403 });
    }
    await prisma.groupMember.create({
      data: { conversationId: id, userId: user.id, role: 'member' },
    });
    // 新成员入群欢迎（仅公共大群生效，幂等）
    await ensureWelcomeMessage(id, user.id, user.name).catch(() => {});
    isMember = { conversationId: id, userId: user.id, role: 'member' } as any;
  }

  if (!isMember) {
    return NextResponse.json({ error: '无权发言，请先加入群聊' }, { status: 403 });
  }

  // 防刷屏：该用户最近连续发送的消息完全相同时，拦截本次发送
  const recent = conv.type === 'private'
    ? await prisma.privateMessage.findMany({
        where: { conversationId: id, senderId: user.id },
        orderBy: { createdAt: 'desc' },
        take: SPAM_REPEAT_LIMIT - 1,
        select: { content: true, imageUrl: true },
      })
    : await prisma.message.findMany({
        where: { conversationId: id, senderId: user.id },
        orderBy: { createdAt: 'desc' },
        take: SPAM_REPEAT_LIMIT - 1,
        select: { content: true, imageUrl: true },
      });

  const repeated =
    recent.length === SPAM_REPEAT_LIMIT - 1 &&
    recent.every(
      (m) => m.content === finalContent && (m.imageUrl ?? null) === (image ?? null),
    );

  // 机器人指令（签到、打劫等）本身有每日次数限制，不按刷屏拦截
  const isBotCommand = isBotCommandText(text, id);

  if (repeated && !isBotCommand) {
    return NextResponse.json(
      { error: `请勿刷屏：同一条消息连续发送 ${SPAM_REPEAT_LIMIT} 次已被拦截` },
      { status: 429 },
    );
  }

  // 私聊
  if (conv.type === 'private') {
    const otherMember = await prisma.groupMember.findFirst({
      where: { conversationId: id, NOT: { userId: user.id } },
      select: { userId: true, user: { select: { isBot: true } } },
    });

    // 拉黑关系下任何形式的私聊都不允许发送，但历史消息仍然可查看
    if (otherMember && (await hasBlockBetween(user.id, otherMember.userId))) {
      return NextResponse.json(
        {
          error: conv.anonymous
            ? '暂时无法发送私聊消息'
            : '你们之间存在拉黑关系，暂时无法发送私聊消息',
        },
        { status: 403 },
      );
    }

    const pm = await prisma.privateMessage.create({
      data: {
        senderId: user.id,
        receiverId: otherMember?.userId ?? user.id,
        content: finalContent,
        imageUrl: image,
        replyToId: replyToId ?? null,
        conversationId: id,
      },
      include: {
        sender: true,
        replyTo: { include: { sender: true } },
      },
    });
    await prisma.conversation.update({
      where: { id },
      data: { updatedAt: new Date() },
    });
    // 发送者自己的消息不应计入未读：同步更新 lastReadAt；新消息让双方会话重新出现在列表中
    await prisma.groupMember.update({
      where: { conversationId_userId: { conversationId: id, userId: user.id } },
      data: { lastReadAt: new Date(), hiddenAt: null },
    });
    if (otherMember) {
      await prisma.groupMember.updateMany({
        where: { conversationId: id, userId: otherMember.userId },
        data: { hiddenAt: null },
      });
    }
    // 长连接推送：通知双方立即拉取这条私聊消息
    publish({ type: 'message', conversationId: id });

    // 运营埋点：游客真的开口了（每人每天只记一次）
    if (user.isGuest) {
      await trackEvent({
        name: 'guest_message',
        userId: user.id,
        guest: true,
        source: conv.anonymous ? 'speed-chat' : 'private',
      });
    }

    // 匿名速聊兜底：对方是机器人时自动陪聊
    if (conv.anonymous && otherMember?.user?.isBot) {
      await speedChatBotReply({
        conversationId: id,
        text: finalContent,
        senderId: user.id,
        senderName: user.name,
        ip: getClientIp(req.headers),
      }).catch(() => {});
    }

    const payload = { ...pm, moderated: moderated.hit };
    return NextResponse.json(
      conv.anonymous ? anonymizePrivateMessage(payload, user.id) : payload,
    );
  }

  // 群聊
  const message = await prisma.message.create({
    data: {
      conversationId: id,
      senderId: user.id,
      content: finalContent,
      imageUrl: image,
      replyToId: replyToId ?? null,
    },
    include: {
      sender: true,
      replyTo: { include: { sender: true } },
    },
  });

  await prisma.conversation.update({
    where: { id },
    data: { updatedAt: new Date() },
  });

  // 运营埋点：游客真的开口了（每人每天只记一次）
  if (user.isGuest) {
    await trackEvent({
      name: 'guest_message',
      userId: user.id,
      guest: true,
      source: 'group',
    });
  }

  // 公共大群命中机器人指令（@机器人或签到/打劫等明确指令）时自动回复
  await maybeBotReply({
    conversationId: id,
    text: finalContent,
    senderName: user.name,
    senderId: user.id,
    replyToId: message.id,
    ip: getClientIp(req.headers),
  }).catch(() => {});

  // 群内互动成长值：注册用户每天前 20 条群消息每条 +2
  await awardInteractionExp(user.id).catch(() => {});

  // 仅违法乱纪类（极度危险）内容才生成后台预警，并保留该群会话用于取证
  if (moderated.hit && moderated.severity === 'extreme') {
    await prisma.moderationAlert
      .create({
        data: {
          conversationId: id,
          conversationName: conv.name,
          senderId: user.id,
          senderName: user.name,
          content: finalContent,
          severity: moderated.severity ?? 'normal',
          // 文字违规常伴着一张图，把图一并留给后台，判断时不用只靠想象
          imageUrl: image,
        },
      })
      .catch(() => {});
  }

  // 发送者自己的消息不应计入未读：同步更新 lastReadAt
  await prisma.groupMember.update({
    where: { conversationId_userId: { conversationId: id, userId: user.id } },
    data: { lastReadAt: new Date(), hiddenAt: null },
  });

  // 新消息让已删除该会话的成员重新看到会话
  await prisma.groupMember.updateMany({
    where: { conversationId: id, hiddenAt: { not: null } },
    data: { hiddenAt: null },
  });

  // 长连接推送：在线成员收到后立即拉取新消息（含机器人回复）
  publish({ type: 'message', conversationId: id });

  return NextResponse.json({ ...message, moderated: moderated.hit });
}
