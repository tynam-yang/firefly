'use client';

// 后台「系统设置 → 开放时间」。
//
// 规则存一份 JSON（不关闭 / 固定时间 / 每周 / 每天），这里只负责编辑这份 JSON：
// 改完点保存才落库，保存前可以随时放弃。当前状态与未来 7 天排期由接口算好返回，
// 页面不重复实现跨夜、节假日这些判断，避免两套逻辑对不上。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Check, Loader2, Undo2 } from 'lucide-react';
import {
  DEFAULT_SCHEDULE,
  SCHEDULE_MODES,
  WEEKDAYS,
  type ScheduleConfig,
  type ScheduleMode,
} from '@/lib/schedule-shared';

type PreviewDay = {
  date: string;
  weekday: string;
  isToday: boolean;
  open: boolean;
  start: string | null;
  end: string | null;
  overnight: boolean;
};

type Snapshot = {
  config: ScheduleConfig;
  summary: string;
  /** env = 还没保存过，当前沿用 .env 的初始时段 */
  source: 'config' | 'env';
  status: {
    isWorking: boolean;
    nextChangeAt: string | null;
    nextChangeLabel: string;
    text: string;
  };
  preview: PreviewDay[];
};

function Toggle({
  on,
  label,
  onToggle,
  disabled,
}: {
  on: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-60 ${
        on ? 'bg-amber-400' : 'bg-gray-200'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-5' : ''
        }`}
      />
    </button>
  );
}

function TimeInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
}) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      step={300}
      onChange={(e) => onChange(e.target.value)}
      className="w-[108px] rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm tabular-nums text-gray-900 outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
    />
  );
}

function RangeEditor({
  value,
  onChange,
  prefix,
}: {
  value: { start: string; end: string };
  onChange: (next: { start: string; end: string }) => void;
  prefix: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <TimeInput
        label={`${prefix}开始时间`}
        value={value.start}
        onChange={(start) => onChange({ ...value, start })}
      />
      <span className="text-xs text-gray-400">至</span>
      <TimeInput
        label={`${prefix}结束时间`}
        value={value.end}
        onChange={(end) => onChange({ ...value, end })}
      />
      <span className="text-[11px] text-gray-400">结束时间早于开始时间按跨夜算</span>
    </div>
  );
}

function formatNext(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (sameDay) return `今天 ${clock}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${clock}`;
}

export default function ScheduleSettings({
  flash,
}: {
  flash: (type: 'success' | 'error', text: string) => void;
}) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<ScheduleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // flash 在父组件里是普通函数，每次渲染都是新引用；放进依赖会让这个页面
  // 跟着父组件的任何一次重渲染重新拉数据，loading 一闪一闪。用 ref 拿最新的。
  const flashRef = useRef(flash);
  useEffect(() => {
    flashRef.current = flash;
  }, [flash]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/schedule');
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashRef.current('error', body.error ?? '开放时间没加载出来');
        return;
      }
      setData(body as Snapshot);
      setDraft((body as Snapshot).config);
    } catch {
      flashRef.current('error', '网络异常，开放时间没加载出来');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!data || !draft) return false;
    return JSON.stringify(draft) !== JSON.stringify(data.config);
  }, [data, draft]);

  // 改了模式但还没保存时，预览按已保存的规则画；这里给一句提示，免得以为在看草稿
  const previewStale = dirty;

  function patch(next: Partial<ScheduleConfig>) {
    setDraft((prev) => (prev ? { ...prev, ...next } : prev));
  }

  function setMode(mode: ScheduleMode) {
    if (!draft) return;
    // 从「每周」切到「每天」时，把每周选中的日子顺过来，少点手工重设
    if (mode === 'daily' && draft.mode !== 'daily') {
      const days = draft.mode === 'weekly' ? draft.weekly.days : null;
      const range = draft.mode === 'weekly' ? draft.weekly : draft.fixed;
      patch({
        mode,
        daily: draft.daily.map((row, d) => ({
          open: days ? days.includes(d) : row.open,
          start: days ? range.start : row.start,
          end: days ? range.end : row.end,
        })),
      });
      return;
    }
    if (mode === 'weekly' && draft.mode !== 'weekly') {
      const openDays = draft.daily
        .map((row, d) => (row.open ? d : -1))
        .filter((d) => d >= 0);
      patch({
        mode,
        weekly: {
          ...draft.weekly,
          days: openDays.length ? openDays : draft.weekly.days,
        },
      });
      return;
    }
    patch({ mode });
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: draft }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashRef.current('error', body.error ?? '保存失败，请稍后再试');
        return;
      }
      setData(body as Snapshot);
      setDraft((body as Snapshot).config);
      flash('success', '开放时间已更新');
    } catch {
      flashRef.current('error', '网络异常，没有保存上');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !draft || !data) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        正在读取开放时间…
      </div>
    );
  }

  const status = data.status;
  const openDays = draft.weekly.days;
  const nextLabel = !status.nextChangeAt
    ? '下次切换'
    : status.nextChangeLabel === '上班'
      ? '下次开放'
      : '下次关闭';
  const alwaysMode = data.config.mode === 'always';

  return (
    <div className="space-y-4">
      {/* 当前状态 */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-amber-500" />
            <h3 className="font-bold text-gray-900">平台开放时间</h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                status.isWorking
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-gray-100 text-gray-500'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status.isWorking ? 'bg-emerald-500' : 'bg-gray-400'
                }`}
              />
              {status.isWorking ? '开放中' : '已关闭'}
            </span>
          </div>
          <button
            type="button"
            onClick={load}
            className="rounded-lg px-2.5 py-1 text-xs text-gray-500 transition hover:bg-gray-100"
          >
            刷新
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-500">{status.text}</p>
        <p className="mt-1 text-[11px] text-gray-400">
          关闭期间：登录、发消息、上传图片、漂流瓶等互动一律不可用，聊天页显示下班屏，陪聊机器人也不会出现。
        </p>
        {data.source === 'env' && (
          <p className="mt-1.5 text-[11px] text-amber-600">
            还没有保存过规则，当前沿用 .env 的初始时段；保存后一律以这里为准，改 .env 不再影响线上。
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">
          <div className="rounded-xl bg-gray-50 px-3 py-2">
            <div className="text-[11px] text-gray-500">当前规则</div>
            <div className="mt-0.5 truncate text-sm font-medium text-gray-900" title={data.summary}>
              {data.summary}
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 px-3 py-2">
            <div className="text-[11px] text-gray-500">{nextLabel}</div>
            <div className="mt-0.5 text-sm font-medium text-gray-900">
              {formatNext(status.nextChangeAt)}
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 px-3 py-2">
            <div className="text-[11px] text-gray-500">时区</div>
            <div className="mt-0.5 text-sm font-medium text-gray-900">服务器本地时间</div>
          </div>
        </div>
      </div>

      {/* 规则编辑 */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-gray-900">开放规则</h3>
          <span className="text-[11px] text-gray-400">保存后立即生效，正在使用的人下一次请求就会按新规则走</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          {SCHEDULE_MODES.map((m) => {
            const active = draft.mode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => setMode(m.value)}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-amber-400 bg-amber-50'
                    : 'border-gray-200 bg-white hover:border-amber-300'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-sm font-medium ${active ? 'text-amber-700' : 'text-gray-900'}`}
                  >
                    {m.label}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 text-amber-600" />}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-gray-500">{m.hint}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
          {draft.mode === 'always' && (
            <p className="text-xs leading-relaxed text-gray-600">
              全天开放，不再有下班时间。登录限制、下班屏、机器人的时间限制都会一并失效，
              适合活动期或彻底改成随时可用。
            </p>
          )}

          {draft.mode === 'fixed' && (
            <>
              <div className="text-xs font-medium text-gray-700">每天开放时段</div>
              <div className="mt-2">
                <RangeEditor
                  prefix="固定时间"
                  value={draft.fixed}
                  onChange={(fixed) => patch({ fixed })}
                />
              </div>
              <p className="mt-2 text-[11px] text-gray-400">
                周末和法定节假日照常按这个时段开放。想跟着节假日休息，把模式换成「每周」。
              </p>
            </>
          )}

          {draft.mode === 'weekly' && (
            <>
              <div className="text-xs font-medium text-gray-700">每周哪几天开放</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d) => {
                  const active = openDays.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        patch({
                          weekly: {
                            ...draft.weekly,
                            days: active
                              ? openDays.filter((x) => x !== d.value)
                              : [...openDays, d.value],
                          },
                        })
                      }
                      className={`h-8 w-11 rounded-lg border text-xs font-medium transition ${
                        active
                          ? 'border-amber-400 bg-amber-400 text-indigo-950'
                          : 'border-gray-200 bg-white text-gray-500 hover:border-amber-300'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
              {openDays.length === 0 && (
                <p className="mt-2 text-[11px] text-rose-500">
                  一天都没选，保存后平台会一直关闭。要全天开放请选「不关闭」。
                </p>
              )}

              <div className="mt-3 text-xs font-medium text-gray-700">开放时段</div>
              <div className="mt-2">
                <RangeEditor
                  prefix="每周"
                  value={draft.weekly}
                  onChange={(weekly) => patch({ weekly: { ...draft.weekly, ...weekly } })}
                />
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-gray-800">法定节假日除外</div>
                  <p className="mt-0.5 text-[11px] text-gray-400">
                    按国务院当年安排休息，调休上班的周末照常开放。内置 2026–2027 年，之后的年份需要补数据。
                  </p>
                </div>
                <Toggle
                  on={draft.respectHolidays}
                  label="法定节假日除外"
                  onToggle={() => patch({ respectHolidays: !draft.respectHolidays })}
                />
              </div>
            </>
          )}

          {draft.mode === 'daily' && (
            <>
              <div className="text-xs font-medium text-gray-700">一周七天分别设置</div>
              <div className="mt-2 space-y-1.5">
                {WEEKDAYS.map((d) => {
                  const row = draft.daily[d.value] ?? DEFAULT_SCHEDULE.daily[d.value];
                  return (
                    <div
                      key={d.value}
                      className="flex flex-wrap items-center gap-3 rounded-lg bg-white px-3 py-2"
                    >
                      <span className="w-10 text-xs font-medium text-gray-700">{d.label}</span>
                      <Toggle
                        on={row.open}
                        label={`${d.label}开放`}
                        onToggle={() =>
                          patch({
                            daily: draft.daily.map((r, i) =>
                              i === d.value ? { ...r, open: !r.open } : r,
                            ),
                          })
                        }
                      />
                      {row.open ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <TimeInput
                            label={`${d.label}开始时间`}
                            value={row.start}
                            onChange={(start) =>
                              patch({
                                daily: draft.daily.map((r, i) =>
                                  i === d.value ? { ...r, start } : r,
                                ),
                              })
                            }
                          />
                          <span className="text-xs text-gray-400">至</span>
                          <TimeInput
                            label={`${d.label}结束时间`}
                            value={row.end}
                            onChange={(end) =>
                              patch({
                                daily: draft.daily.map((r, i) =>
                                  i === d.value ? { ...r, end } : r,
                                ),
                              })
                            }
                          />
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400">不开放</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-gray-400">
                这个模式不看节假日，完全按你设的来；要跟随法定节假日请用「每周」。
              </p>
            </>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-indigo-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {saving ? '保存中…' : '保存'}
          </button>
          <button
            type="button"
            onClick={() => setDraft(data.config)}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            放弃改动
          </button>
          <span className={`text-[11px] ${dirty ? 'text-amber-600' : 'text-gray-400'}`}>
            {dirty ? '有未保存的改动' : '已与线上一致'}
          </span>
        </div>
      </div>

      {/* 未来 7 天 */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-gray-900">未来 7 天</h3>
          <span className="text-[11px] text-gray-400">
            {previewStale ? '按已保存的规则预览，保存后更新' : '按当前规则计算'}
          </span>
        </div>
        <div className="mt-3 overflow-hidden rounded-xl border border-gray-100">
          {data.preview.map((day) => (
            <div
              key={day.date}
              className="flex items-center justify-between gap-3 border-b border-gray-100 px-3 py-2 text-xs last:border-b-0"
            >
              <div className="flex items-center gap-2">
                <span className="w-10 text-gray-500">{day.weekday}</span>
                <span className="tabular-nums text-gray-400">{day.date.slice(5)}</span>
                {day.isToday && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    今天
                  </span>
                )}
              </div>
              {day.open ? (
                <span className="tabular-nums text-gray-700">
                  {alwaysMode ? (
                    '全天'
                  ) : (
                    <>
                      {day.start} – {day.end}
                      {day.overnight && (
                        <span className="ml-1 text-[10px] text-gray-400">跨夜</span>
                      )}
                    </>
                  )}
                </span>
              ) : (
                <span className="text-gray-400">不开放</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
