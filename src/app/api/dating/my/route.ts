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
    // 与大厅一致：游客 / 下班只回 guest 标记，避免前端把它当成一次失败弹提示
    return NextResponse.json({ guest: true, reason: guard.reason, error: guard.error });
  }
  const [profiles, requests, pendingCount] = await Promise.all([
    myDatingProfiles(guard.user.id),
    myDatingRequests(guard.user.id),
    pendingRequestCount(guard.user.id),
  ]);
  return NextResponse.json({ profiles, requests, pendingCount });
}
