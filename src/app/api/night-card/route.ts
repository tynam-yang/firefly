import { prisma } from '@/lib/prisma';
import { getDailyLine, getNightDateLabel } from '@/lib/night-card';
import { connection, NextResponse } from 'next/server';

// 归林卡片数据：今日来过人数 / 消息数 / 当日一句
// 只返回聚合数字，不暴露任何用户信息
export async function GET() {
  // 人数与文案都按当天实时计算：显式声明为动态请求，避免构建期预渲染
  await connection();

  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const [logs, groupSenders, privateSenders, groupMessages, privateMessages] = await Promise.all([
    prisma.loginLog.findMany({
      where: { createdAt: { gte: start }, success: true },
      select: { userId: true, user: { select: { isBot: true, deletedAt: true } } },
    }),
    // 有人昨天登录后一直挂着、今天只发言没重新登录，也要算进「今日来过」
    prisma.message.findMany({
      where: { createdAt: { gte: start } },
      select: { senderId: true, sender: { select: { isBot: true, deletedAt: true } } },
    }),
    prisma.privateMessage.findMany({
      where: { createdAt: { gte: start } },
      select: { senderId: true, sender: { select: { isBot: true, deletedAt: true } } },
    }),
    prisma.message.count({
      where: { createdAt: { gte: start }, sender: { isBot: false } },
    }),
    prisma.privateMessage.count({
      where: { createdAt: { gte: start }, sender: { isBot: false } },
    }),
  ]);

  // 去重：同一个人当天多次登录 / 多次发言只算一次；机器人与已注销账号不计入
  const people = new Set<number>();
  const add = (
    id: number,
    user: { isBot: boolean; deletedAt: Date | null } | null | undefined,
  ) => {
    if (user && !user.isBot && !user.deletedAt) people.add(id);
  };
  for (const log of logs) add(log.userId, log.user);
  for (const msg of groupSenders) add(msg.senderId, msg.sender);
  for (const msg of privateSenders) add(msg.senderId, msg.sender);

  return NextResponse.json({
    people: people.size,
    messages: groupMessages + privateMessages,
    line: getDailyLine(),
    dateLabel: getNightDateLabel(),
  });
}
