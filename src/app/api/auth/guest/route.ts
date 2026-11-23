import { prisma } from '@/lib/prisma';
import { generateGuestIdentity } from '@/lib/guest';
import { pickUniqueGuestName } from '@/lib/guest-name';
import { createSession } from '@/lib/auth';
import { recordLogin } from '@/lib/login-log';
import { trackEvent } from '@/lib/analytics';
import { blockIfIpBanned } from '@/lib/ip-ban';
import { NextRequest, NextResponse } from 'next/server';

// 换一个游客身份（保留游客，重新随机）
export async function POST(req: NextRequest) {
  // 关联被封禁用户的 IP 在封禁期内不允许换游客身份
  const ipBlocked = await blockIfIpBanned(req.headers);
  if (ipBlocked) return ipBlocked;

  const identity = generateGuestIdentity(await pickUniqueGuestName());

  const user = await prisma.user.create({
    data: {
      name: identity.name,
      role: identity.role,
      avatar: identity.color,
      isGuest: true,
    },
  });

  await createSession(user.id, false);

  // 游客注册即视为一次登录，记录登录日志供管理后台查看
  await recordLogin({
    userId: user.id,
    method: 'guest',
    headers: req.headers,
  });
  // 运营埋点：主动「换个身份」也算新增游客
  await trackEvent({
    name: 'guest_enter',
    userId: user.id,
    guest: true,
    source: 'switch',
  });

  return NextResponse.json({
    id: user.id,
    name: user.name,
    isGuest: true,
    avatar: user.avatar,
  });
}
