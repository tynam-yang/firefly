// 公开互动内容（漂流瓶、许愿墙）的违规处置，两条路径共用一套判定。
//
// 处置与聊天保持一致：
//   - 色情 / 引流网站：永久封禁账号与 IP
//   - 涉政言论：当天累计 3 次，封禁账号与 IP 3 天
//   - 其它（脏话、留联系方式）：只拒绝本次写入，不动账号
// 每次命中都会在 ModerationAlert 留一条记录，后台能看到完整证据。
// channel.id 会写进 ModerationAlert.conversationId，后台据此区分功能。

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from './prisma';
import { banIp, banIpsOfUser, getClientIp } from './ip-ban';
import type { AuthUser } from './auth';

const POLITICAL_STRIKE_LIMIT = 3;
const POLITICAL_STRIKE_BAN_DAYS = 3;

/** 各功能写进 ModerationAlert 的归档标识 */
export type PublicChannel = { id: 'drift-bottle' | 'wishing-wall' | 'dating'; name: string };

export type PublicTextRejection = { ok: false; error: string; strike?: 'link' | 'political' };

/** 记录一次违规告警（公开功能没有会话，用固定会话 ID 归档，便于后台筛选） */
async function recordAlert(
  user: AuthUser,
  raw: string,
  severity: 'extreme' | 'political',
  channel: PublicChannel,
  scene: string,
) {
  await prisma.moderationAlert
    .create({
      data: {
        conversationId: channel.id,
        conversationName: `${channel.name} · ${scene}`,
        senderId: user.id,
        senderName: user.name,
        content: raw.slice(0, 500),
        severity,
      },
    })
    .catch(() => {});
}

/**
 * 内容被拒时生成响应；命中封禁规则时顺带执行封禁。
 * 调用方只在 `inspected.ok === false` 时调用。
 */
export async function rejectPublicContent(
  req: NextRequest,
  user: AuthUser,
  raw: string,
  inspected: PublicTextRejection,
  channel: PublicChannel,
  scene: string,
): Promise<NextResponse> {
  if (inspected.strike === 'link') {
    await recordAlert(user, raw, 'extreme', channel, scene);
    await prisma.user
      .update({ where: { id: user.id }, data: { banned: true, bannedUntil: null } })
      .catch(() => {});
    await banIpsOfUser(user.id).catch(() => {});
    const ip = getClientIp(req.headers);
    if (ip) await banIp(ip, user.id, `${channel.name}${scene}色情/敏感网站`).catch(() => {});
    return NextResponse.json(
      { error: '发布色情或敏感网站内容，账号已被永久封禁' },
      { status: 403 },
    );
  }

  if (inspected.strike === 'political') {
    await recordAlert(user, raw, 'political', channel, scene);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayCount = await prisma.moderationAlert.count({
      where: { senderId: user.id, severity: 'political', createdAt: { gte: today } },
    });

    if (todayCount >= POLITICAL_STRIKE_LIMIT) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          banned: true,
          bannedUntil: new Date(Date.now() + POLITICAL_STRIKE_BAN_DAYS * 24 * 3600_000),
        },
      });
      await banIpsOfUser(user.id);
      const ip = getClientIp(req.headers);
      if (ip) await banIp(ip, user.id, `${channel.name}${scene}涉政敏感内容`);

      return NextResponse.json(
        {
          error: `今日多次发布涉政敏感内容，账号与当前 IP 已被封禁 ${POLITICAL_STRIKE_BAN_DAYS} 天`,
        },
        { status: 403 },
      );
    }

    return NextResponse.json(
      {
        error: `该内容涉及敏感话题，已被拦截（今日第 ${todayCount} 次，累计 ${POLITICAL_STRIKE_LIMIT} 次将封禁账号）`,
      },
      { status: 403 },
    );
  }

  return NextResponse.json({ error: inspected.error }, { status: 400 });
}
