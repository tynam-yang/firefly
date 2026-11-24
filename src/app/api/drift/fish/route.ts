import { NextResponse } from 'next/server';
import { trackEvent } from '@/lib/analytics';
import { DRIFT, countTodayFishes, driftUser, fishDriftBottle, driftRejected } from '@/lib/drift';

// 捞一个：原子占用，捞到的同时就离开池子
export async function POST() {
  const guard = await driftUser();
  if (driftRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const user = guard.user;

  if ((await countTodayFishes(user.id)) >= DRIFT.dailyFishes) {
    return NextResponse.json(
      { error: `一天最多捞 ${DRIFT.dailyFishes} 个，明天再来吧` },
      { status: 429 },
    );
  }

  const bottle = await fishDriftBottle(user.id);
  if (!bottle) {
    // 不透露池子里还有多少、也不暗示是不是空的：只说这次没捞到
    return NextResponse.json(
      { error: '这次没捞到，过一会儿再来碰碰运气' },
      { status: 404 },
    );
  }

  void trackEvent({ name: 'bottle_fish', userId: user.id, guest: false });

  // 只返回内容本身，不带作者任何信息
  return NextResponse.json({
    bottle: {
      id: bottle.id,
      content: bottle.content,
      fishedAt: bottle.fishedAt,
    },
  });
}
