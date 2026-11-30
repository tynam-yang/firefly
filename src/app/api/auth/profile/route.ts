import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBuiltInAdminAccount } from '@/lib/super-admin';
import { isWorkingHours } from '@/lib/work-hours';
import { isAvatarUrl } from '@/lib/upload-paths';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';

// 注册用户修改个人信息（昵称、真实姓名、手机号、密码）
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (user.isGuest) {
    return NextResponse.json({ error: '游客不支持修改资料，请先注册或登录' }, { status: 403 });
  }

  if (!(await isWorkingHours())) {
    return NextResponse.json({ error: '下班了，工具已禁用' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const realName = typeof body.realName === 'string' ? body.realName.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const currentPassword =
    typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  // 支持三种提交：资料修改（昵称/真实姓名/手机号/性别）、头像修改、仅修改密码
  const hasProfileFields =
    body.name !== undefined || body.realName !== undefined || body.phone !== undefined;
  const hasAvatarField = body.avatar !== undefined;
  const hasGenderField = body.gender !== undefined;

  // 内置管理员账号的资料由系统维护，只允许修改密码
  if (
    isBuiltInAdminAccount(user) &&
    (hasProfileFields || hasAvatarField || hasGenderField)
  ) {
    return NextResponse.json({ error: '管理员账号不允许修改个人信息' }, { status: 403 });
  }

  const data: {
    name?: string;
    realName?: string;
    gender?: string;
    phone?: string;
    avatar?: string | null;
    passwordHash?: string;
  } = {};

  if (hasGenderField) {
    const gender = typeof body.gender === 'string' ? body.gender : '';
    if (!['male', 'female', 'unknown'].includes(gender)) {
      return NextResponse.json({ error: '无效的性别' }, { status: 400 });
    }
    data.gender = gender;
  }

  if (hasAvatarField) {
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() : null;
    if (avatar !== null && !isAvatarUrl(avatar)) {
      return NextResponse.json({ error: '头像地址不合法' }, { status: 400 });
    }
    data.avatar = avatar;
  }

  if (hasProfileFields) {
    if (!name || !realName || !phone) {
      return NextResponse.json({ error: '昵称、真实姓名和手机号必填' }, { status: 400 });
    }
    if (name.length > 20) {
      return NextResponse.json({ error: '昵称不能超过 20 个字符' }, { status: 400 });
    }

    const exist = await prisma.user.findUnique({ where: { phone } });
    if (exist && exist.id !== user.id) {
      return NextResponse.json({ error: '该手机号已被其他账号使用' }, { status: 409 });
    }

    data.name = name;
    data.realName = realName;
    data.phone = phone;
  }

  if (newPassword) {
    if (newPassword.length < 6) {
      return NextResponse.json({ error: '新密码至少 6 位' }, { status: 400 });
    }
    const record = await prisma.user.findUnique({ where: { id: user.id } });
    const ok = record?.passwordHash
      ? await bcrypt.compare(currentPassword, record.passwordHash)
      : false;
    if (!ok) {
      return NextResponse.json({ error: '当前密码不正确' }, { status: 400 });
    }
    data.passwordHash = await bcrypt.hash(newPassword, 10);
  }

  if (!hasProfileFields && !hasAvatarField && !hasGenderField && !newPassword) {
    return NextResponse.json({ error: '没有需要更新的内容' }, { status: 400 });
  }

  const updated = await prisma.user.update({ where: { id: user.id }, data });
  return NextResponse.json({
    id: updated.id,
    name: updated.name,
    realName: updated.realName,
    gender: updated.gender,
    phone: updated.phone,
    role: updated.role,
    isGuest: updated.isGuest,
    avatar: updated.avatar ?? undefined,
  });
}
