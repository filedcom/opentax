import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import fc from "fast-check";
import { CONFIG_BY_YEAR } from "../../../../../config/index.ts";
import { lookupEicFromParameters } from "./table.ts";

// CI replays the same inputs on every run; local runs keep exploring.
if (process.env.CI) fc.configureGlobal({ seed: 20261203 });

const BAND = 50;
const tables = fc.constantFrom(
  ...Object.values(CONFIG_BY_YEAR).map((cfg) => cfg.eitcByChildren),
);
const children = fc.integer({ min: 0, max: 5 });
const amounts = fc.integer({ min: -100, max: 80_000 });

function setup(table: (typeof CONFIG_BY_YEAR)[number]["eitcByChildren"], kids: number, joint: boolean) {
  const p = table[Math.min(kids, 3)]!;
  return {
    p,
    start: joint ? p.phaseoutStartMfj : p.phaseoutStart,
    end: joint ? p.phaseoutEndMfj : p.phaseoutEnd,
    credit: (amount: number) => lookupEicFromParameters(table, amount, kids, joint),
  };
}

test("the credit is between zero and the maximum, and zero outside the range", () => {
  fc.assert(fc.property(tables, children, fc.boolean(), amounts, (table, kids, joint, amount) => {
    const { p, end, credit } = setup(table, kids, joint);
    const c = credit(amount);
    assert(c >= 0 && c <= Math.ceil(p.maxCredit));
    if (amount < 1 || amount >= end) assertEquals(c, 0);
  }));
});

test("the credit never falls while it phases in", () => {
  fc.assert(fc.property(tables, children, fc.boolean(), amounts, amounts, (table, kids, joint, a, b) => {
    const { p, credit } = setup(table, kids, joint);
    const [low, high] = a < b ? [a, b] : [b, a];
    fc.pre(high < p.earnedIncomeAmount);
    assert(credit(low) <= credit(high));
  }));
});

test("the credit is the maximum across the plateau", () => {
  fc.assert(fc.property(tables, children, fc.boolean(), amounts, (table, kids, joint, amount) => {
    const { p, start, end, credit } = setup(table, kids, joint);
    const row = Math.floor(amount / BAND) * BAND;
    fc.pre(row + BAND > p.earnedIncomeAmount && row < start && row + BAND <= end);
    assertEquals(credit(amount), Math.round(p.maxCredit));
  }));
});

test("the credit never rises while it phases out", () => {
  fc.assert(fc.property(tables, children, fc.boolean(), amounts, amounts, (table, kids, joint, a, b) => {
    const { start, credit } = setup(table, kids, joint);
    const [low, high] = a < b ? [a, b] : [b, a];
    fc.pre(low >= start);
    assert(credit(low) >= credit(high));
  }));
});

test("the credit lasts until a row before the phaseout ends", () => {
  fc.assert(fc.property(tables, children, fc.boolean(), (table, kids, joint) => {
    const { end, credit } = setup(table, kids, joint);
    assert(credit(end - BAND) > 0, `${kids} children, joint ${joint}, end ${end}`);
  }));
});

test("a joint return never gets less credit than a single one", () => {
  fc.assert(fc.property(tables, children, amounts, (table, kids, amount) => {
    assert(
      lookupEicFromParameters(table, amount, kids, true) >=
        lookupEicFromParameters(table, amount, kids, false),
    );
  }));
});

test("every amount in a $50 row gets the same credit", () => {
  fc.assert(fc.property(
    tables,
    children,
    fc.boolean(),
    amounts,
    fc.integer({ min: 0, max: BAND - 1 }),
    (table, kids, joint, amount, offset) => {
      const { end, credit } = setup(table, kids, joint);
      const row = Math.floor(amount / BAND) * BAND;
      fc.pre(row >= 1 && row + BAND <= end);
      assertEquals(credit(row + offset), credit(amount));
    },
  ));
});
