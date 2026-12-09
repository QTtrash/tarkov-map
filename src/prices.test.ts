import { describe, expect, it } from "vitest";
import {
  bestSellOffer,
  bestTraderOffer,
  buildPriceIndex,
  fleaOffer,
  formatAge,
  formatPrice,
  parsePriceResponse,
  parsePriceSnapshot,
  pricePerSlot,
  searchPrices,
} from "./prices";

const raw = (overrides: Record<string, unknown>) => ({
  id: "5af0454c86f7746bf20992e8",
  name: "Alkaline cleaner for heat exchangers",
  shortName: "Cleaner",
  width: 1,
  height: 2,
  basePrice: 16000,
  avg24hPrice: 30000,
  lastLowPrice: 28000,
  low24hPrice: 25000,
  changeLast48hPercent: -2.5,
  iconLink: "https://assets.tarkov.dev/5af0454c86f7746bf20992e8-icon.webp",
  link: "https://tarkov.dev/item/alkaline-cleaner",
  updated: "2026-12-07T10:00:00.000Z",
  sellFor: [
    { vendor: { name: "Therapist", normalizedName: "therapist" }, price: 10000, currency: "RUB", priceRUB: 10000 },
    { vendor: { name: "Flea Market", normalizedName: "flea-market" }, price: 28000, currency: "RUB", priceRUB: 28000 },
    { vendor: { name: "Peacekeeper", normalizedName: "peacekeeper" }, price: 70, currency: "USD", priceRUB: 9000 },
  ],
  ...overrides,
});

const response = {
  data: {
    items: [
      raw({}),
      raw({
        id: "5c0530ee86f774697952d952",
        name: "LEDX Skin Transilluminator",
        shortName: "LEDX",
        width: 1,
        height: 1,
        sellFor: [
          {
            vendor: { name: "Therapist", normalizedName: "therapist" },
            price: 500000,
            currency: "RUB",
            priceRUB: 500000,
          },
        ],
      }),
      raw({ id: "salewa1", name: "Salewa first aid kit", shortName: "Salewa", iconLink: "https://evil.example/x.png" }),
      { id: "broken", name: 42 },
      raw({ id: "bad size", width: 0 }),
    ],
  },
};

describe("price parsing", () => {
  it("keeps valid items, drops malformed ones, and sorts offers by ruble value", () => {
    const items = parsePriceResponse(response);
    expect(items.map((item) => item.shortName)).toEqual(["Cleaner", "LEDX", "Salewa"]);
    expect(items[0].sellFor.map((offer) => offer.vendorId)).toEqual(["flea-market", "therapist", "peacekeeper"]);
    expect(items[2]).not.toHaveProperty("iconLink");
  });

  it("rejects responses without an item list", () => {
    expect(() => parsePriceResponse({ errors: ["GraphQL server unavailable"] })).toThrow(/unexpected/);
  });

  it("round-trips a cached snapshot and rejects foreign data", () => {
    const items = parsePriceResponse(response);
    const snapshot = parsePriceSnapshot({ gameMode: "pve", fetchedAt: 1_000, items });
    expect(snapshot?.items).toEqual(items);
    expect(
      parsePriceSnapshot({ gameMode: "pve", fetchedAt: 1_000, items: [{ ...items[0], width: 99 }] })?.items,
    ).toEqual([]);
    expect(parsePriceSnapshot({ gameMode: "arena", fetchedAt: 1_000, items })).toBeNull();
    expect(parsePriceSnapshot("nope")).toBeNull();
  });
});

describe("price figures", () => {
  const [cleaner, ledx] = parsePriceResponse(response);

  it("separates flea and trader offers and computes value per slot", () => {
    expect(bestSellOffer(cleaner)?.vendorId).toBe("flea-market");
    expect(fleaOffer(cleaner)?.priceRUB).toBe(28000);
    expect(bestTraderOffer(cleaner)?.vendorId).toBe("therapist");
    expect(pricePerSlot(cleaner, 28000)).toBe(14000);
    expect(fleaOffer(ledx)).toBeNull();
    expect(bestSellOffer(ledx)?.vendor).toBe("Therapist");
  });

  it("formats rubles, foreign currency and ages", () => {
    expect(formatPrice(1234567)).toBe("1,234,567 ₽");
    expect(formatPrice(70, "USD")).toBe("$70");
    expect(formatAge(0, 30_000)).toBe("just now");
    expect(formatAge(0, 5 * 60_000)).toBe("5 min ago");
    expect(formatAge(0, 3 * 3_600_000)).toBe("3 h ago");
  });
});

describe("local price search", () => {
  const index = buildPriceIndex(parsePriceResponse(response));

  it("ranks exact short names first and matches word prefixes", () => {
    expect(searchPrices(index, "ledx").map((item) => item.shortName)).toEqual(["LEDX"]);
    expect(searchPrices(index, "first aid")[0].shortName).toBe("Salewa");
    expect(searchPrices(index, "alk heat")[0].shortName).toBe("Cleaner");
    expect(searchPrices(index, "SALEWA")[0].shortName).toBe("Salewa");
  });

  it("returns nothing for blank or unmatched queries and honours the limit", () => {
    expect(searchPrices(index, "   ")).toEqual([]);
    expect(searchPrices(index, "zzzz")).toEqual([]);
    expect(searchPrices(index, "a", 1)).toHaveLength(1);
  });
});
