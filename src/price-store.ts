import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { marketFileLimits, readMarketJson } from "./market";
import {
  PRICE_DATA_FILES,
  PRICE_DATA_URL,
  PRICE_REFRESH_MS,
  buildPriceIndex,
  parsePriceResponse,
  priceResponseFromExports,
  parsePriceSnapshot,
  type PriceGameMode,
  type PriceSearchEntry,
  type PriceSnapshot,
} from "./prices";

const CONSENT_KEY = "raid-signal-online-prices";
const DB_NAME = "raid-signal-prices";
const STORE = "snapshots";
const PRICE_RETRY_MS = 60_000;

export function hasPriceConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY) === "enabled";
  } catch {
    return false;
  }
}

export function setPriceConsent(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(CONSENT_KEY, "enabled");
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    // Storage can be unavailable; consent then lasts for this session only.
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onblocked = () => resolve(null);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function readCachedSnapshot(mode: PriceGameMode): Promise<PriceSnapshot | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(mode);
    request.onsuccess = () => {
      db.close();
      const snapshot = parsePriceSnapshot(request.result);
      resolve(snapshot?.gameMode === mode ? snapshot : null);
    };
    request.onerror = () => {
      db.close();
      resolve(null);
    };
  });
}

async function writeCachedSnapshot(snapshot: PriceSnapshot) {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(snapshot, snapshot.gameMode);
    transaction.oncomplete =
      transaction.onabort =
      transaction.onerror =
        () => {
          db.close();
          resolve();
        };
  });
}

async function downloadExport(
  mode: PriceGameMode,
  file: (typeof PRICE_DATA_FILES)[number],
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    // "no-cache" revalidates with the ETag, so unchanged files cost a 304 instead of a download.
    response = await fetch(`${PRICE_DATA_URL}/${mode}/${file}`, {
      cache: "no-cache",
      redirect: "error",
      headers: { Accept: "application/json" },
      referrerPolicy: "no-referrer",
      credentials: "omit",
      signal,
    });
  } catch (reason) {
    if (signal?.aborted) throw reason;
    // Outage responses may carry no CORS headers, so the webview reports them as a bare network
    // failure. Say what that means instead of "Failed to fetch".
    throw new Error("Can't reach tarkov.dev: the service is down or you are offline.", {
      cause: reason,
    });
  }
  if (!response.ok) throw new Error(`tarkov.dev is unavailable (HTTP ${response.status}).`);
  return readMarketJson(response, marketFileLimits[file]);
}

export async function downloadPrices(mode: PriceGameMode, signal?: AbortSignal): Promise<PriceSnapshot> {
  const deadline = AbortSignal.timeout(15_000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const [itemsFile, itemNames, traders, traderNames] = await Promise.all(
    PRICE_DATA_FILES.map((file) => downloadExport(mode, file, requestSignal)),
  );
  const items = parsePriceResponse(priceResponseFromExports(itemsFile, itemNames, traders, traderNames));
  if (!items.length) throw new Error("tarkov.dev returned no items.");
  return { gameMode: mode, fetchedAt: Date.now(), items };
}

// Process-wide memory cache so reopening the tab or switching modes back is instant.
const memory = new Map<PriceGameMode, { snapshot: PriceSnapshot; index: PriceSearchEntry[] }>();

export interface PriceDataState {
  snapshot: PriceSnapshot | null;
  index: PriceSearchEntry[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function usePriceData(mode: PriceGameMode, enabled: boolean): PriceDataState {
  const [entry, setEntry] = useState(() => memory.get(mode) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const forced = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let disposed = false;
    setError(null);
    setLoading(false);
    let retry: number | undefined;
    const accept = (snapshot: PriceSnapshot) => {
      const next = { snapshot, index: buildPriceIndex(snapshot.items) };
      memory.set(mode, next);
      if (!disposed) setEntry(next);
      return next;
    };

    const load = async () => {
      window.clearTimeout(retry);
      let current = memory.get(mode) ?? null;
      setEntry(current);
      if (!current) {
        const cached = await readCachedSnapshot(mode).catch(() => null);
        if (disposed) return;
        if (cached) current = accept(cached);
      }
      const stale = !current || Date.now() - current.snapshot.fetchedAt >= PRICE_REFRESH_MS;
      if (!stale && !forced.current) return;
      forced.current = false;
      setLoading(true);
      try {
        const fresh = await downloadPrices(mode, controller.signal);
        if (disposed) return;
        accept(fresh);
        setError(null);
        void writeCachedSnapshot(fresh).catch(() => undefined);
      } catch (reason) {
        if (!disposed && !controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "Prices could not be downloaded.");
          // Retry soon so prices appear by themselves once tarkov.dev is back.
          forced.current = true;
          retry = window.setTimeout(() => void load(), PRICE_RETRY_MS);
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(() => void load(), PRICE_REFRESH_MS);
    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(interval);
      window.clearTimeout(retry);
    };
  }, [enabled, mode, refreshToken]);

  const refresh = useCallback(() => {
    forced.current = true;
    setRefreshToken((value) => value + 1);
  }, []);

  return useMemo(
    () => ({
      snapshot: entry?.snapshot.gameMode === mode ? entry.snapshot : null,
      index: entry?.snapshot.gameMode === mode ? entry.index : [],
      loading,
      error,
      refresh,
    }),
    [entry, error, loading, mode, refresh],
  );
}
