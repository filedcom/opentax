import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { multipleScheduleCInputs } from "../../../../pdf/reviews/general/composed-returns/review-8995-multiple.fixture.ts";
import type { PdfReviewFixture } from "../../../../pdf/review-fixtures.ts";
import { f1040_2025 } from "../../../../index.ts";
import { normalizeAllPending } from "../../../../return-processing/pending.ts";
import { form8995 } from "../../../../mef/forms/deductions/business/f8995/f8995.ts";
import { form8995Pdf } from "../../../../pdf/forms/deductions/business/f8995/f8995.ts";
import { FilingStatus as SourceFilingStatus } from "../../../../../nodes/types.ts";
import { type FilerIdentity, FilingStatus } from "../../../../../mef/header.ts";

// i8995 (2025), Line 3: the prior-year Form 8995 line 16 carryforward. Line 16:
// line 2 combined with line 3; if zero or greater, enter -0-.
const filer: FilerIdentity = {
  primarySSN: "111223333",
  firstName: "Alex",
  lastName: "Example",
  firstNameWithInitial: "Alex",
  fullName: "Alex Example",
  nameLine1: "ALEX EXAMPLE",
  nameControl: "EXAM",
  address: { line1: "1 Example Way", city: "Austin", state: "TX", zip: "78701" },
  filingStatus: FilingStatus.Single,
};
const general = {
  filing_status: SourceFilingStatus.Single,
  taxpayer_first_name: "Alex",
  taxpayer_last_name: "Example",
  taxpayer_ssn: "111-22-3333",
  taxpayer_dob: "1985-06-15",
  address_line1: "1 Example Way",
  address_city: "Austin",
  address_state: "TX",
  address_zip: "78701",
  digital_assets: false,
  qbi_no_prior_loss_or_suspended_loss_confirmed: true,
  qbi_not_patron_of_specified_cooperative_confirmed: true,
};
const base = {
  id: "single-schedule-c",
  inputs: {
    general,
    schedule_c: [{
      business_reference: "synthetic-consulting-2025",
      line_a_principal_business: "Consulting",
      line_b_business_code: "541600",
      line_c_business_name: "Example Consulting",
      line_d_ein: "12-3456789",
      line_f_accounting_method: "cash",
      line_g_material_participation: true,
      line_i_made_1099_payments: false,
      qbi_no_other_adjustments_confirmed: true,
      line_1_gross_receipts: 80_000,
    }],
  },
  filer,
  expectedPdfForms: [],
  reviewFocus: [],
} as unknown as PdfReviewFixture;
const wageBase = {
  ...base,
  inputs: {
    general,
    w2: [{
      box1_wages: 50_000,
      box2_fed_withheld: 5_000,
      employee_ssn: "111-22-3333",
      employer_ein: "12-3456789",
      employer_name: "Example Employer",
      employer_address_line1: "10 Employer Road",
      employer_address_city: "Austin",
      employer_address_state: "TX",
      employer_address_zip: "78701",
      box12_entries: [],
    }],
  },
} as unknown as PdfReviewFixture;

function run(profits: number[], carryforward: number) {
  const result = f1040_2025.executeReturn({
    ...multipleScheduleCInputs(base, wageBase, profits, true),
    qbi_loss_carryforward: { qbi_loss_carryforward: carryforward },
  });
  return { result, pending: normalizeAllPending(result.pending) };
}

test("Schedule C net loss adds the prior-year line 3 loss and carries line 16 forward", async () => {
  const { result, pending } = run([-4_000], 3_000);
  assertEquals(result.diagnostics, []);
  const claim = pending.form8995;
  assertEquals(
    [claim.line2, claim.line3, claim.line4, claim.line15, claim.line16],
    [-4_000, -3_000, 0, 0, 7_000],
  );
  assertEquals(pending.f1040.line13_qbi_deduction ?? 0, 0);
  assertEquals(result.carryforwards?.qbi_loss_carryforward, 7_000);
  const xml = form8995.build(claim, { filer, pending });
  for (
    const expected of [
      "<TotQlfyBusinessIncomeOrLossAmt>-4000</TotQlfyBusinessIncomeOrLossAmt>",
      "<PYQlfyBusinessNetLossCfwdAmt>-3000</PYQlfyBusinessNetLossCfwdAmt>",
      "<TotQualifiedBusinessIncomeAmt>0</TotQualifiedBusinessIncomeAmt>",
      "<TotQlfyBusLossCarryforwardAmt>7000</TotQlfyBusLossCarryforwardAmt>",
    ]
  ) {
    if (!xml.includes(expected)) throw new Error(`missing ${expected}`);
  }
  assertEquals(form8995Pdf.projectFields!(claim, pending).line16, 7_000);
});

test("Schedule C profit is reduced by the prior-year line 3 loss", () => {
  const { result, pending } = run([10_000], 3_000);
  assertEquals(result.diagnostics, []);
  const claim = pending.form8995;
  const line2 = claim.line2 as number;
  assertEquals(claim.line3, -3_000);
  assertEquals(claim.line4, line2 - 3_000);
  assertEquals(claim.line5, Math.round((line2 - 3_000) * .2));
  assertEquals(claim.line16, 0);
  assertEquals(result.carryforwards?.qbi_loss_carryforward, undefined);
});

test("Form 8995 exporter rejects a line 3 that differs from the carryforward source", () => {
  const { pending } = run([-4_000], 3_000);
  const changed = structuredClone(pending);
  changed.form8995.line3 = -2_000;
  let threw = false;
  try {
    form8995.build(changed.form8995, { filer, pending: changed });
  } catch {
    threw = true;
  }
  assertEquals(threw, true);
});
