import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// 后台页面统一在入口校验管理员身份，未登录直接跳转登录页
export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
    const token = req.cookies.get('firefly-admin')?.value;
    const secretValue = process.env.AUTH_SECRET;
    let ok = false;

    if (token && secretValue) {
      try {
        const { payload } = await jwtVerify(
          token,
          new TextEncoder().encode(secretValue),
        );
        ok = payload.admin === true;
      } catch {
        ok = false;
      }
    }

    if (!ok) {
      const url = req.nextUrl.clone();
      url.pathname = '/admin/login';
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
