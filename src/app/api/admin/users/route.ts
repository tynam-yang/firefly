import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { banIpsOfUser, liftIpsOfUser, IP_BAN_DAYS } from '@/lib/ip-ban';
import { isProtectedAdmin } from '@/lib/super-admin';
import { publish } from '@/lib/realtime';
import { maskRealName } from '@/lib/utils';

const PAGE_SIZE = 20;

// 用户列表（支持按昵称/手机号/真实姓名模糊搜索）
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  const type = searchParams.get('type') ?? '';
  const status = searchParams.get('status') ?? '';
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const where = {
    // 已注销账号不再出现在用户管理中
    deletedAt: null,
    ...(q
      ? {
          OR: [
            { name: { contains: q } },
            { phone: { contains: q } },
            { realName: { contains: q } },
          ],
        }
      : {}),
    ...(type === 'guest'
      ? { isGuest: true }
      : type === 'registered'
        ? { isGuest: false }
        : {}),
    ...(status === 'banned'
      ? { banned: true }
      : status === 'normal'
        ? { banned: false }
        : {}),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        phone: true,
        realName: true,
        isGuest: true,
        banned: true,
        createdAt: true,
        loginLogs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true, ip: true, browser: true, os: true, method: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  // 真实姓名在这里就脱敏，前端拿到的只有「张**」这种形式；
  // 搜索仍然按库里的完整姓名匹配，只是不把匹配到的全名回传。
  return NextResponse.json({
    total,
    page,
    users: users.map((u) => ({ ...u, realName: maskRealName(u.realName) })),
  });
}

// 封禁 / 解封（封禁时同步限制该用户最近使用的 IP）
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { id: rawId, banned } = await req.json();
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0 || typeof banned !== 'boolean') {
    return NextResponse.json({ error: '参数错误' }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  // 默认管理员不能被封禁
  if (banned && isProtectedAdmin(target)) {
    return NextResponse.json({ error: '该账号为系统管理员，不能封禁' }, { status: 400 });
  }

  // 后台手动封禁按永久处理，清掉可能存在的临时封禁到期时间
  await prisma.user.update({
    where: { id },
    data: { banned, ...(banned ? { bannedUntil: null } : {}) },
  });

  // 封禁：把该用户最近登录用过的 IP 一并封禁 3 天；解封：撤销对应的 IP 封禁
  if (banned) {
    const bannedIps = await banIpsOfUser(id);
    return NextResponse.json({ ok: true, bannedIps, days: IP_BAN_DAYS });
  }

  await liftIpsOfUser(id);
  return NextResponse.json({ ok: true, bannedIps: [] });
}

// 删除用户：保留聊天记录，群主自动转让；无成员时解散群
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: '缺少用户 ID' }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: '用户不存在' }, { status: 404 });
  }
  // 默认管理员不能被删除
  if (isProtectedAdmin(target)) {
    return NextResponse.json({ error: '该账号为系统管理员，不能删除' }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    // 1. 该用户作为群主的群：转让给最早进群的人，没人则解散
    const ownedGroups = await tx.conversation.findMany({
      where: { ownerId: id, type: 'group' },
      select: { id: true },
    });
    for (const conv of ownedGroups) {
      const heir = await tx.groupMember.findFirst({
        where: { conversationId: conv.id, userId: { not: id } },
        orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
      });

      if (!heir) {
        // 没有其他成员了：解散群，连同群内消息一并清理
        await tx.message.deleteMany({ where: { conversationId: conv.id } });
        await tx.privateMessage.deleteMany({ where: { conversationId: conv.id } });
        await tx.groupInvite.deleteMany({ where: { conversationId: conv.id } });
        await tx.groupMember.deleteMany({ where: { conversationId: conv.id } });
        await tx.conversation.delete({ where: { id: conv.id } });
        continue;
      }

      await tx.groupMember.update({ where: { id: heir.id }, data: { role: 'owner' } });
      await tx.conversation.update({
        where: { id: conv.id },
        data: { ownerId: heir.userId },
      });
    }

    // 2. 只移除群成员关系；私聊成员关系保留，对方仍能查看聊天记录
    await tx.groupMember.deleteMany({
      where: { userId: id, conversation: { type: 'group' } },
    });
    await tx.groupInvite.deleteMany({
      where: { OR: [{ inviterId: id }, { joinerId: id }] },
    });
    await tx.feedback.deleteMany({ where: { userId: id } });

    // 3. 账号软删除：保留 User 行，历史消息的发送者仍能正常显示
    await tx.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        name: '已注销用户',
        avatar: null,
        realName: null,
        email: null,
        phone: null,
        guestToken: null,
        passwordHash: null,
        isGuest: true,
        isSuperAdmin: false,
        banned: false,
        bannedUntil: null,
      },
    });
  });

  // 通知在线用户刷新会话列表（群主变更 / 群解散）
  publish({ type: 'conversation' });
  return NextResponse.json({ ok: true });
}
