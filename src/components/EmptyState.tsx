import type { FilterState } from '../types/company';

interface EmptyStateProps {
  query: string;
  filters: FilterState;
  onClearAll: () => void;
  onClearFiltersOnly: () => void;
}

export function EmptyState({
  query,
  filters,
  onClearAll,
  onClearFiltersOnly,
}: EmptyStateProps) {
  const trimmedQuery = query.trim();
  const hasFilters = Boolean(filters.state || filters.status);

  return (
    <div className="empty-state" role="status">
      <div className="empty-state__icon" aria-hidden="true">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
          <path d="M8 11h6" />
        </svg>
      </div>

      <h3 className="empty-state__title">No matching companies found</h3>

      <p className="empty-state__message">
        {trimmedQuery ? (
          <>
            We couldn&apos;t find any companies matching{' '}
            <strong>&ldquo;{trimmedQuery}&rdquo;</strong>
            {hasFilters ? ' with the selected filters.' : '.'}
          </>
        ) : (
          <>No companies match the currently selected filters.</>
        )}
      </p>

      <ul className="empty-state__tips">
        <li>Check for spelling mistakes or try a shorter keyword.</li>
        <li>Search by a former company name or company registration number.</li>
        {hasFilters && <li>Try removing the state or status filter to broaden results.</li>}
      </ul>

      <div className="empty-state__actions">
        <button type="button" className="btn btn--primary" onClick={onClearAll}>
          Clear search and filters
        </button>
        {hasFilters && trimmedQuery && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onClearFiltersOnly}
          >
            Clear filters only
          </button>
        )}
      </div>
    </div>
  );
}
