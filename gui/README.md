# OpenTax 1040 Web GUI

A zero-dependency local web application wrapping the `opentax` CLI for the full IRS Form 1040 workflow.

## Features

- **Returns Dashboard**: Create, open, and delete 2025/2024 Form 1040 (or Form 4868) returns stored in `.state/returns/`.
- **Step 1 — Filing & Profile (`general`)**: Filing status (`single`, `mfj`, `mfs`, `hoh`, `qss`), taxpayer & spouse info, mailing address, digital assets & signature PIN, dependents manager, and direct deposit bank info.
- **Step 2 — Income**: Curated IRS-box editors for W-2 (including Box 12 & Box 14), 1099-INT, 1099-DIV, 1099-NEC, 1099-B, 1099-R, 1099-G, 1099-K, 1099-MISC, SSA-1099, W-2G, and Schedule C.
- **Step 3 — Deductions, Credits & All OpenTax Forms**: Curated forms for Schedule A, 1098, 1098-E, Form 8863, 1095-A, Form 2441, Form 8889 (HSA), IRA Deduction, Form 1040-ES, Educator Expenses, Form 5695, and Form 8936, plus a searchable schema-driven form builder (`Guided Fields`, `All Schema Fields`, `Raw JSON`) for all OpenTax input nodes.
- **Step 4 — Live Form 1040 Review**: Persistent summary sidebar and full Form 1040 line-by-line calculation table.
- **Step 5 — Validate, Attach & Export**: MeF business rule validation (`return validate`), supporting PDF attachments (`return attach`), inline Form 1040 PDF preview & download (`--draft` / final), MeF XML, and MeF submission ZIP exports.

## Running Locally

Requires **Node.js >= 20** (no `npm install` needed) and either:
- `opentax` installed on your `PATH` (via `install.sh`), **or**
- a compiled `./opentax` or `./bin/opentax` binary in the repo root, **or**
- `bun` installed (automatically falls back to `bun cli/main.ts` from the repo root), **or**
- `OPENTAX_BIN=/path/to/opentax`.

```sh
cd gui
node server.js
```

Then open **http://127.0.0.1:3456** in your browser.
