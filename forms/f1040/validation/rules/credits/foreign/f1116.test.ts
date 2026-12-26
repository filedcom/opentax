import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { emittedRulePasses } from "../../../../../../core/test-utils/emitted-rule.ts";
import { F1116_RULES } from "./f1116.ts";

const form = (id: string, body: string) => `<IRS1116 documentId="${id}">${body}</IRS1116>`;
const passes = (ruleNumber: string, documents: string) =>
  emittedRulePasses(F1116_RULES, ruleNumber, { documents });

test("F1116-002-01 allows one AMT Form 1116 per category", () => {
  const amt = (id: string, box: string) =>
    form(id, `<AlternativeMinimumTaxCd>AMT</AlternativeMinimumTaxCd><${box}>X</${box}>`);
  const general = "ForeignIncGeneralCategoryInd";
  const passive = "ForeignIncPassiveCategoryInd";
  assertEquals(passes("F1116-002-01", amt("A", general) + amt("B", passive)), true);
  assertEquals(passes("F1116-002-01", amt("A", general) + amt("B", general)), false);
  assertEquals(
    passes("F1116-002-01", amt("A", general) + form("B", `<${general}>X</${general}>`)),
    true,
  );
});

test("F1116-014-02 allows one Form 1116 with a line 35 credit", () => {
  const credit = (id: string, amount: number) =>
    form(id, `<ForeignIncPassiveCategoryInd>X</ForeignIncPassiveCategoryInd><ForeignTaxCreditAmt>${amount}</ForeignTaxCreditAmt>`);
  assertEquals(passes("F1116-014-02", credit("A", 100) + credit("B", 0)), true);
  assertEquals(passes("F1116-014-02", credit("A", 100) + credit("B", 50)), false);
});

test("F1116-006-01 compares line 33 with line 24 only when one Form 1116 is present", () => {
  const general = (id: string, line24: number, line33?: number) =>
    form(
      id,
      `<ForeignIncGeneralCategoryInd>X</ForeignIncGeneralCategoryInd><GrossForeignTaxCreditAmt>${line24}</GrossForeignTaxCreditAmt>` +
        (line33 === undefined
          ? ""
          : `<SmllrOfRtnTaxOrForeignTaxCrAmt>${line33}</SmllrOfRtnTaxOrForeignTaxCrAmt>`),
    );
  const passive = form(
    "B",
    "<ForeignIncPassiveCategoryInd>X</ForeignIncPassiveCategoryInd><GrossForeignTaxCreditAmt>25</GrossForeignTaxCreditAmt>",
  );
  const counted = (documents: string, count: number) =>
    emittedRulePasses(F1116_RULES, "F1116-006-01", {
      documents,
      forms: { form1116: count },
    });
  // One form: line 33 must equal its own line 24.
  assertEquals(counted(general("A", 400, 400), 1), true);
  assertEquals(counted(general("A", 400, 390), 1), false);
  // Two forms: line 33 is the smaller of line 20 and the line 32 total, so it
  // differs from the main form's own line 24 (Form 1116 instructions, Part IV).
  assertEquals(counted(general("A", 400, 425) + passive, 2), true);
});
