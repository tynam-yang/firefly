'use client';

// 举报弹窗：三个功能（漂流瓶 / 许愿墙 / 相亲区）共用同一套交互。
//   1. 先选类型——单选，选中不会自动发送；
//   2. 再补一句说明——选填，不填也能提交；
//   3. 最后点「提交举报」，这一次点击才真正发请求。
// 类型不选时按钮是禁用的，避免空举报把后台刷满。

import { useEffect, useState } from 'react';
import { Flag, Loader2 } from 'lucide-react';
import Modal from './Modal';

export type ReportPayload = { type: string; detail: string };

/** 落库用的理由：有补充说明就拼在类型后面，后台一眼能看全 */
export function reportReasonText({ type, detail }: ReportPayload) {
  const note = detail.trim();
  return note ? `${type} · ${note}` : type;
}

export default function ReportDialog({
  title,
  subtitle,
  types,
  maxDetail = 60,
  placeholder = '写点具体情况，方便管理员判断',
  onSubmit,
  onClose,
}: {
  title: string;
  subtitle?: string;
  types: string[];
  maxDetail?: number;
  placeholder?: string;
  // 返回 null 表示成功（弹窗自动关闭）；返回字符串表示失败，直接显示在弹窗里
  onSubmit: (payload: ReportPayload) => Promise<string | null>;
  onClose: () => void;
}) {
  const [type, setType] = useState('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Esc 关闭：和弹窗右上角的叉保持同一套语义
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function submit() {
    if (!type || busy) return;
    setBusy(true);
    setError(null);
    try {
      const message = await onSubmit({ type, detail: detail.trim() });
      if (message) {
        setError(message);
        return;
      }
      onClose();
    } catch {
      setError('举报失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      size="auto"
      icon={<Flag className="h-[18px] w-[18px]" strokeWidth={1.8} />}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="ff-btn ff-btn--ghost ff-btn--sm"
          >
            取 消
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!type || busy}
            className="ff-btn ff-btn--danger ff-btn--sm"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Flag className="h-3.5 w-3.5" />
            )}
            提交举报
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <p className="mb-2 text-[12px] text-mist-2">选一个类型</p>
          <div className="flex flex-wrap gap-1.5">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                disabled={busy}
                onClick={() => {
                  setType(t);
                  setError(null);
                }}
                data-active={type === t}
                aria-pressed={type === t}
                className="ff-report-chip"
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <p className="text-[12px] text-mist-2">补充说明</p>
            <span className="text-[11px] text-ash">
              选填 {detail.length}/{maxDetail}
            </span>
          </div>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            rows={3}
            maxLength={maxDetail}
            disabled={busy}
            placeholder={placeholder}
            className="ff-field w-full resize-none text-[13px] leading-relaxed"
          />
        </div>

        {error && <p className="text-[11px] text-rose-500">{error}</p>}
      </div>
    </Modal>
  );
}
