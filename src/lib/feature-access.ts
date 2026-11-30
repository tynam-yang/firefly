// 公开互动功能（漂流瓶、许愿墙、同频）的准入判定。
//
// 这些功能面向同一批场景：内容公开展示、无法撤回传播、一旦出问题很难追溯。
// 因此门槛完全一致：管理员没关掉该功能 + 注册用户 + 未被封禁 + 上班时间。
// 规则集中在这里，以后要加实名、等级或其它门槛，只改一处。

import { getCurrentUser, type AuthUser } from './auth';
import { getFeatureFlags, FEATURE_LABELS, type FeatureKey } from './features';
import { isWorkingHours } from './work-hours';

export type FeatureReason = 'disabled' | 'banned' | 'guest' | 'closed';

export type FeatureGuard =
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; status: number; reason: FeatureReason };

/** 项目未开启 strictNullChecks，联合类型靠 ok 收窄不生效，这里用显式守卫 */
export function featureRejected(
  guard: FeatureGuard,
): guard is { ok: false; error: string; status: number; reason: FeatureReason } {
  return !guard.ok;
}

export async function featureUser(feature?: FeatureKey): Promise<FeatureGuard> {
  // 总开关优先：功能都关了，再说「注册后才能用」会让人以为注册就能进
  if (feature) {
    const flags = await getFeatureFlags();
    if (!flags[feature]) {
      return {
        ok: false,
        error: `${FEATURE_LABELS[feature]}暂时关闭了，过阵子再来看看`,
        status: 403,
        reason: 'disabled',
      };
    }
  }
  const user = await getCurrentUser();
  if (user.banned) {
    return { ok: false, error: '账号已被封禁', status: 403, reason: 'banned' };
  }
  if (user.isGuest) {
    return {
      ok: false,
      error: '仅对注册用户开放，注册后即可参与',
      status: 403,
      reason: 'guest',
    };
  }
  if (!(await isWorkingHours())) {
    return { ok: false, error: '下班了，景天也打烊了 🌿', status: 403, reason: 'closed' };
  }
  return { ok: true, user };
}

/** 本地时区的今天零点：每日额度都按这个口径统计 */
export function todayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
