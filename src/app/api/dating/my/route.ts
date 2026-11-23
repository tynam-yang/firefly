import { NextResponse } from 'next/server';
import {
  datingRejected,
  datingUser,
  myDatingProfiles,
  myDatingRequests,
  pendingRequestCount,
} from '@/lib/dating';

// 我的资料 + 收到的申请（查看联系方式 / 在线聊天）+ 待处理数（入口红点）
export async function GET() {
  const guard = await datingUser();
  if (datingRejected(guard)) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const [profiles, requests, pendingCount] = await Promise.all([
    myDatingProfiles(guard.user.id),
    myDatingRequests(guard.user.id),
    pendingRequestCount(guard.user.id),
  ]);
  return NextResponse.json({ profiles, requests, pendingCount });
}
