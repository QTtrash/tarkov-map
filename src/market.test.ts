import { describe, it, expect } from "vitest";
import { normalizeMarket, searchMarket } from "./market";

const id = "a".repeat(24);
const trader = "b".repeat(24);
const item = {
  id,
  name: "name",
  shortName: "short",
  normalizedName: "bolts",
  width: 2,
  height: 1,
  lastLowPrice: 12000,
  avg24hPrice: 11000,
  lastScan: "2026-12-05T00:00:00Z",
  types: [],
  sellToTrader: [
    { trader, priceRUB: 2000 },
    { trader, priceRUB: 2400 },
  ],
};
function market(changes: Partial<typeof item> & { types?: string[] } = {}) {
  return normalizeMarket(
    "pve",
    { data: { items: { [id]: { ...item, ...changes } }, fleaMarket: { enabled: true } } },
    { data: { name: "Metal bolts", short: "BLT" } },
    { data: { [trader]: { normalizedName: "mechanic" } } },
  );
}
describe("market quotes", () => {
  it("uses the chosen mode, exact IDs, short names and rouble trader values", () => {
    const result = market();
    expect(result.mode).toBe("pve");
    expect(searchMarket(result.items, "blt")[0]).toMatchObject({
      id,
      name: "Metal bolts",
      slots: 2,
      last: 12000,
      average: 11000,
      trader: { name: "mechanic", price: 2400 },
    });
  });
  it("distinguishes flea restrictions and missing observations", () => {
    const data = { data: { items: { [id]: { ...item, types: ["noFlea"] } }, fleaMarket: { enabled: true } } };
    expect(normalizeMarket("regular", data, { data: {} }, { data: {} }).items[0]).toMatchObject({
      restricted: true,
      last: null,
      average: null,
    });
    expect(market({ lastLowPrice: 0, avg24hPrice: 0 }).items[0]).toMatchObject({
      restricted: false,
      last: null,
      average: null,
    });
    expect(() => market({ width: -1 })).toThrow();
  });
});
