import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getMapDefinition, maps } from "../data/maps";
import { getActiveFloor } from "../floor";
import {
  defaultSettings,
  getLocatorSnapshot,
  hideOverlay,
  loadSettings,
  overlayReady,
  setOverlayClickThrough,
  subscribeLocator,
  subscribeSquadPositions,
  subscribeQuestPois,
} from "../locator";
import { composePoiBundle, composeVisibleCategories } from "../map-overlays";
import { allLootGroupIds, defaultVisiblePoiCategories, loadPoiBundle } from "../poi";
import { accumulateRaidExtracts } from "../raid";
import type {
  LocatorSettings,
  MapAssetState,
  MapContext,
  MapPoiBundle,
  OcrTextCapture,
  PlayerFix,
  PoiCategory,
  QuestPoiSnapshot,
  RaidExtractState,
  SquadPosition,
} from "../types";
import { UiIcon } from "./Icons";
import { MapView } from "./MapView";
import { ItemPrices, type ItemLookup } from "./ItemPrices";

const noop = () => undefined;
const idleAsset: MapAssetState = { status: "idle", asset: null, message: null };

export function OverlayApp() {
  const [settings, setSettings] = useState<LocatorSettings>(defaultSettings);
  const [fix, setFix] = useState<PlayerFix | null>(null);
  const [squadPositions, setSquadPositions] = useState<SquadPosition[]>([]);
  const [questSnapshot, setQuestSnapshot] = useState<QuestPoiSnapshot | null>(null);
  const [context, setContext] = useState<MapContext>({ mapId: null, inRaid: false, source: "manual" });
  const [bundle, setBundle] = useState<MapPoiBundle | null>(null);
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [capture, setCapture] = useState<OcrTextCapture | null>(null);
  const [raidExtracts, setRaidExtracts] = useState<RaidExtractState | null>(null);
  const [assetState, setAssetState] = useState<MapAssetState>(idleAsset);
  const [retryKey, setRetryKey] = useState(0);
  const [market, setMarket] = useState<ItemLookup | null>(null);
  const [clickThroughCountdown, setClickThroughCountdown] = useState<number | null>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    let cleanupInvalidate: (() => void) | undefined;
    let cleanupSquad: (() => void) | undefined;
    let cleanupQuest: (() => void) | undefined;
    const applyContext = (next: MapContext) => {
      setContext(next);
      if (!next.inRaid) setRaidExtracts(null);
    };
    const initialize = async () => {
      cleanup = await subscribeLocator({
        onFix: setFix,
        onStatus: noop,
        onMapContext: applyContext,
        onClear: () => setFix(null),
        onOcrText: setCapture,
        onSettings: setSettings,
      });
      if (disposed) {
        cleanup();
        return;
      }
      cleanupInvalidate = await listen("overlay://invalidate-map", () => setRetryKey((current) => current + 1));
      if (disposed) {
        cleanupInvalidate();
        return;
      }
      // Subscribe before signalling readiness so the snapshot the main window sends cannot be missed.
      cleanupSquad = await subscribeSquadPositions(setSquadPositions);
      if (disposed) {
        cleanupSquad();
        return;
      }
      cleanupQuest = await subscribeQuestPois(setQuestSnapshot);
      if (disposed) {
        cleanupQuest();
        return;
      }
      const [loaded, snapshot] = await Promise.all([loadSettings(), getLocatorSnapshot()]);
      if (disposed) return;
      setSettings(loaded);
      setFix(snapshot.fix);
      applyContext(snapshot.mapContext);
      setCapture(snapshot.ocrText);
      await overlayReady();
    };
    void initialize().catch((error) => {
      if (!disposed) setBundleError(`Overlay initialization failed: ${String(error)}`);
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) void hideOverlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      disposed = true;
      window.removeEventListener("keydown", onKeyDown);
      cleanup?.();
      cleanupInvalidate?.();
      cleanupSquad?.();
      cleanupQuest?.();
    };
  }, []);

  useEffect(() => {
    if (clickThroughCountdown === null) return;
    if (clickThroughCountdown <= 0) {
      setClickThroughCountdown(null);
      void setOverlayClickThrough(true);
      return;
    }
    const timer = window.setTimeout(
      () => setClickThroughCountdown((current) => (current === null ? null : current - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [clickThroughCountdown]);

  const definition = getMapDefinition(context.mapId ?? settings.selectedMap) ?? maps[0];
  const floor = getActiveFloor(definition, fix?.position ?? null, "auto");
  useEffect(() => {
    const controller = new AbortController();
    setBundle(null);
    setBundleError(null);
    void loadPoiBundle(definition.poiPath, controller.signal)
      .then(setBundle)
      .catch((reason) => {
        if (!controller.signal.aborted) setBundleError(String(reason));
      });
    return () => controller.abort();
  }, [definition, retryKey]);
  useEffect(() => {
    if (capture && bundle)
      setRaidExtracts((previous) => accumulateRaidExtracts(previous, capture, definition.id, bundle.pois));
  }, [bundle, capture, definition.id]);
  // Discard a snapshot computed for a map the overlay is no longer showing. Filtering here rather
  // than in the listener keeps the comparison against the current render's map.
  const activeQuestPois = useMemo(
    () => (questSnapshot?.mapId === definition.id ? questSnapshot.pois : []),
    [questSnapshot, definition.id],
  );
  const renderedPoiBundle = useMemo<MapPoiBundle | null>(
    () => composePoiBundle(bundle, definition.id, activeQuestPois, null, [], settings.showQuestMarkers),
    [activeQuestPois, bundle, definition.id, settings.showQuestMarkers],
  );
  const visible = useMemo(
    () =>
      composeVisibleCategories(
        new Set(
          (settings.visibleMapLayers.length ? settings.visibleMapLayers : defaultVisiblePoiCategories) as PoiCategory[],
        ),
        definition.id,
        activeQuestPois,
        null,
        [],
        settings.showQuestMarkers,
      ),
    [activeQuestPois, definition.id, settings.showQuestMarkers, settings.visibleMapLayers],
  );
  // The reading is kept while the map changes, but only ever shown on the map it describes.
  const raidExtractsForMap = useMemo(
    () => (raidExtracts && raidExtracts.mapId === definition.id ? raidExtracts : null),
    [raidExtracts, definition.id],
  );
  const active = useMemo(() => new Set(raidExtractsForMap?.activeExtractIds ?? []), [raidExtractsForMap]);
  const visibleLootGroups = useMemo(
    () => new Set(settings.visibleLootGroups ?? allLootGroupIds),
    [settings.visibleLootGroups],
  );
  const onAssetStateChange = useCallback((next: MapAssetState) => setAssetState(next), []);
  const retry = () => {
    setAssetState(idleAsset);
    setRetryKey((current) => current + 1);
  };

  return (
    <main className="overlay-shell" style={{ opacity: settings.overlayOpacity }}>
      <header className="overlay-bar" data-tauri-drag-region>
        <div data-tauri-drag-region>
          <span>{definition.displayName}</span>
          <b>{fix ? "POSITION LIVE" : "AWAITING FIX"}</b>
        </div>
        <div>
          <button
            onClick={() => setClickThroughCountdown(3)}
            title="Enable click-through after a countdown; Ctrl+Shift+X restores interaction"
            aria-label="Enable click-through"
          >
            <UiIcon name="pin" size={15} />
          </button>
          <button
            aria-label="Item prices"
            title="Item prices"
            onClick={() => setMarket({ mode: questSnapshot?.gameMode ?? "regular" })}
          >
            <UiIcon name="search" size={15} />
          </button>
          <button onClick={() => void hideOverlay()} aria-label="Hide overlay">
            <UiIcon name="close" size={15} />
          </button>
        </div>
      </header>
      {market && <ItemPrices initial={market} onClose={() => setMarket(null)} />}
      <section className="overlay-map">
        <MapView
          key={`${definition.id}:${floor}:${retryKey}`}
          definition={definition}
          activeFloor={floor}
          fix={fix}
          follow
          poiBundle={renderedPoiBundle}
          visiblePoiCategories={visible}
          visibleLootGroups={visibleLootGroups}
          selectedPoiId={null}
          focusPoiId={null}
          questMode={questSnapshot?.gameMode ?? "regular"}
          onItemPrice={setMarket}
          activeExtractIds={active}
          squadPositions={squadPositions}
          onFollowChange={noop}
          onSelectPoi={noop}
          onAssetStateChange={onAssetStateChange}
        />
        {(assetState.status === "loading" || !bundle) && !bundleError && (
          <div className="overlay-state">
            <span className="spinner" />
            <strong>LOADING {definition.displayName.toUpperCase()}</strong>
          </div>
        )}
        {(assetState.status === "error" || bundleError) && (
          <div className="overlay-state error">
            <strong>MAP COULD NOT LOAD</strong>
            <small>{assetState.status === "error" ? assetState.message : bundleError}</small>
            <button onClick={retry}>RETRY</button>
          </div>
        )}
        {clickThroughCountdown !== null && (
          <div className="overlay-countdown">
            <strong>CLICK-THROUGH IN {clickThroughCountdown}</strong>
            <span>Ctrl+Shift+X always restores control</span>
            <button onClick={() => setClickThroughCountdown(null)}>CANCEL</button>
          </div>
        )}
        <div className="overlay-readout">
          <strong>
            {raidExtractsForMap?.status === "recognized"
              ? `${raidExtractsForMap.activeExtractIds.length} ACTIVE EXITS`
              : "EXITS UNKNOWN"}
          </strong>
          <span>{fix ? `${fix.position.x.toFixed(1)} / ${fix.position.z.toFixed(1)}` : "TAKE SCREENSHOT"}</span>
        </div>
      </section>
    </main>
  );
}
