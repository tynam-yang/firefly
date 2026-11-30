// 默契测验的准入判定：注册用户 + 未被封禁。
// 和漂流瓶不同，这里不限上班时间：链接可能在任何时候被对方点开，
// 卡时间会让「发出去的链接打不开」，体验反而更差。

import { getCurrentUser, type AuthUser } from './auth';

export type TacitGuard =
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; status: number; reason: 'banned' | 'guest' };

/** 项目未开启 strictNullChecks，联合类型靠 ok 收窄不生效，这里用显式守卫 */
export function tacitRejected(
  guard: TacitGuard,
): guard is { ok: false; error: string; status: number; reason: 'banned' | 'guest' } {
  return !guard.ok;
}

export async function tacitUser(): Promise<TacitGuard> {
  const user = await getCurrentUser();
  if (user.banned) {
    return { ok: false, error: '账号已被封禁', status: 403, reason: 'banned' };
  }
  if (user.isGuest) {
    return {
      ok: false,
      error: '默契测验仅对注册用户开放，注册后即可创建和参加',
      status: 403,
      reason: 'guest',
    };
  }
  return { ok: true, user };
}

// 受邀作答放宽到游客：出卷要留记录，所以创建必须登录；
// 但链接可能发给还没注册的人，让他们先答完、看到结果，才有动力留下。
export type TacitViewer = { ok: true; user: AuthUser } | { ok: false; error: string; status: number };

export async function tacitViewer(): Promise<TacitViewer> {
  const user = await getCurrentUser();
  if (user.banned) {
    return { ok: false, error: '账号已被封禁', status: 403 };
  }
  return { ok: true, user };
}

export function tacitViewerRejected(
  viewer: TacitViewer,
): viewer is { ok: false; error: string; status: number } {
  return !viewer.ok;
}
