import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle, ListNumbers, Shuffle, SlidersHorizontal, Stack } from '@phosphor-icons/react';
import { NumberInput } from '@/components/ui/NumberInput';
import { getSequentialChunks, SessionSplitConfig, SplitMode } from '@/engines/sessionSplitEngine';
import { getCompletedChunks } from '@/utils/splitProgress';
import { feedbackRevealVariants, SPRING_SNAPPY, SPRING_SURFACE } from '@/styles/motion';
import styles from './SplitModeSelector.module.css';

interface SplitModeSelectorProps {
  quizSetId: string;
  totalAvailableQuestions: number;
  splitConfig: SessionSplitConfig;
  onChangeSplitConfig: (config: SessionSplitConfig) => void;
  shuffleQuestions: boolean;
  onSuggestDisableShuffle: () => void;
}

const CHUNK_PRESETS = [10, 20, 25, 50];
const RANDOM_PRESETS = [10, 20, 50, 100];

const MODE_TABS: { mode: SplitMode; label: string }[] = [
  { mode: 'all', label: 'Tất cả' },
  { mode: 'sequential_chunk', label: 'Chia phần' },
  { mode: 'sequential_range', label: 'Khoảng câu' },
  { mode: 'random_subset', label: 'Ngẫu nhiên' },
];

export function SplitModeSelector({
  quizSetId,
  totalAvailableQuestions,
  splitConfig,
  onChangeSplitConfig,
  shuffleQuestions,
  onSuggestDisableShuffle,
}: SplitModeSelectorProps) {
  const [isCustomChunkSize, setIsCustomChunkSize] = useState(false);

  const safeTotal = Math.max(0, totalAvailableQuestions);
  const chunkSize = Math.max(1, splitConfig.chunkSize ?? 20);
  const chunkIndex = Math.max(0, splitConfig.chunkIndex ?? 0);
  const rangeStart = Math.max(1, Math.min(splitConfig.rangeStart ?? 1, Math.max(1, safeTotal)));
  const rangeEnd = Math.max(rangeStart, Math.min(splitConfig.rangeEnd ?? Math.min(20, Math.max(1, safeTotal)), Math.max(1, safeTotal)));
  const randomCount = Math.max(1, Math.min(splitConfig.randomCount ?? Math.min(10, Math.max(1, safeTotal)), Math.max(1, safeTotal)));

  const chunks = useMemo(() => getSequentialChunks(safeTotal, chunkSize), [safeTotal, chunkSize]);
  const activeChunk = chunks[Math.min(chunkIndex, Math.max(0, chunks.length - 1))] ?? null;

  const completedChunks = useMemo(
    () => getCompletedChunks(quizSetId, chunkSize),
    [quizSetId, chunkSize],
  );

  const handleModeSwitch = (mode: SplitMode) => {
    if (mode === 'sequential_chunk') {
      onSuggestDisableShuffle();
      onChangeSplitConfig({
        mode: 'sequential_chunk',
        chunkSize,
        chunkIndex: 0,
      });
      return;
    }
    if (mode === 'sequential_range') {
      onSuggestDisableShuffle();
      onChangeSplitConfig({
        mode: 'sequential_range',
        rangeStart: 1,
        rangeEnd: Math.min(20, Math.max(1, safeTotal)),
      });
      return;
    }
    if (mode === 'random_subset') {
      onChangeSplitConfig({
        mode: 'random_subset',
        randomCount: Math.min(10, Math.max(1, safeTotal)),
      });
      return;
    }
    onChangeSplitConfig({ mode: 'all' });
  };

  // Compute Deck Range Visualizer bounds
  let visualStart = 1;
  let visualEnd = safeTotal;
  if (splitConfig.mode === 'sequential_chunk' && activeChunk) {
    visualStart = activeChunk.start;
    visualEnd = activeChunk.end;
  } else if (splitConfig.mode === 'sequential_range') {
    visualStart = rangeStart;
    visualEnd = rangeEnd;
  }

  const startPct = safeTotal > 0 ? ((visualStart - 1) / safeTotal) * 100 : 0;
  const widthRatio = safeTotal > 0 ? Math.max(0.02, (visualEnd - visualStart + 1) / safeTotal) : 1;

  return (
    <div className={styles.wrapper}>
      <div className={styles.headerRow}>
        <span className={styles.sectionTitle}>Phạm vi & Cách chia bộ đề</span>
        <span className={styles.totalTag}>{safeTotal} câu nguồn</span>
      </div>

      {/* 4-Mode Segmented Tabs */}
      <div className={styles.segmented} role="tablist" aria-label="Chế độ chia bộ đề">
        {MODE_TABS.map((tab) => {
          const isActive = splitConfig.mode === tab.mode;
          return (
            <button
              key={tab.mode}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`${styles.segBtn} ${isActive ? styles.segBtnActive : ''}`}
              onClick={() => handleModeSwitch(tab.mode)}
            >
              {isActive && (
                <motion.span
                  layoutId="splitModePill"
                  className={styles.segActiveBg}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.segLabel}>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {splitConfig.mode === 'all' && (
          <motion.div
            key="mode-all"
            className={styles.panel}
            variants={feedbackRevealVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <div className={styles.infoBanner}>
              <Stack size={16} weight="duotone" className={styles.infoIcon} aria-hidden="true" />
              <div className={styles.infoCopy}>
                <span className={styles.infoPrimary}>Toàn bộ {safeTotal} câu hỏi</span>
                <span className={styles.infoSecondary}>
                  {shuffleQuestions
                    ? 'Đang bật xáo trộn thứ tự câu hỏi trong toàn bộ đề.'
                    : `Giữ nguyên thứ tự gốc: Câu 1 → ${safeTotal}.`}
                </span>
              </div>
            </div>
          </motion.div>
        )}

        {splitConfig.mode === 'sequential_chunk' && (
          <motion.div
            key="mode-chunk"
            className={styles.panel}
            variants={feedbackRevealVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <div className={styles.sizeRow}>
              <span className={styles.inlineLabel}>Số câu mỗi phần</span>
              <div className={styles.chipRow}>
                {CHUNK_PRESETS.map((size) => {
                  const isActive = !isCustomChunkSize && chunkSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
                      onClick={() => {
                        setIsCustomChunkSize(false);
                        onChangeSplitConfig({
                          mode: 'sequential_chunk',
                          chunkSize: size,
                          chunkIndex: 0,
                        });
                      }}
                    >
                      {size} câu
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`${styles.chip} ${isCustomChunkSize ? styles.chipActive : ''}`}
                  onClick={() => setIsCustomChunkSize(true)}
                >
                  <SlidersHorizontal size={12} weight="bold" aria-hidden="true" />
                  <span>Tùy chỉnh</span>
                </button>
              </div>
            </div>

            {isCustomChunkSize && (
              <div className={styles.customSizeRow}>
                <span className={styles.inlineLabel}>Kích thước phần:</span>
                <NumberInput
                  min={1}
                  max={Math.max(1, safeTotal)}
                  value={chunkSize}
                  onChange={(val) =>
                    onChangeSplitConfig({
                      mode: 'sequential_chunk',
                      chunkSize: Math.max(1, val),
                      chunkIndex: 0,
                    })
                  }
                />
                <span className={styles.monoSuffix}>câu / phần</span>
              </div>
            )}

            {/* Deck Range Visualizer */}
            {safeTotal > 0 && activeChunk && (
              <div className={styles.visualizerBlock}>
                <div className={styles.visualizerMeta}>
                  <span className={styles.orderBadge}>
                    <ListNumbers size={13} weight="bold" aria-hidden="true" />
                    <span>
                      {shuffleQuestions
                        ? `Xáo trộn trong phạm vi ${activeChunk.start}–${activeChunk.end}`
                        : `Giữ nguyên thứ tự: Câu ${activeChunk.start} → ${activeChunk.end}`}
                    </span>
                  </span>
                  <span className={styles.monoCount}>{activeChunk.count} câu</span>
                </div>
                <div className={styles.rangeTrack} aria-hidden="true">
                  <motion.div
                    className={styles.rangeSlide}
                    animate={{ x: `${startPct}%` }}
                    transition={SPRING_SURFACE}
                  >
                    <motion.div
                      className={styles.rangeFill}
                      animate={{ scaleX: widthRatio }}
                      transition={SPRING_SURFACE}
                    />
                  </motion.div>
                </div>
              </div>
            )}

            {/* Chunk Parts Grid */}
            {chunks.length > 0 && (
              <div className={styles.chunkGrid}>
                {chunks.map((chunk) => {
                  const isSelected = activeChunk?.index === chunk.index;
                  const completedRecord = completedChunks[chunk.index];
                  return (
                    <button
                      key={chunk.index}
                      type="button"
                      className={`${styles.chunkBtn} ${isSelected ? styles.chunkBtnActive : ''}`}
                      onClick={() =>
                        onChangeSplitConfig({
                          mode: 'sequential_chunk',
                          chunkSize,
                          chunkIndex: chunk.index,
                        })
                      }
                    >
                      <div className={styles.chunkTop}>
                        <span className={styles.chunkTitle}>{chunk.label}</span>
                        {completedRecord && (
                          <CheckCircle
                            size={14}
                            weight="fill"
                            className={styles.chunkDoneIcon}
                            aria-label={`Đã hoàn thành (${completedRecord.score}%)`}
                          />
                        )}
                      </div>
                      <span className={styles.chunkRange}>{chunk.rangeText}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {splitConfig.mode === 'sequential_range' && (
          <motion.div
            key="mode-range"
            className={styles.panel}
            variants={feedbackRevealVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <div className={styles.rangeInputs}>
              <div className={styles.rangeField}>
                <span className={styles.inlineLabel}>Từ câu</span>
                <NumberInput
                  min={1}
                  max={Math.max(1, safeTotal)}
                  value={rangeStart}
                  onChange={(val) => {
                    const clampedStart = Math.max(1, Math.min(val, Math.max(1, safeTotal)));
                    onChangeSplitConfig({
                      mode: 'sequential_range',
                      rangeStart: clampedStart,
                      rangeEnd: Math.max(clampedStart, rangeEnd),
                    });
                  }}
                />
              </div>
              <div className={styles.rangeField}>
                <span className={styles.inlineLabel}>Đến câu</span>
                <NumberInput
                  min={rangeStart}
                  max={Math.max(1, safeTotal)}
                  value={rangeEnd}
                  onChange={(val) => {
                    const clampedEnd = Math.max(rangeStart, Math.min(val, Math.max(1, safeTotal)));
                    onChangeSplitConfig({
                      mode: 'sequential_range',
                      rangeStart,
                      rangeEnd: clampedEnd,
                    });
                  }}
                />
              </div>
            </div>

            {safeTotal > 0 && (
              <div className={styles.visualizerBlock}>
                <div className={styles.visualizerMeta}>
                  <span className={styles.orderBadge}>
                    <ListNumbers size={13} weight="bold" aria-hidden="true" />
                    <span>
                      {shuffleQuestions
                        ? `Xáo trộn trong khoảng ${rangeStart}–${rangeEnd}`
                        : `Giữ nguyên thứ tự: Câu ${rangeStart} → ${rangeEnd}`}
                    </span>
                  </span>
                  <span className={styles.monoCount}>{rangeEnd - rangeStart + 1} câu</span>
                </div>
                <div className={styles.rangeTrack} aria-hidden="true">
                  <motion.div
                    className={styles.rangeSlide}
                    animate={{ x: `${startPct}%` }}
                    transition={SPRING_SURFACE}
                  >
                    <motion.div
                      className={styles.rangeFill}
                      animate={{ scaleX: widthRatio }}
                      transition={SPRING_SURFACE}
                    />
                  </motion.div>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {splitConfig.mode === 'random_subset' && (
          <motion.div
            key="mode-random"
            className={styles.panel}
            variants={feedbackRevealVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            {RANDOM_PRESETS.some((n) => n < safeTotal) && (
              <div className={styles.sizeRow}>
                <span className={styles.inlineLabel}>Chọn nhanh số câu</span>
                <div className={styles.chipRow}>
                  {RANDOM_PRESETS.filter((n) => n < safeTotal).map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`${styles.chip} ${randomCount === count ? styles.chipActive : ''}`}
                      onClick={() =>
                        onChangeSplitConfig({
                          mode: 'random_subset',
                          randomCount: count,
                        })
                      }
                    >
                      {count} câu
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.customSizeRow}>
              <span className={styles.inlineLabel}>Số câu ngẫu nhiên:</span>
              <NumberInput
                min={1}
                max={Math.max(1, safeTotal)}
                value={randomCount}
                onChange={(val) =>
                  onChangeSplitConfig({
                    mode: 'random_subset',
                    randomCount: Math.max(1, Math.min(val, Math.max(1, safeTotal))),
                  })
                }
              />
              <span className={styles.monoSuffix}>/ {safeTotal} câu</span>
            </div>

            <div className={styles.infoBanner}>
              <Shuffle size={16} weight="duotone" className={styles.infoIcon} aria-hidden="true" />
              <div className={styles.infoCopy}>
                <span className={styles.infoPrimary}>Rút ngẫu nhiên {randomCount} câu</span>
                <span className={styles.infoSecondary}>
                  {shuffleQuestions
                    ? 'Thứ tự xuất hiện được xáo trộn ngẫu nhiên.'
                    : 'Giữ nguyên thứ tự tương đối của các câu được rút.'}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
