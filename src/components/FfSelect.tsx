'use client';

// 自定义下拉：原生 select 的下拉列表样式改不了，这里自己画一个。
// 面板用 portal 挂到 body 上，position: fixed 定位，避免被弹窗的滚动容器裁剪。
// 面板从触发它的格子长出来（transform-origin 按上下翻转给），键盘也能走。

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  ariaLabel: string;
  // 省 / 市 / 区县联动：上一级没选时，下一级先占位、不让点
  disabled?: boolean;
  // 外层宽度等布局交给调用方（管理后台的筛选条、人设表格行都需要不同的宽）
  className?: string;
  // sm 用在表格行里：更矮更小的字号，和旁边的输入框齐平
  size?: 'default' | 'sm';
};

const GAP = 6;
// 学历 7 项 / 婚姻 3 项：给到能完整放下最长一组的高度，少一次滚动
const MAX_PANEL = 272;
const OPTION_ID = 'ff-select-option';

export default function FfSelect({
  value,
  onChange,
  options,
  placeholder = '请选择',
  ariaLabel,
  disabled = false,
  className = '',
  size = 'default',
}: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; above: boolean } | null>(
    null,
  );
  // 键盘光标位置（-1 表示还没走键盘）
  const [cursor, setCursor] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    setPos(null);
    setCursor(-1);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  // 打开时按触发按钮的位置算面板坐标：下面放不下就翻到上面
  const openPanel = useCallback(() => {
    if (disabled) return;
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const need = Math.min(MAX_PANEL, options.length * 36 + 10);
    const below = window.innerHeight - rect.bottom - GAP;
    const above = below < need;
    const top = above ? Math.max(8, rect.top - need - GAP) : rect.bottom + GAP;
    setPos({ left: rect.left, top, width: rect.width, above });
    setCursor(Math.max(0, options.indexOf(value)));
    setOpen(true);
  }, [options, value, disabled]);

  // 面板挂载后把焦点交给它，方向键才有地方落
  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      const panel = document.getElementById('ff-select-panel');
      if (panel?.contains(target)) return;
      close(false);
    }
    function onScroll(e: Event) {
      // 面板自己滚（省份 34 项、年份 63 项）不能算「页面滚了」，
      // 否则一滚列表就把自己关掉了
      const target = e.target as Node | null;
      if (target && panelRef.current?.contains(target)) return;
      const panel = document.getElementById('ff-select-panel');
      if (target && panel?.contains(target)) return;
      close(false);
    }
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, close]);

  const commit = useCallback(
    (index: number) => {
      const opt = options[index];
      if (opt !== undefined) onChange(opt);
      close();
    },
    [options, onChange, close],
  );

  function onPanelKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (cursor >= 0) commit(cursor);
      return;
    }
    const last = options.length - 1;
    let next = cursor;
    if (e.key === 'ArrowDown') next = cursor < 0 ? 0 : cursor >= last ? 0 : cursor + 1;
    else if (e.key === 'ArrowUp') next = cursor <= 0 ? last : cursor - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else return;
    e.preventDefault();
    setCursor(next);
    // 自己滚，不用 scrollIntoView —— 那会把背后的弹窗一起滚动
    const p = panelRef.current;
    const el = document.getElementById(`${OPTION_ID}-${next}`);
    if (p && el) {
      const top = el.offsetTop;
      const bottom = top + el.offsetHeight;
      if (top < p.scrollTop) p.scrollTop = top;
      else if (bottom > p.scrollTop + p.clientHeight) p.scrollTop = bottom - p.clientHeight;
    }
  }

  const panel =
    open && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            id="ff-select-panel"
            ref={panelRef}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            aria-activedescendant={cursor >= 0 ? `${OPTION_ID}-${cursor}` : undefined}
            onKeyDown={onPanelKey}
            className="ff-select__panel"
            style={
              {
                left: pos.left,
                top: pos.top,
                width: pos.width,
                '--ff-select-origin': pos.above ? '50% 100%' : '50% 0%',
              } as React.CSSProperties
            }
          >
            {options.map((opt, i) => (
              <button
                key={opt}
                id={`${OPTION_ID}-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={value === opt}
                data-active={value === opt}
                data-cursor={cursor === i}
                onMouseEnter={() => setCursor(i)}
                onClick={() => commit(i)}
                className="ff-select__option"
              >
                <span className="flex-1 truncate">{opt}</span>
                {value === opt && <Check className="h-3.5 w-3.5 flex-shrink-0" />}
              </button>
            ))}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={`ff-select ${className}`.trim()} data-open={open} data-disabled={disabled} data-size={size}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? close() : openPanel())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            openPanel();
          }
        }}
        className="ff-select__trigger"
      >
        <span className="ff-select__value" data-empty={!value}>
          {value || placeholder}
        </span>
        <ChevronDown className="ff-select__caret h-4 w-4" />
      </button>
      {panel}
    </div>
  );
}
