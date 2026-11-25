'use client';

// 通用弹窗外壳：聊天页与漂流瓶面板共用，保证遮罩、标题栏、底部操作条一致。

import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

export default function Modal({
  title,
  subtitle,
  icon,
  size = 'md',
  bare = false,
  footer,
  children,
  onClose,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'auto';
  // 沉浸式内容弹窗：不要标准标题栏，内容自己铺满整块（标题只留给读屏）
  bare?: boolean;
  // 底部操作条：固定在弹窗底部、不随内容滚动；不传则不渲染
  footer?: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
}) {
  // 记录按下时是否落在遮罩上：移动端键盘收起会引起布局位移，
  // 避免点弹窗内部（如“我的记录”）时 click 落到遮罩上误关弹窗
  const backdropDown = useRef(false);

  // 滚动条只在真正滚动时露头：打开瞬间鼠标本来就在弹窗里，
  // 用 :hover 判断会让滚动条一开就挂着，所以改成滚动事件驱动。
  const [scrolling, setScrolling] = useState(false);
  const scrollActive = useRef(false);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
    },
    [],
  );

  function handleBodyScroll() {
    if (!scrollActive.current) {
      scrollActive.current = true;
      setScrolling(true);
    }
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
    // 停手 700ms 后收起，读长文时不会一直挂着一条灰杠
    scrollTimer.current = setTimeout(() => {
      scrollActive.current = false;
      setScrolling(false);
    }, 700);
  }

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
        data-bare={bare ? 'true' : undefined}
        {...(bare ? { role: 'dialog', 'aria-label': title } : {})}
        onClick={(e) => e.stopPropagation()}
      >
        {!bare && (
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
        )}
        <div
          className={`ff-dialog__body${scrolling ? ' is-scrolling' : ''}`}
          onScroll={handleBodyScroll}
        >
          {/* 通栏弹窗没有标题栏，关闭按钮浮在内容右上角；放在滚动区里，
              跟着封面一起滚走，不会在往下读的时候压在正文上 */}
          {bare && (
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="ff-dialog__float-close"
            >
              <X className="w-[17px] h-[17px]" strokeWidth={1.8} />
            </button>
          )}
          {children}
        </div>
        {footer && <div className="ff-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
