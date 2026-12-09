import { z } from "zod";

// Public market data from tarkov.dev's static JSON exports (the same files tarkov.dev's own site
// loads). Nothing here reads the game: prices are community-collected flea and trader values
// downloaded on explicit user opt-in.

export type PriceGameMode = "regular" | "pve";

export const PRICE_DATA_URL = "https://json.tarkov.dev";
export const PRICE_DATA_FILES = ["items", "items_en", "traders", "traders_en"] as const;
export const PRICE_REFRESH_MS = 10 * 60_000;
export const MAX_PRICE_ITEMS = 20_000;
const FLEA_VENDOR = "flea-market";

export interface PriceOffer {
  vendor: string;
  vendorId: string;
  price: number;
  currency: string;
  priceRUB: number;
}

export interface PriceItem {
  id: string;
  name: string;
  shortName: string;
  width: number;
  height: number;
  basePrice: number;
  avg24hPrice: number | null;
  lastLowPrice: number | null;
  low24hPrice: number | null;
  changeLast48hPercent: number | null;
  iconLink: string | null;
  link: string | null;
  updated: string | null;
  sellFor: PriceOffer[];
}

export interface PriceSnapshot {
  gameMode: PriceGameMode;
  fetchedAt: number;
  items: PriceItem[];
}

const record = z.record(z.string(), z.unknown());
const exportItem = z.object({
  name: z.string().max(200),
  shortName: z.string().max(200).nullable().optional(),
  types: z.array(z.string()).max(64).optional(),
  lastLowPrice: z.number().nullable().optional(),
  sellToTrader: z
    .array(z.object({ trader: z.string().max(64) }).passthrough())
    .max(32)
    .optional(),
});
const exportTrader = z.object({ name: z.string().max(200), normalizedName: z.string().min(1).max(64) });

function titleCase(value: string) {
  return value.replace(
    /(^|[-\s])([a-z])/g,
    (_match, gap: string, letter: string) => `${gap === "-" ? " " : gap}${letter.toUpperCase()}`,
  );
}

// Converts tarkov.dev's static exports into the API item shape that parsePriceResponse validates.
// Names are translation keys ("<id> Name") resolved through the *_en files; the flea sell value is
// the last lowest offer, exactly as tarkov.dev presents it.
export function priceResponseFromExports(
  itemsFile: unknown,
  itemNamesFile: unknown,
  tradersFile: unknown,
  traderNamesFile: unknown,
) {
  const items = z.object({ data: z.object({ items: record }) }).safeParse(itemsFile);
  if (!items.success) throw new Error("tarkov.dev returned an unexpected price response");
  const strings = (file: unknown) => {
    const parsed = z.object({ data: z.record(z.string(), z.string()) }).safeParse(file);
    return parsed.success ? parsed.data.data : {};
  };
  const itemNames = strings(itemNamesFile);
  const traderNames = strings(traderNamesFile);
  const traders = new Map<string, { name: string; normalizedName: string }>();
  const traderData = z.object({ data: record }).safeParse(tradersFile);
  for (const [id, candidate] of Object.entries(traderData.success ? traderData.data.data : {})) {
    const trader = exportTrader.safeParse(candidate);
    if (!trader.success) continue;
    const name = traderNames[trader.data.name] ?? titleCase(trader.data.normalizedName);
    traders.set(id, { name, normalizedName: trader.data.normalizedName });
  }

  const converted: unknown[] = [];
  for (const candidate of Object.values(items.data.data.items).slice(0, MAX_PRICE_ITEMS)) {
    const item = exportItem.safeParse(candidate);
    if (!item.success) continue;
    const { name, shortName, types = [], lastLowPrice, sellToTrader = [] } = item.data;
    const sellFor: unknown[] = [];
    if (lastLowPrice && lastLowPrice > 0 && !types.includes("noFlea")) {
      sellFor.push({
        vendor: { name: "Flea Market", normalizedName: FLEA_VENDOR },
        price: lastLowPrice,
        currency: "RUB",
        priceRUB: lastLowPrice,
      });
    }
    for (const offer of sellToTrader) {
      const trader = traders.get(offer.trader);
      if (trader) sellFor.push({ ...offer, vendor: trader });
    }
    converted.push({
      ...(candidate as object),
      name: itemNames[name] ?? name,
      shortName: shortName ? (itemNames[shortName] ?? shortName) : null,
      sellFor,
    });
  }
  return { data: { items: converted } };
}

const price = z.number().int().nonnegative().max(1_000_000_000);
const optionalPrice = price.nullable().optional();
const text = (max: number) => z.string().min(1).max(max);

const rawItem = z.object({
  id: z.string().regex(/^[a-z0-9]{1,64}$/i),
  name: text(200),
  shortName: z.string().max(80).nullable().optional(),
  width: z.number().int().min(1).max(20),
  height: z.number().int().min(1).max(20),
  basePrice: price,
  avg24hPrice: optionalPrice,
  lastLowPrice: optionalPrice,
  low24hPrice: optionalPrice,
  changeLast48hPercent: z.number().finite().nullable().optional(),
  iconLink: z.string().max(500).nullable().optional(),
  link: z.string().max(500).nullable().optional(),
  updated: z.string().max(64).nullable().optional(),
  sellFor: z
    .array(
      z.object({
        vendor: z.object({ name: text(64), normalizedName: text(64) }),
        price: optionalPrice,
        currency: z.string().max(8).nullable().optional(),
        priceRUB: optionalPrice,
      }),
    )
    .max(32)
    .nullable()
    .optional(),
});

const storedItem = z.object({
  id: z.string().regex(/^[a-z0-9]{1,64}$/i),
  name: text(200),
  shortName: text(200),
  width: z.number().int().min(1).max(20),
  height: z.number().int().min(1).max(20),
  basePrice: price,
  avg24hPrice: price.nullable(),
  lastLowPrice: price.nullable(),
  low24hPrice: price.nullable(),
  changeLast48hPercent: z.number().finite().nullable(),
  iconLink: z.string().max(500).nullable(),
  link: z.string().max(500).nullable(),
  updated: z.string().max(64).nullable(),
  sellFor: z
    .array(
      z.object({
        vendor: text(64),
        vendorId: text(64),
        price,
        currency: z.string().min(1).max(8),
        priceRUB: price,
      }),
    )
    .max(32),
});

function safeUrl(value: string | null | undefined, prefix: string) {
  return value && value.startsWith(prefix) && !/[\s"'<>]/.test(value) ? value : null;
}

// Each item is validated on its own so one malformed upstream record cannot hide the rest.
export function parsePriceResponse(payload: unknown): PriceItem[] {
  const envelope = z
    .object({ data: z.object({ items: z.array(z.unknown()).max(MAX_PRICE_ITEMS) }) })
    .safeParse(payload);
  if (!envelope.success) throw new Error("tarkov.dev returned an unexpected price response");
  const items: PriceItem[] = [];
  for (const candidate of envelope.data.data.items) {
    const parsed = rawItem.safeParse(candidate);
    if (!parsed.success) continue;
    const item = parsed.data;
    items.push({
      id: item.id,
      name: item.name,
      shortName: item.shortName || item.name,
      width: item.width,
      height: item.height,
      basePrice: item.basePrice,
      avg24hPrice: item.avg24hPrice ?? null,
      lastLowPrice: item.lastLowPrice ?? null,
      low24hPrice: item.low24hPrice ?? null,
      changeLast48hPercent: item.changeLast48hPercent ?? null,
      iconLink: safeUrl(item.iconLink, "https://assets.tarkov.dev/"),
      link: safeUrl(item.link, "https://tarkov.dev/item/"),
      updated: item.updated ?? null,
      sellFor: (item.sellFor ?? [])
        .filter((offer) => offer.price != null && offer.priceRUB != null && offer.priceRUB > 0)
        .map((offer) => ({
          vendor: offer.vendor.name,
          vendorId: offer.vendor.normalizedName,
          price: offer.price ?? 0,
          currency: offer.currency || "RUB",
          priceRUB: offer.priceRUB ?? 0,
        }))
        .sort((left, right) => right.priceRUB - left.priceRUB),
    });
  }
  return items;
}

export function parsePriceSnapshot(value: unknown): PriceSnapshot | null {
  const parsed = z
    .object({
      gameMode: z.enum(["regular", "pve"]),
      fetchedAt: z.number().int().positive(),
      items: z.array(z.unknown()).max(MAX_PRICE_ITEMS),
    })
    .safeParse(value);
  if (!parsed.success) return null;
  // Cached items are stored in their normalized form; validate each one again on load.
  const items: PriceItem[] = [];
  for (const candidate of parsed.data.items) {
    const item = storedItem.safeParse(candidate);
    if (!item.success) continue;
    items.push({
      ...item.data,
      iconLink: safeUrl(item.data.iconLink, "https://assets.tarkov.dev/"),
      link: safeUrl(item.data.link, "https://tarkov.dev/item/"),
    });
  }
  return { gameMode: parsed.data.gameMode, fetchedAt: parsed.data.fetchedAt, items };
}

export function fleaOffer(item: PriceItem) {
  return item.sellFor.find((offer) => offer.vendorId === FLEA_VENDOR) ?? null;
}

export function bestTraderOffer(item: PriceItem) {
  return item.sellFor.find((offer) => offer.vendorId !== FLEA_VENDOR) ?? null;
}

// The single figure shown in the result list: the highest sell value, flea or trader.
export function bestSellOffer(item: PriceItem) {
  return item.sellFor[0] ?? null;
}

export function pricePerSlot(item: PriceItem, rubles: number) {
  return Math.round(rubles / (item.width * item.height));
}

export function normalizeSearchText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface PriceSearchEntry {
  item: PriceItem;
  name: string;
  shortName: string;
  words: string[];
}

export function buildPriceIndex(items: PriceItem[]): PriceSearchEntry[] {
  return items.map((item) => {
    const name = normalizeSearchText(item.name);
    const shortName = normalizeSearchText(item.shortName);
    return { item, name, shortName, words: [...new Set(`${name} ${shortName}`.split(" ").filter(Boolean))] };
  });
}

function scoreEntry(entry: PriceSearchEntry, query: string, tokens: string[]) {
  if (entry.shortName === query) return 1000;
  if (entry.name === query) return 950;
  if (entry.shortName.startsWith(query)) return 800;
  if (entry.name.startsWith(query)) return 700;
  const allPrefixes = tokens.every((token) => entry.words.some((word) => word.startsWith(token)));
  if (allPrefixes) return 500;
  const haystack = `${entry.name} ${entry.shortName}`;
  if (tokens.every((token) => token.length >= 2 && haystack.includes(token))) return 300;
  return 0;
}

export function searchPrices(index: PriceSearchEntry[], rawQuery: string, limit = 40): PriceItem[] {
  const query = normalizeSearchText(rawQuery);
  if (!query) return [];
  const tokens = query.split(" ");
  const scored: Array<{ entry: PriceSearchEntry; score: number }> = [];
  for (const entry of index) {
    const score = scoreEntry(entry, query, tokens);
    if (score > 0) scored.push({ entry, score });
  }
  return scored
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.entry.name.length - right.entry.name.length ||
        left.entry.name.localeCompare(right.entry.name),
    )
    .slice(0, limit)
    .map(({ entry }) => entry.item);
}

const currencySymbols: Record<string, string> = { RUB: "₽", USD: "$", EUR: "€" };

export function formatPrice(value: number, currency = "RUB") {
  const symbol = currencySymbols[currency] ?? `${currency} `;
  const amount = Math.round(value).toLocaleString("en-US");
  return currency === "RUB" ? `${amount} ${symbol}` : `${symbol}${amount}`;
}

export function formatAge(fetchedAt: number, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - fetchedAt) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}
