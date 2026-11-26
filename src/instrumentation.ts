// Next.js 启动钩子：保证最高管理员存在且为 1 号用户
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { ensureSuperAdmin } = await import('./lib/super-admin');
  await ensureSuperAdmin();
  // 群聊陪聊机器人：挂一个 60 秒扫描（是否真的说话由后台配置决定）
  const { ensureAmbientScheduler } = await import('./lib/ambient-bot');
  ensureAmbientScheduler();
}
