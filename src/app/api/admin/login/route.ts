import { NextRequest, NextResponse } from 'next/server';
import {
  createAdminSession,
  clearAdminSession,
  verifyAdminPassword,
} from '@/lib/admin';

// 管理员登录
export async function POST(req: NextRequest) {
  const { password } = await req.json().catch(() => ({ password: '' }));

  if (typeof password !== 'string' || !verifyAdminPassword(password)) {
    return NextResponse.json({ error: '密码错误' }, { status: 401 });
  }

  await createAdminSession();
  return NextResponse.json({ ok: true });
}

// 管理员登出
export async function DELETE() {
  await clearAdminSession();
  return NextResponse.json({ ok: true });
}
