import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { buildExecutionPlan } from "../../../../../../../core/runtime/planner.ts";
import { execute } from "../../../../../../../core/runtime/executor.ts";
import { registry } from "../../../../registry.ts";
import { buildMefXml } from "../../../../mef/builder.ts";
import { buildPending } from "../../../../mef/execution/pending.ts";
import { extractFilerIdentity } from "../../../../../mef/filer.ts";
import { normalizeAllPending } from "../../../../return-processing/pending.ts";
import { irs1040 as irs1040Mef } from "../../../../mef/forms/general/return-assembly/f1040.ts";

// A synthetic single filer with 250,000 of wages and three ordinary Forms
// 1099-INT. The interest is 0.02 + 54,302.46 + 0.02 = 54,302.50 in any order.
// Added in floating-point dollars, 0.02 + 54,302.46 + 0.02 is
// 54,302.49999999999, which files as 54,302, while 0.02 + 0.02 + 54,302.46
// is 54,302.5, which files as 54,303. Added exactly, both are 54,302.50, so
// Schedule B lines 1, 2 and 4, Form 1040 line 2b and Form 8960 line 16 are
// 54,303 (50 cents rounding up). With no adjustments, gross (line 1) and net
// (line 2) are the same.
// Form 8960: modified AGI is 304,302.50, so line 15 is 104,302.50 and line 16
// is the 54,302.50 of interest. Line 17 is 54,302.50 x 3.8% = 2,063.495,
// figured to the cent as 2,063.50 and filed as 2,064, as is Schedule 2
// line 12.
type Extra = {
  // Accrued interest paid on the payer at this index, a real Schedule B
  // adjustment that makes gross and net interest differ.
  readonly accruedAt?: number;
  readonly accrued?: number;
  readonly wages?: number;
};

function inputsFor(amounts: readonly number[], extra: Extra = {}) {
  return {
    general: {
      filing_status: "single",
      taxpayer_first_name: "Test",
      taxpayer_last_name: "Taxpayer",
      taxpayer_ssn: "111-22-3333",
      taxpayer_dob: "1985-06-15",
      digital_assets: false,
      address_line1: "1 Test Way",
      address_city: "Austin",
      address_state: "TX",
      address_zip: "78701",
    },
    w2: [{
      box1_wages: extra.wages ?? 250_000,
      box2_fed_withheld: 50_000,
      box3_ss_wages: 176_100,
      box4_ss_withheld: 10_918.2,
      box5_medicare_wages: extra.wages ?? 250_000,
      box6_medicare_withheld: 3_625,
      employer_ein: "12-3456789",
      employer_name: "ACME Corp",
      employee_ssn: "111-22-3333",
      employer_address_line1: "2 Payroll Road",
      employer_address_city: "Austin",
      employer_address_state: "TX",
      employer_address_zip: "78702",
      box12_entries: [],
    }],
    ...(amounts.length > 0
      ? {
        f1099int: amounts.map((box1, index) => ({
          recipient_tin: "111223333",
          payer_name: `Synthetic Bank ${index + 1}`,
          box1,
          ...(index === extra.accruedAt
            ? { accrued_interest_paid: extra.accrued }
            : {}),
        })),
      }
      : {}),
    schedule_b_part_iii: {
      foreign_accounts_question: false,
      foreign_trust_question: false,
    },
  };
}

function exported(amounts: readonly number[], extra: Extra = {}) {
  const result = execute(buildExecutionPlan(registry), registry, inputsFor(amounts, extra) as never, {
    taxYear: 2025,
    formType: "f1040",
  });
  assertEquals(result.diagnostics, []);
  const pending = buildPending(result.pending);
  const xml = buildMefXml(
    pending as Parameters<typeof buildMefXml>[0],
    extractFilerIdentity(pending.f1040 as Record<string, unknown>)!,
  );
  return { pending: result.pending as Record<string, Record<string, unknown>>, xml };
}

const amountIn = (xml: string, root: string, element: string) => {
  const document = xml.match(new RegExp(`<${root} [^>]*>[\\s\\S]*?</${root}>`))![0];
  return Number(document.match(new RegExp(`<${element}(?: [^>]*)?>([^<]*)<`))![1]);
};

test("Schedule B adds interest exactly, so the order of the payers does not change the return", () => {
  for (
    const order of [
      [0.02, 54_302.46, 0.02],
      [0.02, 0.02, 54_302.46],
      [54_302.46, 0.02, 0.02],
    ]
  ) {
    const { pending, xml } = exported(order);
    // The calculated total keeps the cents.
    assertEquals(pending.schedule_b.print_line4_total, 54_302.5);
    assertEquals(pending.f1040.line2b_taxable_interest, 54_302.5);
    assertEquals(pending.form8960.line16_taxable_base, 54_302.5);
    // The exported lines.
    assertEquals(
      [
        amountIn(xml, "IRS1040ScheduleB", "InterestSubtotalAmt"),
        amountIn(xml, "IRS1040ScheduleB", "TaxableInterestSubtotalAmt"),
        amountIn(xml, "IRS1040ScheduleB", "CalculatedTotalTaxableIntAmt"),
        amountIn(xml, "IRS1040", "TaxableInterestAmt"),
        amountIn(xml, "IRS8960", "SmllrIncmOrMAGILessThrshldAmt"),
        amountIn(xml, "IRS8960", "IndivNetInvstIncomeTaxAmt"),
        amountIn(xml, "IRS1040Schedule2", "IndivNetInvstIncomeTaxAmt"),
      ],
      [54_303, 54_303, 54_303, 54_303, 54_303, 2_064, 2_064],
    );
    // The payer rows stay in the order they were entered.
    const payers = [...xml.matchAll(/<InterestPayerName>\s*<BusinessNameLine1Txt>([^<]*)</g)]
      .map((match) => match[1]);
    const amounts = order.map((amount) => Math.round(amount));
    assertEquals(payers, ["Synthetic Bank 1", "Synthetic Bank 2", "Synthetic Bank 3"]);
    assertEquals(
      [...xml.matchAll(/<InterestAmt>(\d+)</g)].map((match) => Number(match[1])),
      amounts,
    );
  }
});

test("gross and net interest stay apart when a payer has a real adjustment", () => {
  // The same three payers, with 100.00 of accrued interest paid on the
  // 54,302.46 payer. Line 1 (gross) is 54,302.50 and files as 54,303. Lines
  // 2 and 4 (net) are 54,202.50 and file as 54,203.
  for (
    const order of [
      [0.02, 54_302.46, 0.02],
      [0.02, 0.02, 54_302.46],
    ]
  ) {
    const accruedAt = order.indexOf(54_302.46);
    const { pending, xml } = exported(order, { accruedAt, accrued: 100 });
    assertEquals(pending.schedule_b.interest_line1_subtotal, 54_302.5);
    assertEquals(pending.schedule_b.print_line4_total, 54_202.5);
    assertEquals(
      [
        amountIn(xml, "IRS1040ScheduleB", "InterestSubtotalAmt"),
        amountIn(xml, "IRS1040ScheduleB", "AccruedInterestAmt"),
        amountIn(xml, "IRS1040ScheduleB", "TaxableInterestSubtotalAmt"),
        amountIn(xml, "IRS1040ScheduleB", "CalculatedTotalTaxableIntAmt"),
        amountIn(xml, "IRS1040", "TaxableInterestAmt"),
      ],
      [54_303, 100, 54_203, 54_203, 54_203],
    );
  }
});

// Two payers. The first reports 2,508.93 of interest with 1,725.00 of
// accrued interest paid, so its net is 783.93. The second reports 1,016.57.
// Taxable interest is exactly 783.93 + 1,016.57 = 1,800.50, which files as
// 1,801 on Schedule B line 4, Form 1040 line 2b and Form 8960 line 16.
// Figured in floating-point dollars, 2,508.93 - 1,725.00 is
// 783.9299999999998, and the total falls to 1,800.4999999999998 (filed as
// 1,800).
test("a payer's net interest after an adjustment is exact before Schedule B adds it", () => {
  for (const adjustedFirst of [true, false]) {
    const order = adjustedFirst ? [2_508.93, 1_016.57] : [1_016.57, 2_508.93];
    const { pending, xml } = exported(order, {
      accruedAt: adjustedFirst ? 0 : 1,
      accrued: 1_725,
    });
    const details = pending.schedule_b.interest_detail as Array<
      { payer_name: string; gross: number; net: number }
    >;
    const adjusted = details.find((row) => row.gross === 2_508.93)!;
    assertEquals(adjusted.net, 783.93);
    assertEquals(pending.schedule_b.print_line4_total, 1_800.5);
    assertEquals(pending.f1040.line2b_taxable_interest, 1_800.5);
    assertEquals(
      [
        amountIn(xml, "IRS1040ScheduleB", "CalculatedTotalTaxableIntAmt"),
        amountIn(xml, "IRS1040", "TaxableInterestAmt"),
        amountIn(xml, "IRS8960", "SmllrIncmOrMAGILessThrshldAmt"),
      ],
      [1_801, 1_801, 1_801],
    );
    // The payer rows keep the order they were entered in.
    assertEquals(details.map((row) => row.gross), order);
  }
});

// Form 8912 adds the credit on a Build America Bond to taxable interest
// without a Form 1099-INT. Two synthetic issuers each pay 100.71 of interest
// at the 35% credit rate, so each adds 100.71 x 35% = 35.2485. Together that
// is 70.497, which files as 70 on Form 1040 line 2b. Rounding each issuer to
// the cent first would give 35.25 + 35.25 = 70.50, filed as 71. This test
// checks the calculation and the Form 1040 XML builder only. A separate
// existing check stops the full XML and PDF export for this return: with two
// or more taxable_interest_net sources, the shared pending normalization
// keeps only the last of their amounts, and the Schedule B reconciliation
// then refuses the unpaired payer names.
const babBond = (issuer: string, ein: string, cusip: string) => ({
  bond_type: "BAB",
  issue_date: "2010-01-01",
  issuer_name: issuer,
  issuer_city: "Austin",
  issuer_state: "TX",
  issuer_ein: ein,
  maturity_date: "2035-12-31",
  acquisition_date: "2024-01-01",
  purchase_accrued_interest: 0,
  sale_accrued_interest: 0,
  taxable_interest_reported_elsewhere: 0,
  line18_rows: [{
    cusip,
    interest_payable: 100.71,
    interest_payment_date: "2025-06-15",
    credit_rate: 0.35,
    allowance_dates: ["2025-06-15"],
  }],
  issuer_elected_direct_payment: false,
  is_pass_through_creb_credit: false,
});

test("Form 1040 XML builder: calculated interest keeps its fractions of a cent until the total is filed", () => {
  const result = execute(buildExecutionPlan(registry), registry, {
    ...inputsFor([], { wages: 60_000 }),
    f8912: [{
      reported_bonds: [],
      unreported_bonds: [
        babBond("Synthetic Water Authority", "123456789", "111111111"),
        babBond("Synthetic Transit District", "987654321", "222222222"),
      ],
      carryforwards: [],
    }],
  } as never, { taxYear: 2025, formType: "f1040" });
  assertEquals(result.diagnostics, []);
  const f1040 = result.pending.f1040 as Record<string, unknown>;
  // Each credit is calculated as 35.24849999999999 (100.71 x 35% in
  // floating point), and the two add up exactly to 70.49699999999998.
  assertEquals(
    Math.abs((f1040.line2b_taxable_interest as number) - 70.497) < 1e-9,
    true,
  );
  // Form 1040 line 2b as the XML exporter files it.
  const document = irs1040Mef.build(
    normalizeAllPending(result.pending).f1040 as never,
    { pending: buildPending(result.pending) } as never,
  );
  assertEquals(
    Number((Array.isArray(document) ? document.join("") : document)
      .match(/<TaxableInterestAmt>([^<]*)</)![1]),
    70,
  );
});

// One synthetic qualified energy conservation bond: 3,204.78 of outstanding
// principal at a 5.26% credit rate for one full quarter (25%), times the
// 70% factor for this bond type. Form 8912 adds the credit to taxable
// interest: 3,204.78 x 5.26% x 25% x 70% = 29.4999999 (to the precision the
// calculation carries), which files as 29. Rounding it to a fixed number of
// decimals first, such as millionths, gives 29.500000, which files as 30.
// This test checks the calculation and the Form 1040 XML builder only. A
// separate existing check stops the full XML and PDF export for this return
// ("Schedule 3 line 6k differs from retained Form 8912 credit").
const qecbBond = {
  bond_type: "QECB",
  issue_date: "2017-12-31",
  issuer_name: "Synthetic Energy Authority",
  issuer_city: "Austin",
  issuer_state: "TX",
  issuer_ein: "123456789",
  maturity_date: "2030-12-31",
  acquisition_date: "2024-01-01",
  purchase_accrued_interest: 0,
  sale_accrued_interest: 0,
  taxable_interest_reported_elsewhere: 0,
  line18_rows: [{
    cusip: "333333333",
    outstanding_principal: 3_204.78,
    credit_rate: 0.0526,
    allowance_dates: ["2025-03-15"],
  }],
  issuer_elected_direct_payment: false,
  is_pass_through_creb_credit: false,
};

test("Form 1040 XML builder: calculated interest just under half a dollar files down", () => {
  const result = execute(buildExecutionPlan(registry), registry, {
    ...inputsFor([], { wages: 60_000 }),
    f8912: [{ reported_bonds: [], unreported_bonds: [qecbBond], carryforwards: [] }],
  } as never, { taxYear: 2025, formType: "f1040" });
  assertEquals(result.diagnostics, []);
  const credit = 3_204.78 * 0.0526 * 0.25 * 0.7;
  const f1040 = result.pending.f1040 as Record<string, unknown>;
  // The calculated amount reaches line 2b unchanged.
  assertEquals(f1040.line2b_taxable_interest, credit);
  assertEquals((f1040.line2b_taxable_interest as number) < 29.5, true);
  const document = irs1040Mef.build(
    normalizeAllPending(result.pending).f1040 as never,
    { pending: buildPending(result.pending) } as never,
  );
  assertEquals(
    Number((Array.isArray(document) ? document.join("") : document)
      .match(/<TaxableInterestAmt>([^<]*)</)![1]),
    29,
  );
});
