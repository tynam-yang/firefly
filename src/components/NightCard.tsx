'use client';

// 归林分享卡：同一份数据（提灯人数 / 消息数 / 今日热梗 / 下次提灯时间）
// 有四种版式，每 5 秒自动翻一张，鼠标移上去就停住，点下面的小圆点也能手动切。
// 保存按钮导出的是「当前这一张」，文件名带上版式名，避免连着存几张分不清。

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import ClassicCard from './night-cards/ClassicCard';
import PaperCard from './night-cards/PaperCard';
import AuroraCard from './night-cards/AuroraCard';
import TicketCard from './night-cards/TicketCard';
import { downloadNightCard, type NightCardData } from './night-cards/shared';

const TEMPLATES = [
  { key: 'lamp', name: '提灯', Card: ClassicCard },
  { key: 'paper', name: '宣纸', Card: PaperCard },
  { key: 'aurora', name: '极光', Card: AuroraCard },
  { key: 'ticket', name: '车票', Card: TicketCard },
] as const;

/** 每张停留时间：够读完一句热梗，又不至于等到不耐烦 */
const ROTATE_MS = 5200;

export default function NightCard({
  people,
  messages,
  line,
  dateLabel,
  nextLabel,
}: NightCardData) {
  const data: NightCardData = { people, messages, line, dateLabel, nextLabel };

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // 系统开了「减少动态效果」就不自动轮播，只留手动切换
  const [autoPlay, setAutoPlay] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tip, setTip] = useState('');

  const svgRefs = useRef<(SVGSVGElement | null)[]>([]);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) setAutoPlay(false);
    const onChange = (e: MediaQueryListEvent) => setAutoPlay(!e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 用 timeout 而不是 interval：每次切换重新计时，手动点过之后也会重新数 5 秒
  useEffect(() => {
    if (paused || !autoPlay) return;
    const timer = setTimeout(() => {
      setIndex((i) => (i + 1) % TEMPLATES.length);
    }, ROTATE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, autoPlay]);

  useEffect(
    () => () => {
      if (tipTimer.current) clearTimeout(tipTimer.current);
    },
    [],
  );

  function showTip(text: string) {
    setTip(text);
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip(''), 3200);
  }

  async function saveCard() {
    if (saving) return;
    const svg = svgRefs.current[index];
    if (!svg) return;
    setSaving(true);
    try {
      const name = TEMPLATES[index].name;
      await downloadNightCard(svg, `萤火虫-今日提灯-${name}.png`);
      showTip('已保存，去群里分享吧');
    } catch {
      showTip('保存失败，直接截图也可以');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="w-[min(88vw,342px)] sm:w-[392px] lg:w-[min(460px,56vh)]"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
    >
      <div
        className="ff-night-card relative aspect-[3/4] overflow-hidden rounded-[26px] ring-1 ring-white/12 shadow-[0_28px_70px_-36px_rgba(0,0,0,0.9)]"
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        {TEMPLATES.map((t, i) => (
          <div
            key={t.key}
            className="ff-night-card__slide"
            data-active={i === index}
            aria-hidden={i !== index}
          >
            <t.Card
              data={data}
              svgRef={(el) => {
                svgRefs.current[i] = el;
              }}
            />
          </div>
        ))}

        {/* 悬停才浮现：不占版面，卡片本身就是主角 */}
        <div className="ff-night-card__hover">
          <button
            type="button"
            onClick={saveCard}
            disabled={saving}
            className="ff-btn ff-btn--quiet gap-1.5 px-4 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {saving ? '正在生成…' : '保存卡片'}
          </button>
        </div>
      </div>

      {/* 版式切换：小圆点，当前这张拉长成小胶囊 */}
      <div className="ff-night-card__dots" role="tablist" aria-label="卡片版式">
        {TEMPLATES.map((t, i) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={i === index}
            aria-label={`${t.name}版式`}
            data-active={i === index}
            onClick={() => setIndex(i)}
            className="ff-night-card__dot"
          />
        ))}
      </div>

      {/* 触屏没有 hover，按钮常驻在卡片下方 */}
      <div className="ff-night-card__fallback">
        <button
          type="button"
          onClick={saveCard}
          disabled={saving}
          className="ff-btn ff-btn--quiet gap-1.5 px-4"
        >
          <Download className="h-3.5 w-3.5" />
          {saving ? '正在生成…' : '保存卡片'}
        </button>
      </div>

      <p
        aria-live="polite"
        className="ff-night-card__tip mt-2.5 h-5 text-center text-xs leading-5 text-ash"
      >
        {tip}
      </p>
    </div>
  );
}
