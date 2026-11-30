'use client';

// 公开功能（漂流瓶 / 许愿墙 / 相亲区）的统一「不能参与」提示。
//
// 三处原本各写一套：图标大小、间距、按钮位置都不一样，游客连点三个入口会看到三种版式。
// 这里收成一套：图标居中放大、说明一行、主按钮居中，面板只需给出图标与文案。

import type { LucideIcon } from 'lucide-react';

export default function GuestGate({
  icon: Icon,
  title,
  description,
  href,
  actionLabel = '登录',
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** 给了就渲染主按钮；封禁 / 下班这类不可注册的情况不传 */
  href?: string;
  actionLabel?: string;
}) {
  return (
    <div className="relative flex min-h-full flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      {/* 图标块按许愿墙那套走，只是从 48px 放大到 72px，圆角跟着变大 */}
      <div className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-amber-50 ring-1 ring-amber-100/80">
        <Icon className="h-8 w-8 text-amber-600" strokeWidth={1.6} />
      </div>
      <p className="mt-5 text-[15px] font-medium leading-relaxed text-mist">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-[320px] text-[12.5px] leading-relaxed text-ash">
          {description}
        </p>
      )}
      {href && (
        <a href={href} className="ff-btn ff-btn--primary ff-btn--cta mt-6">
          {actionLabel}
        </a>
      )}
    </div>
  );
}
