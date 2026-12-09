import { z } from "zod";
import type { QuestGameMode } from "./types";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const label = z.string().trim().min(1).max(300);
const amount = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
const dimension = z.number().int().min(1).max(64);
const timestamp = z
  .string()
  .max(48)
  .refine((s) => Number.isFinite(Date.parse(s)));
const marketItem = z.object({
  id,
  name: label,
  shortName: label,
  slots: z.number().int().min(1).max(4096),
  restricted: z.boolean(),
  last: amount.nullable(),
  average: amount.nullable(),
  observed: timestamp.nullable(),
  trader: z.object({ name: label, price: amount }).nullable(),
});
const snapshot = z.object({
  mode: z.enum(["regular", "pve", "pvp-season"]),
  fetched: z.number().int().positive(),
  items: z.array(marketItem).min(1).max(15000),
});
export type MarketSnapshot = z.infer<typeof snapshot>;
export type MarketItem = z.infer<typeof marketItem>;
const row = z.object({
  id,
  name: label,
  shortName: label,
  normalizedName: label,
  width: dimension,
  height: dimension,
  lastLowPrice: amount.nullish(),
  avg24hPrice: amount.nullish(),
  lastScan: timestamp.nullish(),
  types: z.array(z.string().max(50)).max(100),
  sellToTrader: z.array(z.object({ trader: id, priceRUB: amount })).max(100),
});
const dictionary = z.object({ data: z.record(z.string(), z.unknown()) });
export function normalizeMarket(
  mode: QuestGameMode,
  feed: unknown,
  translations: unknown,
  traders: unknown,
): MarketSnapshot {
  const { data } = z
    .object({
      data: z.object({ items: z.record(z.string(), z.unknown()), fleaMarket: z.object({ enabled: z.boolean() }) }),
    })
    .parse(feed);
  const names = dictionary.parse(translations).data;
  const vendors = new Map<string, string>();
  const vendorSchema = z.object({ normalizedName: label });
  for (const [key, value] of Object.entries(dictionary.parse(traders).data)) {
    const vendor = vendorSchema.safeParse(value).data;
    if (vendor && id.safeParse(key).success) vendors.set(key, vendor.normalizedName);
  }
  const translate = (key: string, fallback: string) => label.safeParse(names[key]).data ?? fallback;
  const entries = Object.entries(data.items);
  if (entries.length > 15000) throw new Error("Item catalog too large");
  const items: MarketItem[] = [];
  for (const [key, input] of entries) {
    const value = row.safeParse(input).data;
    if (!value || value.id !== key) continue;
    const name = translate(value.name, value.normalizedName.replaceAll("-", " "));
    let trader: MarketItem["trader"] = null;
    for (const offer of value.sellToTrader) {
      if (!offer.priceRUB || (trader && trader.price >= offer.priceRUB)) continue;
      const vendor = vendors.get(offer.trader);
      if (vendor) trader = { name: vendor, price: offer.priceRUB };
    }
    const restricted = !data.fleaMarket.enabled || value.types.includes("noFlea");
    items.push({
      id: key,
      name,
      shortName: translate(value.shortName, name),
      slots: value.width * value.height,
      restricted,
      last: restricted ? null : value.lastLowPrice || null,
      average: restricted ? null : value.avg24hPrice || null,
      observed: value.lastScan ?? null,
      trader,
    });
  }
  return snapshot.parse({ mode, fetched: Date.now(), items });
}

export function searchMarket(items: MarketItem[], query: string) {
  const term = query.trim().toLowerCase();
  const rank = (i: MarketItem) =>
    [i.name, i.shortName].some((n) => n.toLowerCase() === term)
      ? 0
      : [i.name, i.shortName].some((n) => n.toLowerCase().startsWith(term))
        ? 1
        : 2;
  return items
    .filter((i) => i.name.toLowerCase().includes(term) || i.shortName.toLowerCase().includes(term))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .slice(0, 60);
}

const ttl = 15 * 60 * 1000;
const memory = new Map<QuestGameMode, MarketSnapshot>();
export const marketFileLimits = { items: 40_000_000, items_en: 16_000_000, traders: 2_000_000, traders_en: 2_000_000 };

export async function readMarketJson(response: Response, limit: number): Promise<unknown> {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit)
    throw new Error("Market feed unavailable");
  const reader = response.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("Market feed too large");
      }
      parts.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(await new Blob(parts).text());
}
export async function loadMarket(mode: QuestGameMode): Promise<{ data: MarketSnapshot; offline: boolean }> {
  async function load() {
    const key = new URL("/market-cache/" + mode, location.href).href;
    const cache = await window.caches?.open("raid-signal-market-v1").catch(() => undefined);
    let previous = memory.get(mode);
    if (!previous || Date.now() - previous.fetched >= ttl) {
      try {
        const response = await cache?.match(key);
        if (response) {
          const stored = snapshot.parse(await readMarketJson(response, 12_000_000));
          if (stored.mode === mode && stored.fetched <= Date.now() && (!previous || stored.fetched > previous.fetched))
            previous = stored;
        }
      } catch {
        /* An unreadable cache entry is replaced by the next successful refresh. */
      }
    }
    if (previous && previous.fetched <= Date.now() && Date.now() - previous.fetched < ttl)
      return { data: previous, offline: false };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const get = async (path: keyof typeof marketFileLimits) =>
        readMarketJson(
          await fetch("https://json.tarkov.dev/" + mode + "/" + path, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            signal: controller.signal,
          }),
          marketFileLimits[path],
        );
      const [items, names, traders] = await Promise.all([get("items"), get("items_en"), get("traders")]);
      const data = normalizeMarket(mode, items, names, traders);
      memory.set(mode, data);
      await cache?.put(key, new Response(JSON.stringify(data))).catch(() => undefined);
      return { data, offline: false };
    } catch (error) {
      if (previous) return { data: previous, offline: true };
      throw error;
    } finally {
      clearTimeout(timeout);
      controller.abort();
    }
  }
  return navigator.locks ? navigator.locks.request("raid-signal-market-" + mode, load) : load();
}
