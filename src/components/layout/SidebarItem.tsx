import { memo, ReactNode } from 'react';
import { NavLink } from 'react-router';
import { motion } from 'framer-motion';
import { SPRING_SNAPPY } from '@/styles/motion';
import styles from './SidebarItem.module.css';

interface SidebarItemProps {
  to: string;
  icon: ReactNode;
  label: string;
  isExpanded: boolean;
  badge?: number;
}

export const SidebarItem = memo(function SidebarItem({
  to,
  icon,
  label,
  isExpanded,
  badge,
}: SidebarItemProps) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `${styles.item} ${isActive ? styles.active : ''} ${!isExpanded ? styles.collapsed : ''}`
      }
      aria-label={label}
      title={!isExpanded ? label : undefined}
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              key={isExpanded ? 'expanded' : 'collapsed'}
              layout="position"
              layoutId={isExpanded ? 'sidebarActivePill-expanded' : 'sidebarActivePill-collapsed'}
              initial={false}
              className={styles.activePill}
              transition={SPRING_SNAPPY}
              aria-hidden="true"
            />
          )}
          <span className={styles.icon} aria-hidden="true">
            {icon}
          </span>
          {isExpanded ? <span className={styles.label}>{label}</span> : null}
          {badge && badge > 0 ? (
            <span className={`${styles.badge} ${!isExpanded ? styles.collapsedBadge : ''}`}>
              {badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
});
