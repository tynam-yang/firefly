import { NextRequest, NextResponse } from 'next/server';
import { wallWishes, wishRejected, wishUser } from '@/lib/wish';

// 愿望墙大厅翻页：游标续页，只返回这一页的愿望。
// 首屏由 /api/wish 一并给出（省一次往返），这里只负责「再看一些」。
export async function GET(req: NextRequest) {
  const guard = await wishUser();
  if (wishRejected(guard)) {
    return NextResponse.json({ error: guard.error, reason: guard.reason }, { status: guard.status });
  }

  const params = new URL(req.url).searchParams;
  const cursor = params.get('cursor');
  const limit = Number(params.get('limit') ?? '') || undefined;

  const page = await wallWishes(guard.user.id, { cursor, limit });
  return NextResponse.json(page);
}
