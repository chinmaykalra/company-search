import type {
  Company,
  FilterOptions,
  FilterState,
  MatchType,
  SearchResult,
} from '../types/company.ts';

export interface IndexedCompany {
  company: Company;
  numberCompact: string;
  nameNorm: string;
  nameCanonical: string;
  nameTokens: string[];
  oldNameNorm: string;
  oldNameCanonical: string;
  oldNameTokens: string[];
}

const LEGAL_ABBREVIATIONS: Record<string, string> = {
  pvt: 'private',
  ltd: 'limited',
  co: 'company',
  corp: 'corporation',
  inc: 'incorporated',
};

/**
 * Normalizes text for case-insensitive, punctuation-insensitive matching.
 */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Canonicalizes common legal entity abbreviations (e.g. "Pvt Ltd" -> "private limited")
 * so queries match registered and abbreviated forms consistently.
 */
export function canonicalizeText(value: string): string {
  const normalized = normalizeText(value);
  if (!normalized) return '';
  return normalized
    .split(' ')
    .map((token) => LEGAL_ABBREVIATIONS[token] ?? token)
    .join(' ');
}

/**
 * Strips all non-alphanumeric characters for resilient company number comparison.
 * Always operates on strings so leading zeros are preserved intact.
 */
export function compactText(value: string): string {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Detects queries that look like a company registration number (CIN) or numeric
 * registration identifier so they are never routed into fuzzy company-name matching.
 */
export function looksLikeCompanyNumber(queryCompact: string): boolean {
  if (!queryCompact) return false;
  // Pure digits (e.g. "100411", "000123")
  if (/^\d+$/.test(queryCompact)) return true;
  // Standard or partial CIN-like pattern containing both letters and digits
  // (e.g. "U63241UP2023PTC100000", "u91543wb", "2023ptc100000")
  if (/[a-z]/.test(queryCompact) && /\d/.test(queryCompact)) return true;
  return false;
}

function tokenize(canonical: string): string[] {
  return canonical ? canonical.split(' ') : [];
}

/**
 * Builds a pre-normalized in-memory search index for fast client-side queries.
 * Previous/former names are indexed alongside current names with dedicated fields.
 */
export function buildSearchIndex(companies: Company[]): IndexedCompany[] {
  return companies.map((company) => {
    const nameNorm = normalizeText(company.name);
    const nameCanonical = canonicalizeText(company.name);
    const oldNameNorm = company.oldName ? normalizeText(company.oldName) : '';
    const oldNameCanonical = company.oldName
      ? canonicalizeText(company.oldName)
      : '';

    return {
      company,
      numberCompact: compactText(company.companyNumber),
      nameNorm,
      nameCanonical,
      nameTokens: tokenize(nameCanonical),
      oldNameNorm,
      oldNameCanonical,
      oldNameTokens: tokenize(oldNameCanonical),
    };
  });
}

/**
 * Computes Damerau-Levenshtein distance (OSA variant) which treats adjacent
 * transpositions (e.g. "hte" vs "the") as a single edit alongside insertions,
 * deletions, and substitutions.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;

  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0)
  );

  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let min = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        min = Math.min(min, dp[i - 2][j - 2] + 1); // transposition
      }

      dp[i][j] = min;
    }
  }

  return dp[lenA][lenB];
}

function maxAllowedDistance(tokenLength: number): number {
  if (tokenLength <= 3) return 0;
  if (tokenLength <= 5) return 1;
  if (tokenLength <= 11) return 2;
  return 3;
}

/**
 * Computes a normalized similarity ratio [0..1] between query tokens and target tokens
 * using bounded Damerau-Levenshtein matching. Returns 0 if any query token fails to
 * closely match a target token.
 */
function fuzzyTokenScore(queryTokens: string[], targetTokens: string[]): number {
  if (queryTokens.length === 0 || targetTokens.length === 0) return 0;

  let totalSimilarity = 0;

  for (const qToken of queryTokens) {
    const threshold = maxAllowedDistance(qToken.length);
    let bestSim = 0;

    for (const tToken of targetTokens) {
      // Exact or prefix match for this token
      if (tToken === qToken) {
        bestSim = 1;
        break;
      }
      if (qToken.length >= 3 && tToken.startsWith(qToken)) {
        const sim = 0.94;
        if (sim > bestSim) {
          bestSim = sim;
        }
        continue;
      }

      if (threshold === 0) continue;
      if (Math.abs(tToken.length - qToken.length) > threshold) continue;

      const dist = damerauLevenshtein(qToken, tToken);
      if (dist <= threshold) {
        const maxLen = Math.max(qToken.length, tToken.length);
        const sim = 1 - dist / maxLen;
        if (sim > bestSim) {
          bestSim = sim;
        }
      }
    }

    if (bestSim === 0) return 0;
    totalSimilarity += bestSim;
  }

  // Require a sensible average similarity so unrelated names aren't surfaced
  const avg = totalSimilarity / queryTokens.length;
  if (avg < 0.62) return 0;

  return avg;
}

/**
 * Checks whether all query tokens appear as prefixes or substrings in target tokens,
 * useful for multi-word out-of-order queries like "trading kaveriya".
 */
function allTokensMatchSubstring(
  queryTokens: string[],
  targetTokens: string[]
): boolean {
  if (queryTokens.length < 2 || targetTokens.length === 0) return false;
  return queryTokens.every((qToken) =>
    targetTokens.some((tToken) => tToken.includes(qToken))
  );
}

interface ScoreCandidate {
  score: number;
  matchType: MatchType;
  matchedField: 'companyNumber' | 'name' | 'oldName';
}

function evaluateEntry(
  entry: IndexedCompany,
  queryNorm: string,
  queryCanonical: string,
  queryCompact: string,
  queryTokens: string[],
  isNumberQuery: boolean
): ScoreCandidate | null {
  // 1. Exact company number match (highest priority, string-based to preserve leading zeros)
  if (queryCompact.length > 0 && entry.numberCompact === queryCompact) {
    return { score: 1000, matchType: 'exact_number', matchedField: 'companyNumber' };
  }

  // If the query looks like a company number, match only against company numbers
  // so it is never mistakenly fuzzy-matched against company names.
  if (isNumberQuery) {
    if (queryCompact.length >= 2 && entry.numberCompact.startsWith(queryCompact)) {
      return { score: 740, matchType: 'prefix_number', matchedField: 'companyNumber' };
    }
    if (queryCompact.length >= 2 && entry.numberCompact.includes(queryCompact)) {
      return { score: 610, matchType: 'substring_number', matchedField: 'companyNumber' };
    }
    return null;
  }

  // 2. Exact current company name match
  if (entry.nameNorm === queryNorm || entry.nameCanonical === queryCanonical) {
    return { score: 900, matchType: 'exact_name', matchedField: 'name' };
  }

  // 3. Exact previous company name match
  if (
    entry.oldNameNorm &&
    (entry.oldNameNorm === queryNorm || entry.oldNameCanonical === queryCanonical)
  ) {
    return { score: 800, matchType: 'exact_old_name', matchedField: 'oldName' };
  }

  // 4. Prefix and partial substring matches
  if (queryCompact.length >= 3 && entry.numberCompact.startsWith(queryCompact)) {
    return { score: 740, matchType: 'prefix_number', matchedField: 'companyNumber' };
  }

  if (
    entry.nameNorm.startsWith(queryNorm) ||
    entry.nameCanonical.startsWith(queryCanonical)
  ) {
    const lengthBonus = Math.min(20, Math.round((queryCanonical.length / entry.nameCanonical.length) * 20));
    return { score: 700 + lengthBonus, matchType: 'prefix_name', matchedField: 'name' };
  }

  if (
    entry.oldNameNorm &&
    (entry.oldNameNorm.startsWith(queryNorm) ||
      entry.oldNameCanonical.startsWith(queryCanonical))
  ) {
    const lengthBonus = Math.min(
      20,
      Math.round((queryCanonical.length / entry.oldNameCanonical.length) * 20)
    );
    return {
      score: 650 + lengthBonus,
      matchType: 'prefix_old_name',
      matchedField: 'oldName',
    };
  }

  if (queryCompact.length >= 4 && entry.numberCompact.includes(queryCompact)) {
    return {
      score: 610,
      matchType: 'substring_number',
      matchedField: 'companyNumber',
    };
  }

  if (
    entry.nameNorm.includes(queryNorm) ||
    entry.nameCanonical.includes(queryCanonical)
  ) {
    const lengthBonus = Math.min(
      25,
      Math.round((queryCanonical.length / entry.nameCanonical.length) * 25)
    );
    return {
      score: 560 + lengthBonus,
      matchType: 'substring_name',
      matchedField: 'name',
    };
  }

  if (
    entry.oldNameNorm &&
    (entry.oldNameNorm.includes(queryNorm) ||
      entry.oldNameCanonical.includes(queryCanonical))
  ) {
    const lengthBonus = Math.min(
      25,
      Math.round((queryCanonical.length / entry.oldNameCanonical.length) * 25)
    );
    return {
      score: 510 + lengthBonus,
      matchType: 'substring_old_name',
      matchedField: 'oldName',
    };
  }

  // Multi-word out-of-order exact token substring matches
  if (allTokensMatchSubstring(queryTokens, entry.nameTokens)) {
    return { score: 480, matchType: 'substring_name', matchedField: 'name' };
  }

  if (
    entry.oldNameTokens.length > 0 &&
    allTokensMatchSubstring(queryTokens, entry.oldNameTokens)
  ) {
    return { score: 440, matchType: 'substring_old_name', matchedField: 'oldName' };
  }

  // 5. Fuzzy matching for typos / minor spelling mistakes
  const nameFuzzy = fuzzyTokenScore(queryTokens, entry.nameTokens);
  const oldNameFuzzy =
    entry.oldNameTokens.length > 0
      ? fuzzyTokenScore(queryTokens, entry.oldNameTokens)
      : 0;

  if (nameFuzzy > 0 || oldNameFuzzy > 0) {
    if (nameFuzzy >= oldNameFuzzy) {
      return {
        score: Math.round(200 + nameFuzzy * 180),
        matchType: 'fuzzy_name',
        matchedField: 'name',
      };
    }
    return {
      score: Math.round(160 + oldNameFuzzy * 180),
      matchType: 'fuzzy_old_name',
      matchedField: 'oldName',
    };
  }

  // Full-phrase fuzzy fallback for missing/merged spaces (e.g. "bluepeakinfa")
  if (queryCanonical.length >= 6) {
    const phraseTarget = entry.nameCanonical.slice(0, queryCanonical.length + 2);
    const maxDist = Math.min(3, Math.max(1, Math.floor(queryCanonical.length / 5)));
    const dist = damerauLevenshtein(queryCanonical, phraseTarget);
    if (dist <= maxDist) {
      return {
        score: Math.round(150 + (1 - dist / Math.max(queryCanonical.length, phraseTarget.length)) * 100),
        matchType: 'fuzzy_name',
        matchedField: 'name',
      };
    }
  }

  return null;
}

/**
 * Searches and filters the indexed companies, returning results sorted by
 * match priority/score and then alphabetically by current company name.
 */
export function searchCompanies(
  index: IndexedCompany[],
  query: string,
  filters: FilterState
): SearchResult[] {
  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;
  const queryNorm = hasQuery ? normalizeText(trimmedQuery) : '';
  const queryCanonical = hasQuery ? canonicalizeText(trimmedQuery) : '';
  const queryCompact = hasQuery ? compactText(trimmedQuery) : '';
  const queryTokens = hasQuery ? tokenize(queryCanonical) : [];
  const isNumberQuery = hasQuery && looksLikeCompanyNumber(queryCompact);

  const results: SearchResult[] = [];

  for (const entry of index) {
    if (filters.state && entry.company.state !== filters.state) {
      continue;
    }
    if (filters.status && entry.company.status !== filters.status) {
      continue;
    }

    if (!hasQuery || (!queryNorm && !queryCompact)) {
      results.push({
        company: entry.company,
        score: 0,
        matchType: 'all',
        matchedField: null,
      });
      continue;
    }

    const candidate = evaluateEntry(
      entry,
      queryNorm,
      queryCanonical,
      queryCompact,
      queryTokens,
      isNumberQuery
    );

    if (candidate) {
      results.push({
        company: entry.company,
        score: candidate.score,
        matchType: candidate.matchType,
        matchedField: candidate.matchedField,
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const nameDiff = a.company.name.localeCompare(b.company.name);
    if (nameDiff !== 0) return nameDiff;
    return a.company.companyNumber.localeCompare(b.company.companyNumber);
  });

  return results;
}

/**
 * Extracts sorted unique filter options dynamically from the loaded dataset.
 */
export function getFilterOptions(companies: Company[]): FilterOptions {
  const states = new Set<string>();
  const statuses = new Set<string>();

  for (const company of companies) {
    if (company.state && company.state !== 'Unknown') {
      states.add(company.state);
    }
    if (company.status && company.status !== 'Unknown') {
      statuses.add(company.status);
    }
  }

  return {
    states: [...states].sort((a, b) => a.localeCompare(b)),
    statuses: [...statuses].sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Returns non-overlapping [start, end) ranges in `text` that match either the
 * full query or individual query tokens (case-insensitive). Used by the UI to
 * highlight matching text safely without HTML injection.
 */
export function getHighlightRanges(
  text: string,
  query: string
): Array<[number, number]> {
  const trimmed = query.trim();
  if (!trimmed || !text) return [];

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const rawRanges: Array<[number, number]> = [];

  // Try exact full-query match first
  const fullIdx = lowerText.indexOf(lowerQuery);
  if (fullIdx !== -1) {
    rawRanges.push([fullIdx, fullIdx + lowerQuery.length]);
  } else if (looksLikeCompanyNumber(compactText(trimmed))) {
    // Support highlighting company numbers typed with spaces or hyphens
    const compactQuery = compactText(trimmed);
    const charIndices: number[] = [];
    let compactTextStr = '';
    for (let i = 0; i < lowerText.length; i++) {
      if (/[a-z0-9]/.test(lowerText[i])) {
        compactTextStr += lowerText[i];
        charIndices.push(i);
      }
    }
    const matchPos = compactTextStr.indexOf(compactQuery);
    if (matchPos !== -1 && compactQuery.length > 0) {
      const start = charIndices[matchPos];
      const end = charIndices[matchPos + compactQuery.length - 1] + 1;
      rawRanges.push([start, end]);
    }
  } else {
    // Fall back to individual meaningful query tokens
    const tokens = normalizeText(trimmed)
      .split(' ')
      .filter((t) => t.length >= 2);
    for (const token of tokens) {
      let start = 0;
      while (start < lowerText.length) {
        const idx = lowerText.indexOf(token, start);
        if (idx === -1) break;
        rawRanges.push([idx, idx + token.length]);
        start = idx + token.length;
      }
    }
  }

  if (rawRanges.length === 0) return [];

  rawRanges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [rawRanges[0]];
  for (let i = 1; i < rawRanges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = rawRanges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  return merged;
}
