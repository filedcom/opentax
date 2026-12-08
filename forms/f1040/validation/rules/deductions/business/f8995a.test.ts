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

// Line 31 is line 30 times 20 percent, printed in whole dollars.
//   47 x 0.2 = 9.4, printed 9.   48 x 0.2 = 9.6, printed 10.   1,000 x 0.2 = 200.
test("F8995A-003 accepts line 31 as line 30 times 20 percent in whole dollars", () => {
  assertEquals(passes(form(47, 9)), true);
  assertEquals(passes(form(48, 10)), true);
  assertEquals(passes(form(1_000, 200)), true);
  assertEquals(passes(form(1_025, 205)), true);
});

test("F8995A-003 rejects a line 31 that is not 20 percent of line 30", () => {
  assertEquals(passes(form(47, 47)), false);
  assertEquals(passes(form(1_000, 1_000)), false);
  assertEquals(passes(form(1_000, 190)), false);
  assertEquals(passes(form(47, 11)), false);
});

test("F8995A-003 only applies when line 31 has a value", () => {
  assertEquals(passes(form(47, undefined)), true);
});
