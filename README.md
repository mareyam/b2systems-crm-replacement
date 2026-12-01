# Underwriting app

Next.js bank statement underwriting app, with Google Sheets as the database,
Google Drive for PDFs and the OpenAI or Claude API for extraction.

## Try it offline
    npm install
    npm run seed:local     # invented sample data in .local-data/
    npm run dev:local      # http://localhost:3000
    npm test

## Connect the real spreadsheet
1. Google Cloud: enable the Sheets API and Drive API.
2. Credentials, either
   - service account: share the spreadsheet (Editor) with its email, and use a Drive folder inside a
     **Shared Drive** with the account added (service accounts have no My Drive storage quota); or
   - OAuth client + refresh token for your own user (scopes `spreadsheets` and `drive`).
3. `cp .env.example .env.local` and fill it in, including `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`; choose with `EXTRACTION_PROVIDER`).
4. **Back up the spreadsheet** (File → Make a copy). Test against the copy first.
5. `npm run sheets:setup` previews changes; add `-- --apply` (or use Settings) to apply them.
   Setup only adds missing tabs and appends missing columns.
6. `npm run dev`
7. Upload a statement on a deal. Re-uploading an existing period must not add duplicate transactions.

## Test on a spreadsheet copy first
Set `GOOGLE_SPREADSHEET_ID` to the copy and `PROTECTED_SPREADSHEET_ID` to the original, then:

    npm run sheets:migrate-copy -- --target <copy id>            # preview
    npm run sheets:migrate-copy -- --target <copy id> --apply
    npm run test:live-copy -- --target <copy id>                 # writes labelled TEST records

## Data model
Records are linked by `merchant_id`, `deal_id`, `account_id` and `statement_id`; rows whose IDs
disagree are excluded and reported. Services depend on `lib/data/store.ts`, so another database can
replace `lib/google-sheets/repository.ts`. Pages still read whole tables, which will need paging or
filtered queries at scale.

## Lender criteria (`Lenders` tab)
One row per lender. Blank means no requirement. Numbers like `15000`, `$15,000`, `15k`.
`restricted_industries` and `allowed_states` are comma-separated. Anything unreadable is marked
for review. No criteria ship with the app.

## Limits
- Run **one server instance**. Sheets has no transactions; write locking is per process, and a
  simultaneous manual edit of the sheet can still race a write. Do not sort or delete rows while
  the app is writing.
- Google quotas (about 60 reads and 60 writes per minute per user) are retried with backoff.
- Sheets caps a workbook at 10 million cells and a cell at 50,000 characters (long evidence ID
  lists are truncated in the sheet; the app recomputes them live).
- Upload processing runs inside the request and can take minutes. Use a host without a short
  function timeout. PDFs up to 22 MB.
- Access control is a single Basic-auth password (required off localhost; use HTTPS). `changed_by`
  records that username, or "local operator".
- Classification rules, funding detection and risk thresholds are heuristics; review them.
