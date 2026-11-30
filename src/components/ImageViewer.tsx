'use client';

// 图片预览：聊天里点图片就地放大，不再新开标签页。
// 支持滚轮 / 双指 / 按钮缩放，放大后可拖动，Esc 或点空白处关闭。
// 缩放围绕图片中心，逻辑简单但手感够用：一个 scale + 一个平移量。

import { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const STEP = 0.4;

export default function ImageViewer({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt?: string;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  // 双指：记下起始间距与起始缩放，移动时按比例放大
  const pinchRef = useRef<{ dist: number; scale: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const applyScale = useCallback((next: number) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(next.toFixed(3))));
    setScale(clamped);
    // 回到 1 倍就没有可拖的余地，顺手把位置归零，免得图片停在偏心的位置
    if (clamped <= 1.0001) setOffset({ x: 0, y: 0 });
  }, []);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  // 打开时锁住页面滚动，关闭再还原
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => {
          const next = Math.min(MAX_SCALE, s + STEP);
          return Number(next.toFixed(3));
        });
      } else if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(MIN_SCALE, s - STEP);
          if (next <= 1.0001) setOffset({ x: 0, y: 0 });
          return Number(next.toFixed(3));
        });
      } else if (e.key === '0') {
        reset();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, reset]);

  // 滚轮缩放：React 的 onWheel 在部分浏览器是 passive，拦不住页面滚动，这里手动挂
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyScale(scale + (e.deltaY > 0 ? -STEP / 2 : STEP / 2));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyScale, scale]);

  function onPointerDown(e: React.PointerEvent) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale };
      dragRef.current = null;
      setDragging(false);
      return;
    }
    if (scale <= 1) return;
    dragRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pinch = pinchRef.current;
    if (pinch && pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.dist > 0) applyScale((pinch.scale * dist) / pinch.dist);
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    setOffset({
      x: drag.ox + (e.clientX - drag.x),
      y: drag.oy + (e.clientY - drag.y),
    });
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    dragRef.current = null;
    setDragging(false);
  }

  return (
    <div
      className="ff-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onClick={onClose}
    >
      <div className="ff-viewer__bar" onClick={(e) => e.stopPropagation()}>
        <span className="ff-viewer__zoom">{Math.round(scale * 100)}%</span>
        <button
          type="button"
          aria-label="缩小"
          onClick={() => applyScale(scale - STEP)}
          disabled={scale <= MIN_SCALE}
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="放大"
          onClick={() => applyScale(scale + STEP)}
          disabled={scale >= MAX_SCALE}
        >
          <Plus className="h-4 w-4" />
        </button>
        <button type="button" aria-label="还原" onClick={reset} disabled={scale === 1 && !offset.x}>
          <RotateCcw className="h-4 w-4" />
        </button>
        <span className="ff-viewer__gap" />
        <button type="button" aria-label="关闭" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={stageRef}
        className={`ff-viewer__stage ${dragging ? 'is-dragging' : ''}`}
        data-zoomed={scale > 1 ? 'true' : undefined}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => (scale > 1 ? reset() : applyScale(2))}
      >
        {failed ? (
          <p className="ff-viewer__error">图片加载失败，可能已被清理</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt ?? '图片'}
            draggable={false}
            onError={() => setFailed(true)}
            className="ff-viewer__img"
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: dragging ? 'none' : 'transform 140ms var(--ff-ease-out)',
            }}
          />
        )}
      </div>

      <p className="ff-viewer__hint">滚轮或双指缩放，双击放大，Esc 关闭</p>
    </div>
  );
}
