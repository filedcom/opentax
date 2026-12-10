import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { emittedRulePasses } from "../../../../../../core/test-utils/emitted-rule.ts";
import { F8960_RULES } from "./f8960.ts";
import { buildExecutionPlan } from "../../../../../../core/runtime/planner.ts";
import { execute } from "../../../../../../core/runtime/executor.ts";
import { registry } from "../../../../2025/registry.ts";
import { buildMefXml } from "../../../../2025/mef/builder.ts";
import { buildPending } from "../../../../2025/mef/execution/pending.ts";
import { extractFilerIdentity } from "../../../../mef/filer.ts";

const form = (line16: number, line17: number | undefined) =>
  `<IRS8960 documentId="a"><SmllrIncmOrMAGILessThrshldAmt>${line16}</SmllrIncmOrMAGILessThrshldAmt>${
    line17 === undefined
      ? ""
      : `<IndivNetInvstIncomeTaxAmt>${line17}</IndivNetInvstIncomeTaxAmt>`
  }</IRS8960>`;
const passes = (documents: string) =>
  emittedRulePasses(F8960_RULES, "F8960-026", { documents });

// Form 8960 line 17 is line 16 x 3.8 percent, printed in whole dollars.
//   3,961 x 0.038 = 150.518, printed 151.
//   4,013 x 0.038 = 152.494, printed 152.
test("F8960-026 accepts line 17 as line 16 times 3.8 percent in whole dollars", () => {
  assertEquals(passes(form(3_961, 151)), true);
  assertEquals(passes(form(4_013, 152)), true);
  assertEquals(passes(form(100_000, 3_800)), true);
});

test("F8960-026 rejects a line 17 that is not line 16 times 3.8 percent", () => {
  assertEquals(passes(form(3_961, 149)), false);
  assertEquals(passes(form(3_961, 153)), false);
  assertEquals(passes(form(100_000, 3_700)), false);
});

test("F8960-026 reads line 17 from IndivNetInvstIncomeTaxAmt, so a missing line 17 fails", () => {
  assertEquals(passes(form(3_961, undefined)), false);
});

// Line 16 is filed in whole dollars, rounded from an amount that may have
// cents, so line 17 is 3.8 percent of some amount in [line 16 - 0.50,
// line 16 + 0.50), rounded. 100 x 3.8% = 3.80, and 99.50 to 100.50 give
// 3.781 to 3.819, so line 17 can only be 4. 14 gives 0.513 to 0.551, so
// line 17 can only be 1, and a missing line 17 counts as 0.
test("F8960-026 rejects a line 17 no amount near line 16 can give", () => {
  assertEquals(passes(form(100, 3)), false);
  assertEquals(passes(form(100, 5)), false);
  assertEquals(passes(form(100, 4)), true);
  assertEquals(passes(form(14, undefined)), false);
  assertEquals(passes(form(14, 0)), false);
  assertEquals(passes(form(14, 1)), true);
  // 4,012.50 to 4,013.50 give 152.475 to 152.513, so 152 or 153.
  assertEquals(passes(form(4_013, 153)), true);
  assertEquals(passes(form(4_013, 151)), false);
  assertEquals(passes(form(4_013, 154)), false);
  // Every amount that rounds to 382, from 381.50 through 382.49, gives a
  // tax from 14.497 (14.50 to the cent) to 14.535 (14.53), so line 17 is 15.
  assertEquals(passes(form(382, 14)), false);
  assertEquals(passes(form(382, 15)), true);
});

// A synthetic single filer with 250,000 of wages and taxable interest of
// 4,013.00 or 4,013.20, run through the calculator and the XML exporter.
// Line 16 is the interest. 4,013.00 x 3.8% = 152.494, filed as 152.
// 4,013.20 x 3.8% = 152.5016, filed as 153, while line 16 is filed as 4,013
// both times. Schedule 2 line 12 carries the same tax as line 17.
function exported(interest: number) {
  const inputs = {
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
      box1_wages: 250_000,
      box2_fed_withheld: 50_000,
      box3_ss_wages: 176_100,
      box4_ss_withheld: 10_918.2,
      box5_medicare_wages: 250_000,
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
    f1099int: [{
      recipient_tin: "111223333",
      payer_name: "Synthetic Bank",
      box1: interest,
    }],
    schedule_b_part_iii: {
      foreign_accounts_question: false,
      foreign_trust_question: false,
    },
  };
  const result = execute(buildExecutionPlan(registry), registry, inputs as never, {
    taxYear: 2025,
    formType: "f1040",
  });
  assertEquals(result.diagnostics, []);
  const pending = buildPending(result.pending);
  const xml = buildMefXml(
    pending as Parameters<typeof buildMefXml>[0],
    extractFilerIdentity(pending.f1040 as Record<string, unknown>)!,
  );
  const document = (root: string) =>
    xml.match(new RegExp(`<${root} [^>]*>[\\s\\S]*?</${root}>`))![0];
  const amount = (doc: string, element: string) =>
    Number(doc.match(new RegExp(`<${element}>([^<]*)<`))![1]);
  const f8960 = document("IRS8960");
  const schedule2 = document("IRS1040Schedule2");
  return {
    line16: amount(f8960, "SmllrIncmOrMAGILessThrshldAmt"),
    line17: amount(f8960, "IndivNetInvstIncomeTaxAmt"),
    schedule2Line12: amount(schedule2, "IndivNetInvstIncomeTaxAmt"),
    passes: passes(f8960),
  };
}

test("F8960-026 accepts a tax that reaches half a dollar only at the cent", () => {
  // 381.49 x 3.8% = 14.49662, figured to the cent as 14.50 and filed as 15.
  // Line 16 is filed as 381.
  assertEquals(exported(381.49), {
    line16: 381,
    line17: 15,
    schedule2Line12: 15,
    passes: true,
  });
});

test("F8960-026 accepts both returns the calculator files with line 16 of 4,013", () => {
  assertEquals(exported(4_013), {
    line16: 4_013,
    line17: 152,
    schedule2Line12: 152,
    passes: true,
  });
  assertEquals(exported(4_013.2), {
    line16: 4_013,
    line17: 153,
    schedule2Line12: 153,
    passes: true,
  });
});
