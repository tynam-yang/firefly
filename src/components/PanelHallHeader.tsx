'use client';

// 三个大厅共用的顶栏：左边功能图标 + 标题，右边一排图标入口。
// 其它页面都收进弹窗，所以这里只留图标；图标说明统一走 data-tip 系统提示。

import type { LucideIcon } from 'lucide-react';

export type HallAction = {
  key: string;
  icon: LucideIcon;
  /** 悬停提示，同时作为无障碍标签 */
  tip: string;
  onClick: () => void;
  badge?: number;
  disabled?: boolean;
  /** 主操作：给一点底色，不至于三个图标长得一模一样 */
  accent?: boolean;
};

const TONE: Record<string, string> = {
  // 色相只取本项目调色板里的：水青 / 萤火暖黄 / 相亲玫瑰
  sky: 'from-teal-500 to-emerald-600',
  amber: 'from-amber-400 to-orange-500',
  rose: 'from-rose-400 to-pink-500',
};

export default function PanelHallHeader({
  icon: Icon,
  tone,
  title,
  subtitle,
  actions = [],
}: {
  icon: LucideIcon;
  tone: 'sky' | 'amber' | 'rose';
  title: string;
  subtitle?: string;
  actions?: HallAction[];
}) {
  return (
    <div className="flex h-14 flex-shrink-0 items-center border-b border-gray-100 bg-white px-4">
      {/* 宽度必须跟大厅内容一致，否则标题和卡片会错位 */}
      <div className="mx-auto flex w-full max-w-[620px] items-center gap-3 lg:max-w-[1000px]">
        <div
          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${TONE[tone]} text-white`}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-gray-900">{title}</h2>
          {/* 窄屏放不下一整句说明，与其截成半句加省略号，不如只留标题 */}
          {subtitle && <p className="hidden truncate text-[11px] text-gray-400 sm:block">{subtitle}</p>}
        </div>
        {actions.length > 0 && (
          <div className="-mr-1 flex flex-shrink-0 items-center gap-0.5">
            {actions.map((a) => {
              const ActionIcon = a.icon;
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={a.onClick}
                  disabled={a.disabled}
                  data-tip={a.tip}
                  aria-label={a.tip}
                  data-accent={a.accent ? 'true' : undefined}
                  className="ff-hall-action"
                >
                  <ActionIcon className="h-[17px] w-[17px]" />
                  {!!a.badge && a.badge > 0 && (
                    <span className="ff-hall-action__badge">
                      {a.badge > 99 ? '99+' : a.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
