import { useEffect, useMemo, useRef, useState } from 'react';
import companiesCsv from './data/companies.csv?raw';
import { parseCompaniesCsv } from './utils/csvParser';
import {
  buildSearchIndex,
  getFilterOptions,
  searchCompanies,
} from './utils/searchEngine';
import type { FilterState } from './types/company';
import { CompanyCard } from './components/CompanyCard';
import { EmptyState } from './components/EmptyState';
import './App.css';

const PAGE_SIZE = 50;

export function App() {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>({ state: '', status: '' });
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const companies = useMemo(() => parseCompaniesCsv(companiesCsv), []);
  const searchIndex = useMemo(() => buildSearchIndex(companies), [companies]);
  const filterOptions = useMemo(() => getFilterOptions(companies), [companies]);

  const results = useMemo(
    () => searchCompanies(searchIndex, query, filters),
    [searchIndex, query, filters]
  );

  // Reset pagination when query or filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, filters.state, filters.status]);

  // Allow pressing "/" to focus search input quickly
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        event.key === 'Escape' &&
        document.activeElement === searchInputRef.current &&
        query
      ) {
        setQuery('');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [query]);

  const hasActiveFilters = Boolean(filters.state || filters.status);
  const hasAnyCriteria = Boolean(query.trim() || hasActiveFilters);

  const visibleResults = results.slice(0, visibleCount);
  const remainingCount = results.length - visibleResults.length;

  const handleClearAll = () => {
    setQuery('');
    setFilters({ state: '', status: '' });
    searchInputRef.current?.focus();
  };

  const handleClearFilters = () => {
    setFilters({ state: '', status: '' });
  };

  return (
    <div className="app">
      <main className="container">
        <header className="app-header">
          <h1 className="app-header__title">Company Search</h1>
          <p className="app-header__subtitle">
            Search {companies.length.toLocaleString()} registered companies by current
            name, former name, or company number.
          </p>
        </header>

        <section className="search-panel" aria-label="Search and filter companies">
          <div className="search-input-wrap">
            <span className="search-input-wrap__icon" aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </span>

            <input
              ref={searchInputRef}
              type="search"
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by company name, former name or company number..."
              aria-label="Search companies"
              autoComplete="off"
              spellCheck={false}
            />

            {query ? (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search query"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            ) : (
              <span className="search-input-wrap__hint" aria-hidden="true">
                /
              </span>
            )}
          </div>

          <div className="filters-row">
            <div className="filter-field">
              <label htmlFor="filter-state" className="filter-field__label">
                State
              </label>
              <select
                id="filter-state"
                className="filter-select"
                value={filters.state}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, state: e.target.value }))
                }
              >
                <option value="">All states</option>
                {filterOptions.states.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="filter-status" className="filter-field__label">
                Company Status
              </label>
              <select
                id="filter-status"
                className="filter-select"
                value={filters.status}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, status: e.target.value }))
                }
              >
                <option value="">All statuses</option>
                {filterOptions.statuses.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="filters-reset-btn"
              onClick={handleClearAll}
              disabled={!hasAnyCriteria}
            >
              Reset filters
            </button>
          </div>
        </section>

        <section aria-label="Search results">
          <div className="results-bar">
            <span className="results-bar__count">
              {results.length === 1 ? (
                <>
                  Showing <strong>1</strong> matching company
                </>
              ) : (
                <>
                  Showing <strong>{results.length.toLocaleString()}</strong>{' '}
                  {hasAnyCriteria ? 'matching companies' : 'companies'}
                  {hasAnyCriteria && ` of ${companies.length.toLocaleString()}`}
                </>
              )}
            </span>

            {hasAnyCriteria && (
              <button
                type="button"
                className="results-bar__clear"
                onClick={handleClearAll}
              >
                Clear search &amp; filters
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <EmptyState
              query={query}
              filters={filters}
              onClearAll={handleClearAll}
              onClearFiltersOnly={handleClearFilters}
            />
          ) : (
            <>
              <div className="results-list">
                {visibleResults.map((result) => (
                  <CompanyCard
                    key={result.company.companyNumber}
                    result={result}
                    query={query}
                  />
                ))}
              </div>

              {remainingCount > 0 && (
                <div className="load-more-wrap">
                  <p className="load-more-info">
                    Showing {visibleResults.length.toLocaleString()} of{' '}
                    {results.length.toLocaleString()} results
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  >
                    Show {Math.min(PAGE_SIZE, remainingCount)} more
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
