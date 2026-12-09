import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { emittedRulePasses } from "../../../../../../core/test-utils/emitted-rule.ts";
import { F8960_RULES } from "./f8960.ts";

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
