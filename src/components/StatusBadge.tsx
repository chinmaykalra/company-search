interface StatusBadgeProps {
  status: string;
}

function getStatusVariant(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'active') return 'active';
  if (normalized === 'amalgamated') return 'amalgamated';
  if (normalized === 'strike off') return 'strike-off';
  if (normalized === 'under liquidation') return 'liquidation';
  return 'default';
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const variant = getStatusVariant(status);
  return (
    <span className={`status-badge status-badge--${variant}`}>
      <span className="status-badge__dot" aria-hidden="true" />
      {status}
    </span>
  );
}
