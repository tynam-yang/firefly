'use client';

import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastKind = 'success' | 'error' | 'info';
export type ToastItem = { id: number; kind: ToastKind; text: string };

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

// 单条提示：自己管自己的倒计时，组件卸载或手动关闭就停，不会互相顶掉
// onDismiss 由父组件用 useCallback 固定住，否则每次重渲染都会重开倒计时
function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(item.id), 3600);
    return () => window.clearTimeout(timer);
  }, [item.id, onDismiss]);

  const Icon = ICONS[item.kind] ?? Info;

  return (
    <div className="ff-toast" data-kind={item.kind}>
      <span className="ff-toast__icon" aria-hidden="true">
        <Icon className="h-[15px] w-[15px]" strokeWidth={2} />
      </span>
      <p className="ff-toast__text">{item.text}</p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        className="ff-toast__close"
        aria-label="关闭提示"
      >
        <X className="h-3 w-3" strokeWidth={2.2} />
      </button>
    </div>
  );
}

// 轻提示栈：右下角浮层，最多四层，旧的先走
export default function SystemToast({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="ff-toasts" role="status" aria-live="polite">
      {items.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
