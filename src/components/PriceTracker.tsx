import { openUrl } from "@tauri-apps/plugin-opener";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { isTauriRuntime } from "../locator";
import { hasPriceConsent, setPriceConsent, usePriceData } from "../price-store";
import {
  bestSellOffer,
  bestTraderOffer,
  fleaOffer,
  formatAge,
  formatPrice,
  pricePerSlot,
  searchPrices,
  type PriceGameMode,
  type PriceItem,
} from "../prices";
import { UiIcon } from "./Icons";

interface PriceTrackerProps {
  defaultMode: PriceGameMode;
}

function PriceDetails({ item }: { item: PriceItem }) {
  const flea = fleaOffer(item);
  const traders = item.sellFor.filter((offer) => offer.vendorId !== "flea-market");
  const change = item.changeLast48hPercent;
  const link = item.link;
  return (
    <div className="price-details">
      <dl>
        <div>
          <dt>Flea last low</dt>
          <dd>{item.lastLowPrice ? formatPrice(item.lastLowPrice) : "—"}</dd>
        </div>
        <div>
          <dt>Avg 24h</dt>
          <dd>{item.avg24hPrice ? formatPrice(item.avg24hPrice) : "—"}</dd>
        </div>
        <div>
          <dt>Low 24h</dt>
          <dd>{item.low24hPrice ? formatPrice(item.low24hPrice) : "—"}</dd>
        </div>
        <div>
          <dt>48h change</dt>
          <dd className={change == null ? "" : change >= 0 ? "up" : "down"}>
            {change == null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
          </dd>
        </div>
      </dl>
      {!flea && <p className="price-note">Not sellable on the flea market.</p>}
      <h4>Sell to traders</h4>
      {traders.length ? (
        <ul className="price-traders">
          {traders.map((offer) => (
            <li key={offer.vendorId}>
              <span>{offer.vendor}</span>
              <b>{formatPrice(offer.price, offer.currency)}</b>
              {offer.currency !== "RUB" && <small>{formatPrice(offer.priceRUB)}</small>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="price-note">No trader buys this item.</p>
      )}
      <p className="price-note">
        Size {item.width}×{item.height} · base {formatPrice(item.basePrice)}
        {item.updated && ` · data ${new Date(item.updated).toLocaleString()}`}
      </p>
      {link && (
        <a
          className="price-link"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          onClick={(event) => {
            if (!isTauriRuntime()) return;
            event.preventDefault();
            void openUrl(link).catch(() => undefined);
          }}
        >
          OPEN ON TARKOV.DEV ↗
        </a>
      )}
    </div>
  );
}

function PriceRow({ item, expanded, onToggle }: { item: PriceItem; expanded: boolean; onToggle: () => void }) {
  const best = bestSellOffer(item);
  const trader = bestTraderOffer(item);
  return (
    <li className={expanded ? "price-row expanded" : "price-row"}>
      <button className="price-row-main" onClick={onToggle} aria-expanded={expanded}>
        <span className="price-icon" aria-hidden="true">
          {item.iconLink && (
            <img src={item.iconLink} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          )}
        </span>
        <span className="price-name">
          <strong>{item.name}</strong>
          <small>
            {item.shortName} · {item.width}×{item.height}
            {trader && best?.vendorId === "flea-market" && ` · ${trader.vendor} ${formatPrice(trader.priceRUB)}`}
          </small>
        </span>
        <span className="price-value">
          {best ? (
            <>
              <b>{formatPrice(best.priceRUB)}</b>
              <small>
                {best.vendorId === "flea-market" ? "FLEA" : best.vendor.toUpperCase()} ·{" "}
                {formatPrice(pricePerSlot(item, best.priceRUB))}/slot
              </small>
            </>
          ) : (
            <small>NO BUYER</small>
          )}
        </span>
      </button>
      {expanded && <PriceDetails item={item} />}
    </li>
  );
}

export function PriceTracker({ defaultMode }: PriceTrackerProps) {
  const [consent, setConsent] = useState(hasPriceConsent);
  const [mode, setMode] = useState<PriceGameMode>(defaultMode);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query);
  const { snapshot, index, loading, error, refresh } = usePriceData(mode, consent);
  const results = useMemo(() => searchPrices(index, deferredQuery), [deferredQuery, index]);

  useEffect(() => setMode(defaultMode), [defaultMode]);
  useEffect(() => {
    if (consent) inputRef.current?.focus();
  }, [consent]);

  if (!consent) {
    return (
      <div className="price-tracker">
        <div className="price-consent">
          <strong>Online item prices</strong>
          <p>
            Downloads public flea-market and trader prices from tarkov.dev and searches them on this PC. Nothing is read
            from the game and nothing about you is sent beyond a normal web request.
          </p>
          <button
            className="primary"
            onClick={() => {
              setPriceConsent(true);
              setConsent(true);
            }}
          >
            ENABLE ONLINE PRICES
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="price-tracker">
      <label className="intel-search">
        <UiIcon name="search" size={16} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setExpanded(null);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") setQuery("");
            if (event.key === "Enter" && results[0]) setExpanded(results[0].id);
          }}
          placeholder="Item name, e.g. LEDX, Salewa, GPU"
          aria-label="Search item prices"
        />
      </label>

      <div className="price-toolbar">
        <div className="segmented" role="group" aria-label="Price game mode">
          {(["regular", "pve"] as const).map((value) => (
            <button key={value} className={mode === value ? "active" : ""} onClick={() => setMode(value)}>
              {value === "pve" ? "PVE" : "PVP"}
            </button>
          ))}
        </div>
        <span className="price-status" aria-live="polite">
          {loading
            ? "UPDATING…"
            : snapshot
              ? `${snapshot.items.length.toLocaleString("en-US")} ITEMS · ${formatAge(snapshot.fetchedAt).toUpperCase()}`
              : "NO DATA YET"}
        </span>
        <button className="bare-icon" onClick={refresh} disabled={loading} aria-label="Refresh prices" title="Refresh">
          ↻
        </button>
      </div>

      {error && (
        <p className="error-box">
          {error}
          {snapshot
            ? ` Showing saved prices from ${formatAge(snapshot.fetchedAt)}.`
            : " Retrying automatically every minute."}
        </p>
      )}

      {query.trim() ? (
        results.length ? (
          <ul className="price-results">
            {results.map((item) => (
              <PriceRow
                key={item.id}
                item={item}
                expanded={expanded === item.id}
                onToggle={() => setExpanded((current) => (current === item.id ? null : item.id))}
              />
            ))}
          </ul>
        ) : (
          snapshot && <p className="drawer-message">No item matches “{query.trim()}”.</p>
        )
      ) : (
        <p className="drawer-message">
          Type part of a name or short name. Results update as you type; prices refresh every 10 minutes while this tab
          is open.
        </p>
      )}

      <footer className="intel-note">
        Prices from tarkov.dev · {mode === "pve" ? "PvE" : "PvP"} market · values change constantly.{" "}
        <button
          className="link-button"
          onClick={() => {
            setPriceConsent(false);
            setConsent(false);
          }}
        >
          Disable online prices
        </button>
      </footer>
    </div>
  );
}
