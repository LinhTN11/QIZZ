import { motion } from 'framer-motion';
import { TranslationMode } from '@/hooks/useQuestionTranslator';
import { SPRING_SNAPPY } from '@/styles/motion';
import styles from './TranslationControl.module.css';

interface TranslationControlProps {
  mode: TranslationMode;
  onChange: (mode: TranslationMode) => void;
  isLoading?: boolean;
}

export function TranslationControl({ mode, onChange, isLoading = false }: TranslationControlProps) {
  const options: { value: TranslationMode; label: string }[] = [
    { value: 'off', label: 'Gốc' },
    { value: 'bilingual', label: 'Song ngữ' },
    { value: 'translated', label: 'Tiếng Việt' },
  ];

  return (
    <div className={styles.container}>
      <div className={styles.segmentedControl}>
        {options.map((opt) => {
          const isActive = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              className={`${styles.controlBtn} ${isActive ? styles.active : ''}`}
              onClick={() => onChange(opt.value)}
              title={`Chế độ hiển thị: ${opt.label}`}
            >
              {isActive && (
                <motion.div
                  layoutId="activeTranslationMode"
                  className={styles.activeBg}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.label}>{opt.label}</span>
            </button>
          );
        })}
      </div>
      {isLoading && (
        <div className={styles.loadingSpinner} title="Đang dịch...">
          <svg className={styles.spinner} viewBox="0 0 50 50">
            <circle className={styles.path} cx="25" cy="25" r="20" fill="none" strokeWidth="5"></circle>
          </svg>
        </div>
      )}
    </div>
  );
}
