'use client';

// 个人设置：只放「入口开关」这类轻量偏好。
// 关掉之后入口从侧栏消失（速聊按钮 / 漂流瓶 / 许愿墙 / 同频），但不动已有数据，
// 想找回来重新打开即可。
// 被管理员整体关掉的功能，这里整项不出现——没有可操作的空间，摆一条灰的只会添乱。

import { useState } from 'react';
import { Heart, HeartHandshake, Loader2, Puzzle, Settings2, Sparkles, Waves } from 'lucide-react';
import Modal from './Modal';
import type { UiPrefKey, UiPrefs } from '@/lib/ui-prefs';
import type { FeatureFlags } from '@/lib/features-shared';

const ITEMS: {
  key: UiPrefKey;
  title: string;
  desc: string;
  tone: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'speedChat',
    title: '随机密聊',
    desc: '随机配一位今天也来过的伙伴，聊完即散，身份互不可见。',
    tone: 'from-violet-500 to-purple-600',
    icon: Sparkles,
  },
  {
    key: 'drift',
    title: '漂流瓶',
    desc: '把一句话交给海面，等陌生人捞起，也许会收到回信。',
    tone: 'from-sky-500 to-cyan-600',
    icon: Waves,
  },
  {
    key: 'wish',
    title: '许愿墙',
    desc: '匿名留下一个小愿望，路过的人愿意就帮你一把。',
    tone: 'from-amber-400 to-orange-500',
    icon: HeartHandshake,
  },
  {
    key: 'dating',
    title: '同频',
    desc: '贴一份交友资料，联系方式默认打码，你同意后才给到对方。',
    tone: 'from-rose-400 to-pink-500',
    icon: Heart,
  },
  {
    key: 'tacit',
    title: '默契测验',
    desc: '出一套题发给对方，各自答完就能看到你们的默契分。',
    tone: 'from-violet-500 to-purple-600',
    icon: Puzzle,
  },
];

export default function SettingsPanel({
  prefs,
  features,
  onToggle,
  onClose,
}: {
  prefs: UiPrefs;
  // 功能总开关：被管理员关掉的功能，这里整项不显示
  features: FeatureFlags;
  // 返回 false 表示没保存成功，由调用方负责提示与回滚
  onToggle: (key: UiPrefKey, value: boolean) => Promise<boolean>;
  onClose: () => void;
}) {
  const [savingKey, setSavingKey] = useState<UiPrefKey | null>(null);

  // 随机密聊与默契测验没有总开关；其余三个被后台关掉时，设置里就不出现这一项
  const items = ITEMS.filter((item) => {
    if (item.key === 'speedChat' || item.key === 'tacit') return true;
    return features[item.key];
  });

  async function toggle(key: UiPrefKey) {
    if (savingKey) return;
    setSavingKey(key);
    try {
      await onToggle(key, !prefs[key]);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <Modal
      title="设置"
      subtitle="只影响你自己看到的入口"
      size="auto"
      icon={<Settings2 className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
    >
      <div className="space-y-2">
        {items.map((item) => {
          const on = prefs[item.key];
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className="flex items-start gap-3 rounded-2xl border border-gray-100 bg-gray-50 px-3.5 py-3"
            >
              <span
                className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.tone} text-white`}
              >
                {savingKey === item.key ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-medium text-mist">{item.title}</span>
                  {!on && (
                    <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
                      已隐藏
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ash">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={item.title}
                data-on={on}
                disabled={savingKey === item.key}
                onClick={() => toggle(item.key)}
                className="ff-switch mt-1.5"
              />
            </div>
          );
        })}
      </div>

      <p className="ff-hint mt-4">
        关掉的入口只是从侧栏收起来，已有内容不会丢，随时可以再打开。
      </p>
    </Modal>
  );
}
