import { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { ArrowLeft } from '@phosphor-icons/react';
import { pageTransitionVariants } from '@/styles/motion';
import styles from './ContentLayout.module.css';

interface ContentLayoutProps {
  children: ReactNode;
  title?: string;
  showBackButton?: boolean;
}

export function ContentLayout({ children, title, showBackButton = false }: ContentLayoutProps) {
  const navigate = useNavigate();

  return (
    <main className={styles.content}>
      {(showBackButton || title) && (
        <header className={styles.header}>
          {showBackButton ? (
            <button
              className={styles.backButton}
              type="button"
              aria-label="Quay lại"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={16} weight="regular" aria-hidden="true" />
            </button>
          ) : null}
          {title ? <h1 className={styles.title}>{title}</h1> : null}
        </header>
      )}
      <motion.section
        className={styles.body}
        variants={pageTransitionVariants}
        initial="hidden"
        animate="visible"
      >
        {children}
      </motion.section>
    </main>
  );
}
