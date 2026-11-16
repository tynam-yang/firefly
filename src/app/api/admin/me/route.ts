import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';

// 当前管理员登录状态
export async function GET() {
  return NextResponse.json({ admin: await isAdmin() });
}
