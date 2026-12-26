import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { emittedRulePasses } from "../../../../../../core/test-utils/emitted-rule.ts";
import { F8995A_RULES } from "./f8995a.ts";

const form = (line30: number, line31: number | undefined) =>
  `<IRS8995A documentId="a"><TotQlfyREITDivPTPIncomeAmt>${line30}</TotQlfyREITDivPTPIncomeAmt>${
    line31 === undefined
      ? ""
      : `<REITPTPComponentAmt>${line31}</REITPTPComponentAmt>`
  }</IRS8995A>`;
const passes = (documents: string) =>
  emittedRulePasses(F8995A_RULES, "F8995A-003", { documents });

// Form 8995-A (2025), Part IV, line 31: "Multiply line 30 by 20% (0.20)."
// Line 31 is reported in whole dollars, so the product is rounded to the
// nearest dollar: under 50 cents rounds down, 50 cents and up rounds up.
//   47 x 0.2 = 9.40, reported 9.   48 x 0.2 = 9.60, reported 10.
//   1,000 x 0.2 = 200.   1,025 x 0.2 = 205.
test("F8995A-003 accepts line 31 as line 30 times 20 percent in whole dollars", () => {
  assertEquals(passes(form(47, 9)), true);
  assertEquals(passes(form(48, 10)), true);
  assertEquals(passes(form(1_000, 200)), true);
  assertEquals(passes(form(1_025, 205)), true);
});

test("F8995A-003 rejects the adjacent wrong dollar in each direction", () => {
  // 9.40 rounds to 9, so 10 is wrong. 9.60 rounds to 10, so 9 is wrong.
  assertEquals(passes(form(47, 10)), false);
  assertEquals(passes(form(48, 9)), false);
  assertEquals(passes(form(1_000, 199)), false);
  assertEquals(passes(form(1_000, 201)), false);
});

test("F8995A-003 rejects a line 31 that is not 20 percent of line 30", () => {
  assertEquals(passes(form(47, 47)), false);
  assertEquals(passes(form(1_000, 1_000)), false);
  assertEquals(passes(form(1_000, 190)), false);
  assertEquals(passes(form(47, 11)), false);
});

test("F8995A-003 only applies when line 31 is nonzero", () => {
  // With 1,000 on line 30, the correct line 31 is 200. A blank line 31 and
  // an explicit 0 are both outside this rule, so it does not reject them.
  assertEquals(passes(form(1_000, undefined)), true);
  assertEquals(passes(form(1_000, 0)), true);
  assertEquals(passes(form(47, undefined)), true);
});
