// 最高管理员种子：保证 1 号用户与固定 admin 账号始终存在
// admin 账号是系统兜底管理员，不能被封禁或删除
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

export const SUPER_ADMIN_PHONE = '8888';
export const SUPER_ADMIN_NAME = '管理员';
export const SUPER_ADMIN_REAL_NAME = '管理员';
export const SUPER_ADMIN_PASSWORD = 'firefly-admin';
// 默认头像使用站内萤火虫插画
export const SUPER_ADMIN_AVATAR = '/icon.svg';

let seeded = false;

// 受保护的默认管理员：封禁、删除都不生效
export function isProtectedAdmin(user: { id?: number; phone?: string | null }) {
  return user.id === 1 || user.phone === SUPER_ADMIN_PHONE;
}

// 内置管理员账号：昵称固定，且不允许修改个人信息
export function isBuiltInAdminAccount(user: { phone?: string | null }) {
  return user.phone === SUPER_ADMIN_PHONE;
}

async function promote(user: { id: number; isSuperAdmin: boolean; isGuest: boolean; banned: boolean }) {
  if (user.isSuperAdmin && !user.isGuest && !user.banned) return;
  await prisma.user.update({
    where: { id: user.id },
    data: { isSuperAdmin: true, isGuest: false, banned: false, bannedUntil: null },
  });
}

// 只在没有密码时写入默认密码，不覆盖用户自己改过的密码
async function ensurePassword(user: { id: number; passwordHash: string | null }) {
  if (user.passwordHash) return;
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(SUPER_ADMIN_PASSWORD, 10) },
  });
}

// 没有头像时补上萤火虫默认头像，不覆盖用户自定义头像
async function ensureAvatar(user: { id: number; avatar: string | null }) {
  if (user.avatar) return;
  await prisma.user.update({
    where: { id: user.id },
    data: { avatar: SUPER_ADMIN_AVATAR },
  });
}

// 内置管理员昵称固定为「管理员」，每次启动都纠正
async function ensureName(user: { id: number; name: string; realName: string | null }) {
  if (user.name === SUPER_ADMIN_NAME && user.realName === SUPER_ADMIN_REAL_NAME) return;
  await prisma.user.update({
    where: { id: user.id },
    data: { name: SUPER_ADMIN_NAME, realName: SUPER_ADMIN_REAL_NAME },
  });
}

async function createAdmin(extra: { id?: number } = {}) {
  return prisma.user.create({
    data: {
      ...extra,
      name: SUPER_ADMIN_NAME,
      realName: SUPER_ADMIN_REAL_NAME,
      phone: SUPER_ADMIN_PHONE,
      avatar: SUPER_ADMIN_AVATAR,
      role: 'employee',
      isGuest: false,
      isSuperAdmin: true,
      passwordHash: await bcrypt.hash(SUPER_ADMIN_PASSWORD, 10),
    },
  });
}

export async function ensureSuperAdmin() {
  if (seeded) return;
  seeded = true;

  try {
    // 1 号用户必须始终是最高管理员
    const first = await prisma.user.findUnique({ where: { id: 1 } });
    if (first) {
      await promote(first);
      await ensurePassword(first);
      await ensureAvatar(first);
      if (isBuiltInAdminAccount(first)) await ensureName(first);
    } else {
      // 空库（或历史数据缺 1 号）：固定创建 1 号管理员
      await createAdmin({ id: 1 });
    }

    // 固定手机号的 admin 账号：1 号被其他账号占用时另外补一个
    const admin = await prisma.user.findUnique({ where: { phone: SUPER_ADMIN_PHONE } });
    if (admin) {
      await promote(admin);
      await ensurePassword(admin);
      await ensureAvatar(admin);
      await ensureName(admin);
    } else {
      await createAdmin();
    }
  } catch (err) {
    // 启动阶段数据库未就绪时不要阻塞服务
    seeded = false;
    console.error('[super-admin] 初始化失败', err);
  }
}
