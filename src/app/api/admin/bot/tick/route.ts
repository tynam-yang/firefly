import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { runAmbientTick } from '@/lib/ambient-bot';

// 立即跑一轮陪聊扫描：管理员保存配置后不用等 60 秒定时器，也能手动验证效果
export async function POST() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: '未登录' }, { status: 401 });
  }
  const result = await runAmbientTick();
  const reasonText: Record<string, string> = {
    'bot-disabled': '机器人总开关已关闭',
    'ambient-disabled': '陪聊总开关已关闭',
    'count-zero': '启动数量为 0',
    'quiet-hours': '当前时段不发言（7:00-23:00）',
    'no-persona': '没有启用中的人设',
    'no-persona-user': '人设账号创建失败',
  };
  return NextResponse.json({
    ...result,
    message: result.sent
      ? `已在 ${result.sent} 个群开了话题${result.banter ? `，其中 ${result.banter} 个群会有其他人接着搭话` : ''}`
      : (result.reason ? reasonText[result.reason] : null) ?? '暂时没有需要接话的群',
  });
}
