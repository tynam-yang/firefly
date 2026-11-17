import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isAdmin } from '@/lib/admin';
import { banIpsOfUser, liftIpsOfUser, IP_BAN_DAYS } from '@/lib/ip-ban';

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

  return NextResponse.json({ total, page, users });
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

// 删除用户（先清理所有关联数据）
export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: '缺少用户 ID' }, { status: 400 });
  }

  await prisma.$transaction(async (tx) => {
    // 先解除其他用户对被删用户消息的引用，避免外键约束阻止删除
    await tx.message.updateMany({
      where: { replyTo: { senderId: id } },
      data: { replyToId: null },
    });
    await tx.privateMessage.updateMany({
      where: { replyTo: { senderId: id } },
      data: { replyToId: null },
    });

    // 用户直接关联的数据
    await tx.privateMessage.deleteMany({
      where: { OR: [{ senderId: id }, { receiverId: id }] },
    });
    await tx.message.deleteMany({ where: { senderId: id } });
    await tx.groupInvite.deleteMany({
      where: { OR: [{ inviterId: id }, { joinerId: id }] },
    });
    await tx.groupMember.deleteMany({ where: { userId: id } });
    // 反馈记录没有级联删除，需要先清理，否则外键会阻止删除用户
    await tx.feedback.deleteMany({ where: { userId: id } });

    // 该用户作为群主的群，连同群内所有数据一起删除
    const ownedConversations = await tx.conversation.findMany({
      where: { ownerId: id },
      select: { id: true },
    });
    for (const conv of ownedConversations) {
      await tx.message.deleteMany({ where: { conversationId: conv.id } });
      await tx.privateMessage.deleteMany({ where: { conversationId: conv.id } });
      await tx.groupInvite.deleteMany({ where: { conversationId: conv.id } });
      await tx.groupMember.deleteMany({ where: { conversationId: conv.id } });
      await tx.conversation.delete({ where: { id: conv.id } });
    }

    await tx.user.delete({ where: { id } });
  });

  return NextResponse.json({ ok: true });
}
