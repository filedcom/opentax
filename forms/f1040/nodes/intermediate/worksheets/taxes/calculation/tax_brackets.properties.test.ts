import { test } from "bun:test";
import { assert } from "@std/assert";
import fc from "fast-check";
import { CONFIG_BY_YEAR } from "../../../../config/index.ts";
import { FilingStatus } from "../../../../types.ts";
import { bracketsForStatus, taxFromBrackets } from "./tax_brackets.ts";

// CI replays the same inputs on every run; local runs keep exploring.
if (process.env.CI) fc.configureGlobal({ seed: 20261203 });

const years = fc.constantFrom(...Object.keys(CONFIG_BY_YEAR).map(Number));
const statuses = fc.constantFrom(...Object.values(FilingStatus));
const incomes = fc.double({ min: -1_000, max: 5_000_000, noNaN: true });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, a, b);

function brackets(year: number, status: FilingStatus) {
  return bracketsForStatus(status, CONFIG_BY_YEAR[year]!);
}

// Each slice of income taxed at its own rate, summed: the definition the
// bracket table's `base` column abbreviates.
function sliceByslice(income: number, year: number, status: FilingStatus) {
  return brackets(year, status).reduce(
    (tax, b) => tax + Math.max(0, Math.min(income, b.upTo) - b.over) * b.rate,
    0,
  );
}

test("tax matches each slice of income taxed at its own rate", () => {
  fc.assert(fc.property(years, statuses, incomes, (year, status, income) => {
    const tax = taxFromBrackets(income, brackets(year, status));
    const expected = sliceByslice(income, year, status);
    assert(near(tax, expected), `${year} ${status} ${income}: ${tax} vs ${expected}`);
  }));
});

test("tax is never negative and never falls as income rises", () => {
  fc.assert(fc.property(
    years,
    statuses,
    incomes,
    fc.double({ min: 0, max: 1_000_000, noNaN: true }),
    (year, status, income, more) => {
      const table = brackets(year, status);
      const before = taxFromBrackets(income, table);
      const after = taxFromBrackets(income + more, table);
      assert(before >= 0 && (after >= before || near(after, before)));
    },
  ));
});

test("an extra dollar is never taxed above the top rate", () => {
  fc.assert(fc.property(
    years,
    statuses,
    incomes,
    fc.double({ min: 0, max: 100_000, noNaN: true }),
    (year, status, income, more) => {
      const table = brackets(year, status);
      const top = Math.max(...table.map((b) => b.rate));
      const added = taxFromBrackets(income + more, table) -
        taxFromBrackets(income, table);
      assert(added <= more * top + 1e-6 * Math.max(1, income + more));
    },
  ));
});

test("tax is continuous where one bracket meets the next", () => {
  fc.assert(fc.property(years, statuses, (year, status) => {
    const table = brackets(year, status);
    for (const b of table.slice(1)) {
      const below = taxFromBrackets(b.over - 0.01, table);
      const at = taxFromBrackets(b.over, table);
      const above = taxFromBrackets(b.over + 0.01, table);
      assert(Math.abs(at - below) < 0.01 && Math.abs(above - at) < 0.01, `${year} ${status} at ${b.over}`);
    }
  }));
});
