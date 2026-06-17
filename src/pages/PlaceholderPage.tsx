import { ContentLayout } from '@/components/layout/ContentLayout';
import styles from './PlaceholderPage.module.css';

interface PlaceholderPageProps {
  title: string;
  description: string;
}

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <ContentLayout title={title}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>Phase 1 foundation</p>
        <p className={styles.description}>{description}</p>
      </div>
    </ContentLayout>
  );
}
