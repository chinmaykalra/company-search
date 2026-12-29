import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseCompaniesCsv } from '../src/utils/csvParser.ts';
import {
  buildSearchIndex,
  getFilterOptions,
  getHighlightRanges,
  searchCompanies,
} from '../src/utils/searchEngine.ts';

const csvPath = path.resolve(process.cwd(), 'src/data/companies.csv');
const csvText = fs.readFileSync(csvPath, 'utf8');
const companies = parseCompaniesCsv(csvText);
const index = buildSearchIndex(companies);
const options = getFilterOptions(companies);

const noFilter = { state: '', status: '' };

// 12. Entire supplied CSV parses cleanly
assert.equal(companies.length, 600, `Expected 600 companies, got ${companies.length}`);
assert.ok(options.states.length > 0, 'States should be populated dynamically');
assert.ok(options.statuses.length > 0, 'Statuses should be populated dynamically');

// 1. Exact company number match ranks first
const exactNum = searchCompanies(index, 'U91543WB1991PTC100411', noFilter);
assert.equal(exactNum.length, 1);
assert.equal(exactNum[0].matchType, 'exact_number');
assert.equal(exactNum[0].company.name, 'Quillon Agro India Private Limited');

// Exact company number match is case/punctuation insensitive
const exactNumFuzzyCase = searchCompanies(index, 'u91543-wb1991 ptc100411', noFilter);
assert.equal(exactNumFuzzyCase[0].matchType, 'exact_number');

// 2. Exact current company name match ranks first
const exactName = searchCompanies(index, 'Bluepeak Chemicals Private Limited', noFilter);
assert.ok(exactName.length >= 1);
assert.equal(exactName[0].matchType, 'exact_name');
assert.equal(exactName[0].company.name, 'Bluepeak Chemicals Private Limited');

// 3. Exact previous company name match (and abbreviated/expanded suffix equivalence)
const exactOld = searchCompanies(index, 'Everline Foods Pvt Ltd', noFilter);
assert.ok(exactOld.length >= 1);
assert.equal(exactOld[0].matchType, 'exact_old_name');
assert.equal(exactOld[0].company.companyNumber, 'U91543WB1991PTC100411');

const exactOldExpanded = searchCompanies(index, 'Everline Foods Private Limited', noFilter);
assert.ok(exactOldExpanded.some((r) => r.company.companyNumber === 'U91543WB1991PTC100411'));

// 4. Typo / fuzzy matching
const typo1 = searchCompanies(index, 'Blupeek Chemiclas', noFilter);
assert.ok(typo1.length >= 1, 'Expected fuzzy results for "Blupeek Chemiclas"');
assert.ok(
  typo1.some((r) => r.company.name === 'Bluepeak Chemicals Private Limited'),
  'Expected Bluepeak Chemicals Private Limited for typo query'
);

const typo2 = searchCompanies(index, 'Vasundara Pakaging', noFilter);
assert.ok(typo2.length >= 1, 'Expected fuzzy results for "Vasundara Pakaging"');
assert.ok(
  typo2.some((r) => r.company.name.startsWith('Vasundhra Packaging')),
  'Expected Vasundhra Packaging for typo query'
);

const typoOld = searchCompanies(index, 'Harborly Electrcls', noFilter);
assert.ok(
  typoOld.some((r) => r.company.companyNumber === 'U16488TG1997PTC100685'),
  'Expected former-name fuzzy match for Harborly Electrcls'
);

// 5. Partial-name search
const partial = searchCompanies(index, 'Sahyadriya', noFilter);
assert.ok(partial.length > 5, 'Expected multiple matches for partial name Sahyadriya');
assert.ok(partial.every((r) => r.matchType !== 'all'));

// 6. State filtering
const kaOnly = searchCompanies(index, '', { state: 'Karnataka', status: '' });
assert.ok(kaOnly.length > 0 && kaOnly.length < 600);
assert.ok(kaOnly.every((r) => r.company.state === 'Karnataka'));

// 7. Status filtering
const strikeOffOnly = searchCompanies(index, '', { state: '', status: 'Strike Off' });
assert.ok(strikeOffOnly.length > 0 && strikeOffOnly.length < 600);
assert.ok(strikeOffOnly.every((r) => r.company.status === 'Strike Off'));

// 8. Search + State + Status combined
const combined = searchCompanies(index, 'Bluepeak', {
  state: 'Maharashtra',
  status: 'Active',
});
assert.ok(combined.length >= 1);
assert.ok(
  combined.every(
    (r) =>
      r.company.state === 'Maharashtra' &&
      r.company.status === 'Active' &&
      (r.company.name.includes('Bluepeak') || (r.company.oldName ?? '').includes('Bluepeak'))
  )
);

// 9. Clearing filters restores all 600
const resetAll = searchCompanies(index, '', noFilter);
assert.equal(resetAll.length, 600);

// 10. No-result state
const noRes = searchCompanies(index, 'xyznonexistentcompany99999', noFilter);
assert.equal(noRes.length, 0);

// 11. Duplicate/similar names remain distinguishable by company number and state
const dupes = searchCompanies(index, 'Kaveriya Foods Private Limited', noFilter).filter(
  (r) => r.matchType === 'exact_name'
);
assert.ok(dupes.length >= 2, 'Expected multiple companies with identical name');
const uniqueNumbers = new Set(dupes.map((r) => r.company.companyNumber));
assert.equal(uniqueNumbers.size, dupes.length, 'Each duplicate name must have unique CIN');

// Highlighting helper check
const ranges = getHighlightRanges('Quillon Agro India Private Limited', 'agro');
assert.deepEqual(ranges, [[8, 12]]);

// Edge-case CSV resilience check (missing old_name, quoted commas, extra whitespace)
const edgeCsv = `company_number,name,old_name,state,incorporated,status,paid_up_capital_inr
"U00001MH2020PTC000001","Alpha, Beta & Co. Pvt Ltd",,Maharashtra,2020-01-01,Active,
"00042","Leading Zero Corp",,Karnataka,2021-05-10,Active,100000
`;
const parsedEdge = parseCompaniesCsv(edgeCsv);
assert.equal(parsedEdge.length, 2);
assert.equal(parsedEdge[0].name, 'Alpha, Beta & Co. Pvt Ltd');
assert.equal(parsedEdge[0].oldName, null);
assert.equal(parsedEdge[0].paidUpCapitalInr, null);

// Leading-zero company numbers must be matched as strings, not numbers
const edgeIndex = buildSearchIndex(parsedEdge);
const leadingZeroExact = searchCompanies(edgeIndex, ' 00042 ', noFilter);
assert.equal(leadingZeroExact.length, 1);
assert.equal(leadingZeroExact[0].matchType, 'exact_number');
assert.equal(leadingZeroExact[0].company.companyNumber, '00042');

// Stripped leading zero should NOT be treated as exact match for "00042"
const strippedZero = searchCompanies(edgeIndex, '42', noFilter);
assert.equal(strippedZero.length, 1);
assert.equal(strippedZero[0].matchType, 'substring_number');

// Whitespace + hyphens + spaces in CIN queries
const spacedCin = searchCompanies(index, '  U63241-UP 2023-PTC-100000  ', noFilter);
assert.equal(spacedCin.length, 1);
assert.equal(spacedCin[0].matchType, 'exact_number');
assert.equal(spacedCin[0].company.companyNumber, 'U63241UP2023PTC100000');

// Non-existent CIN must NOT fall through to fuzzy company-name matching
const fakeCin = searchCompanies(index, 'U99999XX2099PTC999999', noFilter);
assert.equal(fakeCin.length, 0, 'Unmatched CIN must not fuzzy-match company names');

// Partial numeric CIN suffix matches cleanly
const cinSuffix = searchCompanies(index, '100411', noFilter);
assert.equal(cinSuffix.length, 1);
assert.equal(cinSuffix[0].matchType, 'substring_number');
assert.equal(cinSuffix[0].company.companyNumber, 'U91543WB1991PTC100411');

// CIN + State + Status combined filters
const cinFilteredHit = searchCompanies(index, 'U91543WB1991PTC100411', {
  state: 'West Bengal',
  status: 'Active',
});
assert.equal(cinFilteredHit.length, 1);

const cinFilteredMiss = searchCompanies(index, 'U91543WB1991PTC100411', {
  state: 'Karnataka',
  status: 'Active',
});
assert.equal(cinFilteredMiss.length, 0);

// Highlighting formatted company number
const cinRanges = getHighlightRanges('U63241UP2023PTC100000', 'U63241-UP-2023');
assert.deepEqual(cinRanges, [[0, 12]]);

// Exhaustive check: every single one of the 600 companies is searchable by exact CIN with no duplicates
const seenCins = new Set<string>();
for (const company of companies) {
  assert.ok(!seenCins.has(company.companyNumber), `Duplicate CIN: ${company.companyNumber}`);
  seenCins.add(company.companyNumber);
  const res = searchCompanies(index, company.companyNumber, noFilter);
  assert.equal(res.length, 1, `Expected 1 exact match for ${company.companyNumber}`);
  assert.equal(res[0].matchType, 'exact_number');
  assert.equal(res[0].company.companyNumber, company.companyNumber);
}

// Exhaustive check: all 90 former names return their corresponding company
const withOldNames = companies.filter((c) => Boolean(c.oldName));
assert.equal(withOldNames.length, 90);
for (const company of withOldNames) {
  const res = searchCompanies(index, company.oldName as string, noFilter);
  assert.ok(
    res.some((r) => r.company.companyNumber === company.companyNumber),
    `Former name "${company.oldName}" failed to match ${company.companyNumber}`
  );
}

// Whitespace-only query behaves like empty query (returns all 600)
const whitespaceOnly = searchCompanies(index, '    ', noFilter);
assert.equal(whitespaceOnly.length, 600);

// Invalid punctuation-only query behaves cleanly
const punctOnly = searchCompanies(index, '---', noFilter);
assert.equal(punctOnly.length, 600);

// Very short numeric query returns empty rather than noisy dump of all records
const singleDigit = searchCompanies(index, '1', noFilter);
assert.equal(singleDigit.length, 0);

// Random invalid string returns zero results
const randomStr = searchCompanies(index, 'zzzzqqqqxxxjjj', noFilter);
assert.equal(randomStr.length, 0);

// Zero duplicate results for broad partial search
const broadSearch = searchCompanies(index, 'Private', noFilter);
const broadUnique = new Set(broadSearch.map((r) => r.company.companyNumber));
assert.equal(broadUnique.size, broadSearch.length);

// Exact count check: State + Status partition sums to 600
let totalPartition = 0;
for (const state of options.states) {
  for (const status of options.statuses) {
    totalPartition += searchCompanies(index, '', { state, status }).length;
  }
}
assert.equal(totalPartition, 600, 'State x Status counts must sum to 600');

console.log('ALL QA CHECKS PASSED:', {
  totalCompanies: companies.length,
  states: options.states.length,
  statuses: options.statuses.length,
  withOldName: companies.filter((c) => c.oldName).length,
  exactNumMatches: exactNum.length,
  exactOldMatches: exactOld.length,
  fuzzyMatchesSample: typo1.length,
  duplicateNameCount: dupes.length,
  combinedMatches: combined.length,
});
