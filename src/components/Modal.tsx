'use client';

// 通用弹窗外壳：聊天页与漂流瓶面板共用，保证遮罩、标题栏、底部操作条一致。

import { useRef } from 'react';
import { Sparkles, X } from 'lucide-react';

export default function Modal({
  title,
  subtitle,
  icon,
  size = 'md',
  footer,
  children,
  onClose,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'auto';
  // 底部操作条：固定在弹窗底部、不随内容滚动；不传则不渲染
  footer?: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
}) {
  // 记录按下时是否落在遮罩上：移动端键盘收起会引起布局位移，
  // 避免点弹窗内部（如“我的记录”）时 click 落到遮罩上误关弹窗
  const backdropDown = useRef(false);

  return (
    <div
      className="ff-backdrop modal-backdrop-in"
      onMouseDown={(e) => {
        backdropDown.current = e.target === e.currentTarget;
      }}
      onTouchStart={(e) => {
        backdropDown.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDown.current && e.target === e.currentTarget) onClose();
        backdropDown.current = false;
      }}
    >
      <div
        className="ff-dialog modal-card-in"
        data-size={size}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ff-dialog__head">
          <span className="ff-dialog__mark">
            {icon ?? <Sparkles className="w-[18px] h-[18px]" strokeWidth={1.7} />}
          </span>
          <div className="ff-dialog__titles">
            <h3 className="ff-dialog__title">{title}</h3>
            {subtitle && <p className="ff-dialog__sub">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="ff-dialog__close"
          >
            <X className="w-[17px] h-[17px]" strokeWidth={1.8} />
          </button>
        </div>
        <div className="ff-dialog__body">{children}</div>
        {footer && <div className="ff-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
