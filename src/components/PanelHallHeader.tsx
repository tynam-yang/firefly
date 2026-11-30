'use client';

// 三个大厅共用的顶栏：左边功能图标 + 标题，右边一排图标入口。
// 其它页面都收进弹窗，所以这里只留图标；图标说明统一走 data-tip 系统提示。

import { ChevronLeft, type LucideIcon } from 'lucide-react';
import ThemeToggle from './ThemeToggle';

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
  // 色相只取本项目调色板里的：水青 / 萤火暖黄 / 相亲玫瑰 / 默契紫
  sky: 'from-teal-500 to-emerald-600',
  amber: 'from-amber-400 to-orange-500',
  rose: 'from-rose-400 to-pink-500',
  violet: 'from-violet-500 to-purple-600',
};

export default function PanelHallHeader({
  icon: Icon,
  tone,
  title,
  subtitle,
  actions = [],
  showTheme = false,
  onBack,
}: {
  icon: LucideIcon;
  tone: 'sky' | 'amber' | 'rose' | 'violet';
  title: string;
  subtitle?: string;
  actions?: HallAction[];
  // 最右侧的明暗主题切换，与功能图标之间留出间隔
  showTheme?: boolean;
  // 窄屏下侧栏收起来了，只能靠这里的返回键回到会话；宽屏侧栏常驻，不显示
  onBack?: () => void;
}) {
  return (
    <div className="flex h-14 flex-shrink-0 items-center border-b border-gray-100 bg-white px-3 md:h-16 md:px-6">
      {/* 与聊天头部保持同一套内边距与头像尺寸，标题左边缘和群名对齐 */}
      <div className="flex w-full items-center gap-2 md:gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="返回会话"
            data-tip="返回会话"
            className="-ml-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 active:scale-95 md:hidden"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        <div
          className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${TONE[tone]} text-white`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-gray-900">{title}</h2>
          {/* 窄屏放不下一整句说明，与其截成半句加省略号，不如只留标题 */}
          {subtitle && <p className="hidden truncate text-[11px] text-gray-400 sm:block">{subtitle}</p>}
        </div>
        {actions.length > 0 && (
          <div
            className={`flex flex-shrink-0 items-center gap-0.5 ${showTheme ? '' : '-mr-1'}`}
          >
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
        {showTheme && (
          <div className="ml-2 flex flex-shrink-0 items-center border-l border-gray-100 pl-2.5">
            <ThemeToggle />
          </div>
        )}
      </div>
    </div>
  );
}
