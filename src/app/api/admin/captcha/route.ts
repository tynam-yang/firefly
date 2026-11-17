import { NextResponse } from 'next/server';
import { createCaptcha } from '@/lib/captcha';

// 获取管理员登录图形验证码（公开接口，登录前使用）
export async function GET() {
  const captcha = await createCaptcha();
  return NextResponse.json(captcha, {
    headers: {
      // 验证码一次性使用，禁止任何缓存
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
