export interface Company {
  companyNumber: string;
  name: string;
  oldName: string | null;
  state: string;
  incorporated: string | null;
  status: string;
  paidUpCapitalInr: number | null;
}

export type MatchType =
  | 'exact_number'
  | 'exact_name'
  | 'exact_old_name'
  | 'prefix_number'
  | 'prefix_name'
  | 'prefix_old_name'
  | 'substring_number'
  | 'substring_name'
  | 'substring_old_name'
  | 'fuzzy_name'
  | 'fuzzy_old_name'
  | 'all';

export interface SearchResult {
  company: Company;
  score: number;
  matchType: MatchType;
  matchedField: 'companyNumber' | 'name' | 'oldName' | null;
}

export interface FilterState {
  state: string;
  status: string;
}

export interface FilterOptions {
  states: string[];
  statuses: string[];
}
