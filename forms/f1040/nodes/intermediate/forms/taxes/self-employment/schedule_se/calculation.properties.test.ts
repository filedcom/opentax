import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import fc from "fast-check";
import { CONFIG_BY_YEAR } from "../../../../../config/index.ts";
import { NET_EARNINGS_MULTIPLIER, scheduleSELines } from "./calculation.ts";

// CI replays the same inputs on every run; local runs keep exploring.
if (process.env.CI) fc.configureGlobal({ seed: 20261203 });

const configs = fc.constantFrom(...Object.values(CONFIG_BY_YEAR));
// Random profits rarely land near the $400 floor or the wage base, so draw
// some there on purpose.
const profits = fc.oneof(
  fc.integer({ min: -50_000, max: 2_000_000 }),
  fc.integer({ min: 0, max: 1_000 }),
  fc.integer({ min: 150_000, max: 250_000 }),
);
const wages = fc.integer({ min: 0, max: 500_000 });

function lines(
  cfg: (typeof CONFIG_BY_YEAR)[number],
  profit: number,
  w2: number,
) {
  return scheduleSELines(
    { net_profit_schedule_c: profit, w2_ss_wages: w2 },
    cfg.ssWageBase,
    cfg,
  );
}

test("no self-employment tax under $400 of net earnings", () => {
  fc.assert(fc.property(configs, profits, wages, (cfg, profit, w2) => {
    const result = lines(cfg, profit, w2);
    assertEquals(result === undefined, profit * NET_EARNINGS_MULTIPLIER < 400);
  }));
});

test("the social security part never passes the wage base", () => {
  fc.assert(fc.property(configs, profits, wages, (cfg, profit, w2) => {
    const result = lines(cfg, profit, w2);
    if (!result) return;
    assert(result.line10 <= Math.round(Math.round(cfg.ssWageBase) * 0.124));
    assertEquals(result.line11, Math.round(Math.round(result.line6) * 0.029));
  }));
});

test("more W-2 wages never raise self-employment tax", () => {
  fc.assert(fc.property(configs, profits, wages, wages, (cfg, profit, w2, more) => {
    const before = lines(cfg, profit, w2);
    const after = lines(cfg, profit, w2 + more);
    if (!before || !after) return;
    assert(after.line12 <= before.line12);
  }));
});

test("self-employment tax never falls as profit rises", () => {
  fc.assert(fc.property(
    configs,
    profits,
    fc.integer({ min: 0, max: 500_000 }),
    wages,
    (cfg, profit, more, w2) => {
      const before = lines(cfg, profit, w2)?.line12 ?? 0;
      const after = lines(cfg, profit + more, w2)?.line12 ?? 0;
      assert(after >= before);
    },
  ));
});

test("the deduction is half the tax, to the dollar", () => {
  fc.assert(fc.property(configs, profits, wages, (cfg, profit, w2) => {
    const result = lines(cfg, profit, w2);
    if (!result) return;
    assert(result.line12 >= 0 && Math.abs(2 * result.line13 - result.line12) <= 1);
  }));
});
