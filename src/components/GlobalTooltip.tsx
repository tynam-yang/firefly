'use client';

import { useEffect, useRef, useState } from 'react';

type Pos = 'top' | 'bottom' | 'left' | 'right';

type TipState = {
  text: string;
  x: number;
  y: number;
  show: boolean;
};

const GAP = 8; // 提示与元素之间的间距
const EDGE = 8; // 距离视口边缘的最小留白

/**
 * 全局即时提示。用 position:fixed 的单例节点渲染，脱离一切 overflow 容器，
 * 彻底避免被滚动列表/消息区裁剪或被上层元素遮挡。
 * 监听 document 上的 pointerover/out（事件委托），自动识别 [data-tip]。
 */
export default function GlobalTooltip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const currentEl = useRef<HTMLElement | null>(null);
  const showTimer = useRef<number | null>(null);

  useEffect(() => {
    function place(target: HTMLElement, text: string) {
      const node = nodeRef.current;
      if (!node) return;
      // 先让节点可见以拿到真实尺寸
      node.textContent = text;
      const rect = target.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const prefer = (target.dataset.tipPos as Pos | undefined) ?? 'top';

      // 计算各方向是否放得下，按偏好顺序挑选
      const fits = {
        top: rect.top - box.height - GAP >= EDGE,
        bottom: rect.bottom + box.height + GAP <= vh - EDGE,
        left: rect.left - box.width - GAP >= EDGE,
        right: rect.right + box.width + GAP <= vw - EDGE,
      };
      const order: Pos[] =
        prefer === 'top'
          ? ['top', 'bottom', 'right', 'left']
          : prefer === 'bottom'
            ? ['bottom', 'top', 'right', 'left']
            : prefer === 'left'
              ? ['left', 'right', 'top', 'bottom']
              : ['right', 'left', 'top', 'bottom'];
      const dir = order.find((d) => fits[d]) ?? prefer;

      let x = 0;
      let y = 0;
      if (dir === 'top' || dir === 'bottom') {
        x = rect.left + rect.width / 2 - box.width / 2;
        x = Math.max(EDGE, Math.min(x, vw - box.width - EDGE));
        y = dir === 'top' ? rect.top - box.height - GAP : rect.bottom + GAP;
      } else {
        y = rect.top + rect.height / 2 - box.height / 2;
        y = Math.max(EDGE, Math.min(y, vh - box.height - EDGE));
        x = dir === 'left' ? rect.left - box.width - GAP : rect.right + GAP;
      }
      setTip({ text, x, y, show: true });
    }

    function clearShowTimer() {
      if (showTimer.current !== null) {
        window.clearTimeout(showTimer.current);
        showTimer.current = null;
      }
    }

    function hide() {
      currentEl.current = null;
      clearShowTimer();
      setTip(null);
    }

    function handleOver(e: PointerEvent) {
      const target = (e.target as Element | null)?.closest?.(
        '[data-tip]',
      ) as HTMLElement | null;
      // 移到没有任何提示的区域：隐藏并清除当前目标
      if (!target) {
        if (currentEl.current) hide();
        return;
      }
      if (target === currentEl.current) return;
      currentEl.current = target;
      const text = target.dataset.tip;
      if (!text) {
        setTip(null);
        return;
      }
      clearShowTimer();
      // 立即定位：先渲染再由 place 读取尺寸
      setTip({ text, x: -9999, y: -9999, show: false });
      // 用 rAF 等节点文本写入后再测量定位，同帧显示，肉眼无延迟
      requestAnimationFrame(() => {
        if (currentEl.current === target) place(target, text);
      });
    }

    function handleOut(e: PointerEvent) {
      const target = (e.target as Element | null)?.closest?.(
        '[data-tip]',
      ) as HTMLElement | null;
      const related = (e.relatedTarget as Element | null)?.closest?.(
        '[data-tip]',
      ) as HTMLElement | null;
      if (target && target === currentEl.current && related !== target) {
        hide();
      }
    }

    function handleScroll() {
      // 滚动时目标位置变化，直接隐藏，避免提示飘在错误位置
      if (currentEl.current) hide();
    }

    // 鼠标点下即触发交互（如打开弹窗）。此时指针仍停在原按钮上，
    // 浏览器不会派发 pointerout，需主动隐藏，否则提示会残留在新弹层上。
    function handleDown(e: PointerEvent) {
      if (e.pointerType === 'mouse' && currentEl.current) hide();
    }

    document.addEventListener('pointerover', handleOver);
    document.addEventListener('pointerout', handleOut);
    document.addEventListener('pointerdown', handleDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('pointerover', handleOver);
      document.removeEventListener('pointerout', handleOut);
      document.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
      clearShowTimer();
    };
  }, []);

  return (
    <div
      ref={nodeRef}
      className="ff-tooltip"
      data-show={tip?.show ? 'true' : 'false'}
      style={
        tip
          ? { left: tip.x, top: tip.y, visibility: tip.show ? 'visible' : 'hidden' }
          : { visibility: 'hidden', left: -9999, top: -9999 }
      }
    >
      {tip?.text}
    </div>
  );
}
