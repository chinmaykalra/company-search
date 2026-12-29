import type { SearchResult } from '../types/company';
import { HighlightText } from './HighlightText';
import { StatusBadge } from './StatusBadge';

interface CompanyCardProps {
  result: SearchResult;
  query: string;
}

function getMatchTag(result: SearchResult): string | null {
  switch (result.matchType) {
    case 'exact_number':
      return 'Exact number match';
    case 'exact_old_name':
      return 'Exact former name';
    case 'prefix_old_name':
    case 'substring_old_name':
      return 'Matched former name';
    case 'fuzzy_name':
      return 'Close name match';
    case 'fuzzy_old_name':
      return 'Close former name';
    default:
      return null;
  }
}

function formatIncorporatedYear(dateStr: string | null): string | null {
  if (!dateStr) return null;
  const yearMatch = /^(\d{4})/.exec(dateStr);
  return yearMatch ? yearMatch[1] : dateStr;
}

export function CompanyCard({ result, query }: CompanyCardProps) {
  const { company } = result;
  const matchTag = getMatchTag(result);
  const incYear = formatIncorporatedYear(company.incorporated);

  return (
    <article className="company-card">
      <div className="company-card__top">
        <div className="company-card__title-group">
          <h2 className="company-card__name">
            <HighlightText text={company.name} query={query} />
          </h2>
          {matchTag && (
            <span className="match-tag" title="Match reason">
              {matchTag}
            </span>
          )}
        </div>
        <StatusBadge status={company.status} />
      </div>

      {company.oldName && (
        <p className="company-card__old-name">
          <span className="company-card__label">Formerly:</span>{' '}
          <HighlightText text={company.oldName} query={query} />
        </p>
      )}

      <div className="company-card__meta">
        <span className="meta-item meta-item--mono">
          <span className="meta-item__label">CIN</span>
          <HighlightText text={company.companyNumber} query={query} />
        </span>
        <span className="meta-sep" aria-hidden="true">
          ·
        </span>
        <span className="meta-item">
          <span className="meta-item__label">State</span>
          {company.state}
        </span>
        {incYear && (
          <>
            <span className="meta-sep" aria-hidden="true">
              ·
            </span>
            <span className="meta-item">
              <span className="meta-item__label">Inc.</span>
              {incYear}
            </span>
          </>
        )}
      </div>
    </article>
  );
}
