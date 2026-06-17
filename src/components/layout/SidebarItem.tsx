import { memo } from 'react';
import { NavLink } from 'react-router';
import styles from './SidebarItem.module.css';

interface SidebarItemProps {
  to: string;
  icon: string;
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
    >
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      {isExpanded ? <span className={styles.label}>{label}</span> : null}
      {badge && badge > 0 ? (
        <span className={`${styles.badge} ${!isExpanded ? styles.collapsedBadge : ''}`}>
          {badge}
        </span>
      ) : null}
    </NavLink>
  );
});
