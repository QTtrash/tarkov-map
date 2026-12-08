import { useEffect, useMemo, useRef, useState } from "react";
import { loadMarket, searchMarket, type MarketSnapshot } from "../market";
import type { QuestGameMode } from "../types";
import { Dialog } from "./Dialog";
import { UiIcon } from "./Icons";

export interface ItemLookup {
  mode: QuestGameMode;
  itemId?: string;
}
const roubles = (value: number | null | undefined) => (value ? Math.round(value).toLocaleString() + " ₽" : "No quote");
export function ItemPrices({ initial, onClose }: { initial: ItemLookup; onClose: () => void }) {
  const [mode, setMode] = useState(initial.mode);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(initial.itemId);
  const [result, setResult] = useState<{ data: MarketSnapshot; offline: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    search.current?.focus();
  }, []);
  useEffect(() => {
    let active = true;
    setError(false);
    setResult(null);
    void loadMarket(mode)
      .then((next) => {
        if (active) setResult(next);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [mode, retry]);
  const data = result?.data.mode === mode ? result.data : null;
  const matches = useMemo(() => (data ? searchMarket(data.items, query) : []), [data, query]);
  const item = data?.items.find((i) => i.id === selected);
  return (
    <Dialog className="market-dialog" titleId="market-title" onClose={onClose}>
      <header>
        <h2 id="market-title">Item prices</h2>
        <button className="bare-icon" aria-label="Close item prices" onClick={onClose}>
          <UiIcon name="close" />
        </button>
      </header>
      <div ref={body} className="market-body">
        <div className="market-search">
          <input
            type="search"
            ref={search}
            aria-label="Search item names"
            placeholder="Search item name or short name"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(undefined);
            }}
          />
          <select aria-label="Market mode" value={mode} onChange={(e) => setMode(e.target.value as QuestGameMode)}>
            <option value="regular">PvP</option>
            <option value="pve">PvE</option>
            <option value="pvp-season">Seasonal</option>
          </select>
        </div>
        {error && (
          <p role="alert">
            Prices unavailable. <button onClick={() => setRetry((r) => r + 1)}>Retry</button>
          </p>
        )}
        {!data && !error && <p role="status">Loading prices…</p>}
        {data && (
          <>
            <p className="market-source">
              {result?.offline ? "Offline · cached" : "Tarkov.dev"} · Retrieved{" "}
              {new Date(data.fetched).toLocaleString()}
            </p>
            {selected && !item && <p role="status">This item has no entry in this market.</p>}
            {item && (
              <section className="market-quote" aria-label="Selected item">
                <h3>{item.name}</h3>
                <dl>
                  <dt>Latest flea price</dt>
                  <dd>{item.restricted ? "Flea restricted" : roubles(item.last)}</dd>
                  {!item.restricted && (
                    <>
                      <dt>24-hour average</dt>
                      <dd>{roubles(item.average)}</dd>
                      <dt>
                        Per slot · {item.slots} {item.slots === 1 ? "slot" : "slots"}
                      </dt>
                      <dd>{roubles(item.last && item.last / item.slots)}</dd>
                    </>
                  )}
                  <dt>Best trader offer</dt>
                  <dd>{item.trader ? roubles(item.trader.price) + " · " + item.trader.name : "No offer"}</dd>
                </dl>
                {item.last && item.observed && (
                  <small>Flea observation · {new Date(item.observed).toLocaleString()}</small>
                )}
              </section>
            )}
            {!matches.length && <p>No matching items.</p>}
            <div className="market-results">
              {matches.map((i) => (
                <button
                  key={i.id}
                  aria-pressed={i.id === selected}
                  onClick={() => {
                    setSelected(i.id);
                    body.current?.scrollTo({ top: 0 });
                  }}
                >
                  <span>{i.name}</span>
                  <b>{i.restricted ? "Restricted" : roubles(i.last)}</b>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
