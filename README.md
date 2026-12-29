# Company Search

A lightweight, client-side company search application built with **React**, **TypeScript**, and **Vite** for searching a dataset of 600 fictional Indian registered companies by current name, former name, or company number.

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node 26)
- npm 10+

### Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Available scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Type-check (`tsc -b`) and build the production bundle in `dist/`
- `npm run preview` — Preview the production build locally
- `npm run test` — Run automated QA checks against the full 600-row CSV (`scripts/verify-search.ts`)

## Project Structure

```text
src/
  data/companies.csv         # Supplied 600-record dataset
  types/company.ts           # TypeScript domain and search types
  utils/csvParser.ts         # Dependency-free RFC-4180 CSV parser
  utils/searchEngine.ts      # Normalization, indexing, ranking, fuzzy search, highlights
  components/
    CompanyCard.tsx          # Scannable result card with match badge & metadata
    EmptyState.tsx           # Friendly no-results view with suggestions & reset actions
    HighlightText.tsx        # Safe substring/token match highlighting (<mark>)
    StatusBadge.tsx          # Semantic status indicator pill
  App.tsx                    # Search UI, dynamic filters, keyboard shortcuts, pagination
  App.css                    # Light SaaS theme styles & responsive layout
  index.css                  # CSS variables and global resets
scripts/
  verify-search.ts           # QA assertions covering search ranking, typos, filters, CSV edge cases
```

## Search & Ranking Approach

Search runs entirely in the browser with zero external APIs or search libraries. The engine is decoupled from React inside `src/utils/searchEngine.ts`.

### Ranking priority

Results are scored in strict priority order, with ties broken alphabetically by current company name and then by company number:

1. **Exact company number match** (`1000`) — ignores case, spaces, and punctuation.
2. **Exact current company name match** (`900`) — supports normalized and canonicalized forms (e.g. `Pvt Ltd` matches `Private Limited`).
3. **Exact previous/former name match** (`800`).
4. **Prefix and partial substring matches** (`440–740`) — prioritizes company number prefix, current name prefix, former name prefix, company number substring, current name substring, former name substring, and multi-word out-of-order token matches.
5. **Fuzzy matching** (`150–380`) — handles spelling mistakes, missing/extra characters, and adjacent transpositions.

### How fuzzy search works

Fuzzy matching uses a bounded **Damerau-Levenshtein distance** (optimal string alignment variant), which counts insertions, deletions, substitutions, and adjacent character swaps (e.g. `Chemiclas` → `Chemicals`) as a single edit.

- Each query token is compared against company name and former name tokens.
- Length-aware thresholds prevent noisy short-word false positives:
  - 1–3 chars: exact or prefix only
  - 4–5 chars: max edit distance `1`
  - 6–11 chars: max edit distance `2`
  - 12+ chars: max edit distance `3`
- A full-phrase fallback also catches missing or merged spaces for longer queries.

### How previous company names are indexed

When the CSV loads, `buildSearchIndex` creates a pre-normalized in-memory index containing dedicated fields for each company's `old_name`:

- `oldNameNorm` (lowercased, punctuation stripped, whitespace collapsed)
- `oldNameCanonical` (legal suffix abbreviations normalized, e.g. `pvt` → `private`, `ltd` → `limited`)
- `oldNameTokens` (tokenized canonical words for multi-word and fuzzy matching)

Matches against `old_name` surface a **"Matched former name"** / **"Exact former name"** / **"Close former name"** indicator and highlight the matching text under **Formerly:**.

## CSV Assumptions & Handling

- **Columns**: `company_number`, `name`, `old_name`, `state`, `incorporated`, `status`, `paid_up_capital_inr`.
- Header-based column lookup is used so column reordering does not break parsing.
- Missing/empty optional values (such as `old_name`, which is blank for 510 of the 600 companies) are normalized to `null` and handled gracefully in both search and UI.
- Filter dropdowns for **State** and **Company Status** are populated dynamically from the loaded CSV rather than hardcoded.
- Identical company names exist in the dataset (e.g. across different states), so each card prominently shows the unique company number (`CIN`), state, and incorporation year to keep results distinguishable.

## Technology Choices

- **React 19 + TypeScript + Vite**: Fast, clean, type-safe frontend stack with minimal configuration.
- **No extra runtime dependencies**: The 600-row CSV is parsed with a ~90-line parser and indexed in memory in a few milliseconds, avoiding unnecessary libraries or backend infrastructure.
