/**
 * MeF Business Rules: F8995A
 * Auto-generated from 1040_Business_Rules_2025v3.0.csv
 * 5 rules (1 implemented, 4 stubs)
 */

import type { RuleDef } from "../../../../../../core/validation/types.ts";
import { rule, all, any, decimalPlacesEq, eqStr, eqWholeDollarProduct, filingStatusIs, filingStatusNot, hasNonZero, hasValue, ifThen, notLtSum, } from "../../../../../../core/validation/mod.ts";

export const F8995A_RULES: readonly RuleDef[] = [
  rule(
    "F8995A-001",
    "reject",
    "incorrect_data",
    ifThen(hasNonZero("PhaseInPct"), decimalPlacesEq("PhaseInPct", 5)),
    "If Form 8995-A, 'PhaseInPct' has a non-zero value, then it must have exactly five decimal places.",
  ),
  rule(
    "F8995A-002",
    "reject",
    "incorrect_data",
    ifThen(hasNonZero("DPADSect199AgAllocAgricHortAmt"), notLtSum("TaxableIncomeBeforeQBIDedAmt", "DPADSect199AgAllocAgricHortAmt", "QBIDedBeforeDPADSect199AgAmt")),
    "If Form 8995-A, 'DPADSect199AgAllocAgricHortAmt' has a non-zero value, then it must not be greater than 'TaxableIncomeBeforeQBIDedAmt' minus (-) 'QBIDedBeforeDPADSect199AgAmt'.",
  ),
  rule(
    "F8995A-003",
    "reject",
    "math_error",
    // The rule text says line 31 is line 30 multiplied by 20 percent, and
    // applies only when line 31 is nonzero. It was implemented as line 31
    // equal to line 30, for any line 31 present. Line 31 is reported in whole
    // dollars, so it must equal the product rounded to the nearest dollar.
    ifThen(hasNonZero("REITPTPComponentAmt"), eqWholeDollarProduct("REITPTPComponentAmt", "TotQlfyREITDivPTPIncomeAmt", 0.2)),
    "If Form 8995-A, 'REITPTPComponentAmt' has a non-zero value, then it must be equal to 'TotQlfyREITDivPTPIncomeAmt' multiplied by 20% (0.20).",
  ),
  rule(
    "F8995A-004-05",
    "reject",
    "incorrect_data",
    ifThen(hasValue("8995A/FilingStatusThresholdCd"), any(all(filingStatusIs(2), eqStr("8995A/FilingStatusThresholdCd", "394600")), all(filingStatusNot(2), eqStr("8995A/FilingStatusThresholdCd", "197300")))),
    "If Form 8995-A, 'FilingStatusThresholdCd' has a value, then it must be one of the following based on the filing status of the return: (1) \"394600\", if married filing jointly or (2) \"197300\" for all other filing status.",
  ),
  rule(
    "F8995A-007",
    "reject",
    "incorrect_data",
    ifThen(hasValue("FilingStatusPhaseInRangeCd"), any(all(filingStatusIs(2), eqStr("FilingStatusPhaseInRangeCd", "100000")), all(filingStatusNot(2), eqStr("FilingStatusPhaseInRangeCd", "50000")))),
    "If Form 8995-A, 'FilingStatusPhaseInRangeCd' has a value, then it must be one of the following based on the filing status of the return: (1) \"100000\", if married filing jointly or (2) \"50000\" for all other filing status.",
  ),
];
