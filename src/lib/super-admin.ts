// 最高管理员种子：无论哪个环境，首个用户固定为杨定佳（id = 1）
import { prisma } from './prisma';

export const SUPER_ADMIN_PHONE = '13669195445';
export const SUPER_ADMIN_NAME = '拾荒人';
export const SUPER_ADMIN_REAL_NAME = '杨定佳';

let seeded = false;

export async function ensureSuperAdmin() {
  if (seeded) return;
  seeded = true;

  try {
    // 1 号用户必须始终是最高管理员
    const first = await prisma.user.findUnique({ where: { id: 1 } });
    if (first) {
      if (!first.isSuperAdmin || first.isGuest) {
        await prisma.user.update({
          where: { id: 1 },
          data: { isSuperAdmin: true, isGuest: false },
        });
      }
      return;
    }

    // 数据库已有用户但 1 号空缺：说明历史数据被清过，不再擅自改号
    if ((await prisma.user.count()) > 0) return;

    // 空库：第一个创建的账号就是最高管理员，自增 ID 自然为 1
    await prisma.user.create({
      data: {
        name: SUPER_ADMIN_NAME,
        phone: SUPER_ADMIN_PHONE,
        realName: SUPER_ADMIN_REAL_NAME,
        role: 'employee',
        isGuest: false,
        isSuperAdmin: true,
      },
    });
  } catch (err) {
    // 启动阶段数据库未就绪时不要阻塞服务
    seeded = false;
    console.error('[super-admin] 初始化失败', err);
  }
}
