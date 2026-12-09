import { useMemo, useState, type ReactNode } from "react";
import {
  countLootGroups,
  defaultVisiblePoiCategories,
  lootGroupDefinitions,
  nearestExtracts,
  poiCategoryGroups,
  searchPois,
} from "../poi";
import type { LootGroupId, MapDefinition, MapPoiBundle, PlayerFix, PoiCategory, RaidExtractState } from "../types";
import { LootGroupGlyph, PoiGlyph, UiIcon, type UiIconName } from "./Icons";

interface IntelDrawerProps {
  definition: MapDefinition;
  bundle: MapPoiBundle | null;
  loading: boolean;
  error: string | null;
  open: boolean;
  visible: Set<PoiCategory>;
  visibleLootGroups: ReadonlySet<LootGroupId>;
  fix: PlayerFix | null;
  raidExtracts?: RaidExtractState | null;
  showQuestMarkers: boolean;
  activeQuestCount: number;
  onOpenChange: (open: boolean) => void;
  onToggle: (category: PoiCategory) => void;
  onToggleLootGroup: (group: LootGroupId) => void;
  onToggleQuestMarkers: () => void;
  onHideAll: () => void;
  onSetVisible: (categories: PoiCategory[]) => void;
  onFocusPoi: (id: string) => void;
  tab?: string;
  onTabChange?: (tab: string) => void;
  extraTabs?: IntelDrawerExtraTab[];
}

// Additional rail tabs rendered below Intel; each owns a full drawer body.
export interface IntelDrawerExtraTab {
  id: string;
  label: string;
  icon: UiIconName;
  kicker: string;
  title: string;
  // Lower-case noun used in accessible names, e.g. "active quests" -> "Open active quests".
  accessibleName: string;
  badge?: number;
  content: ReactNode;
}

export function IntelDrawer({
  definition,
  bundle,
  loading,
  error,
  open,
  visible,
  visibleLootGroups,
  fix,
  raidExtracts = null,
  showQuestMarkers,
  activeQuestCount,
  onOpenChange,
  onToggle,
  onToggleLootGroup,
  onToggleQuestMarkers,
  onHideAll,
  onSetVisible,
  onFocusPoi,
  tab = "intel",
  onTabChange,
  extraTabs = [],
}: IntelDrawerProps) {
  const activeExtra = extraTabs.find((candidate) => candidate.id === tab) ?? null;
  const showingIntel = activeExtra === null;
  const selectTab = (next: string) => {
    const current = activeExtra?.id ?? "intel";
    if (open && next === current) {
      onOpenChange(false);
      return;
    }
    onTabChange?.(next);
    if (!open) onOpenChange(true);
  };
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchPois(bundle?.pois ?? [], query), [bundle, query]);
  const lootCounts = useMemo(() => countLootGroups(bundle?.pois ?? []), [bundle]);
  const nearest = useMemo(
    () =>
      fix && bundle
        ? nearestExtracts(
            bundle.pois,
            fix.position,
            3,
            raidExtracts?.status === "recognized" ? new Set(raidExtracts.activeExtractIds) : undefined,
          )
        : [],
    [bundle, fix, raidExtracts],
  );

  return (
    <aside className={open ? "intel-shell open" : "intel-shell"} aria-label="Map intelligence">
      <nav className="intel-rail" aria-label="Map tools">
        <button
          className={open && showingIntel ? "rail-button active" : "rail-button"}
          onClick={() => selectTab("intel")}
          aria-label={open && showingIntel ? "Close map legend" : "Open map legend"}
          title="Map intelligence"
        >
          <UiIcon name="layers" />
          <span>Intel</span>
        </button>
        {extraTabs.map((extra) => {
          const active = open && activeExtra?.id === extra.id;
          const badge = extra.badge ?? 0;
          return (
            <button
              key={extra.id}
              className={active ? "rail-button active" : "rail-button"}
              onClick={() => selectTab(extra.id)}
              aria-label={`${active ? "Close" : "Open"} ${extra.accessibleName}`}
              title={extra.title}
            >
              <span className="rail-icon-badge">
                <UiIcon name={extra.icon} />
                {badge > 0 && <b>{badge > 99 ? "99+" : badge}</b>}
              </span>
              <span>{extra.label}</span>
            </button>
          );
        })}
      </nav>

      {open && activeExtra && (
        <div className="intel-drawer">
          <header className="drawer-header">
            <div>
              <span className="kicker">{activeExtra.kicker}</span>
              <h2>{activeExtra.title}</h2>
            </div>
            <button
              className="bare-icon"
              onClick={() => onOpenChange(false)}
              aria-label={`Close ${activeExtra.accessibleName}`}
            >
              <UiIcon name="close" />
            </button>
          </header>
          {activeExtra.content}
        </div>
      )}

      {open && showingIntel && (
        <div className="intel-drawer">
          <header className="drawer-header">
            <div>
              <span className="kicker">MAP INTELLIGENCE</span>
              <h2>Legend</h2>
            </div>
            <button className="bare-icon" onClick={() => onOpenChange(false)} aria-label="Close map legend">
              <UiIcon name="close" />
            </button>
          </header>

          <label className="intel-search">
            <UiIcon name="search" size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find an extract or location"
            />
          </label>

          {query.trim() && (
            <section className="search-results" aria-label="Search results">
              {results.length ? (
                results.map((poi) => (
                  <button key={poi.id} onClick={() => onFocusPoi(poi.id)}>
                    <PoiGlyph category={poi.category} size={15} />
                    <span>
                      {poi.name}
                      <small>{poi.category.replaceAll("-", " ")}</small>
                    </span>
                  </button>
                ))
              ) : (
                <p>No matching map locations</p>
              )}
            </section>
          )}

          {!query.trim() && fix && nearest.length > 0 && (
            <section className="nearest-section">
              <div className="drawer-section-title">
                <span>
                  {raidExtracts?.status === "recognized" ? "Nearest active extracts" : "Nearest possible extracts"}
                </span>
                <small>Direct distance</small>
              </div>
              {nearest.map(({ poi, distance }, index) => (
                <button className="nearest-row" key={poi.id} onClick={() => onFocusPoi(poi.id)}>
                  <b>{String(index + 1).padStart(2, "0")}</b>
                  <span>
                    {poi.name}
                    <small>{poi.category.replace("extract-", "").toUpperCase()}</small>
                  </span>
                  <strong>{Math.round(distance)} m</strong>
                </button>
              ))}
            </section>
          )}

          {!query.trim() && (
            <section
              className={raidExtracts?.status === "recognized" ? "raid-intel recognized" : "raid-intel"}
              aria-live="polite"
            >
              <div className="drawer-section-title">
                <span>Raid availability</span>
                <small>
                  {raidExtracts?.status === "recognized"
                    ? `${Math.round(raidExtracts.confidence * 100)}% confidence`
                    : "Unknown"}
                </small>
              </div>
              {raidExtracts?.status === "recognized" ? (
                <>
                  <strong>{raidExtracts.message}</strong>
                  <p>{raidExtracts.recognizedNames.join(" · ")}</p>
                </>
              ) : (
                <>
                  <strong>Active exits not confirmed</strong>
                  <p>Press O in raid, keep the extraction panel visible, then take a screenshot.</p>
                </>
              )}
            </section>
          )}

          <div className="legend-actions">
            <button onClick={() => onSetVisible(defaultVisiblePoiCategories)}>Recommended</button>
            <button onClick={onHideAll}>Hide all</button>
          </div>

          <div className="legend-groups">
            {poiCategoryGroups.map((group) => {
              const available = group.categories.filter((category) => (definition.poiCounts[category.id] ?? 0) > 0);
              if (!available.length && group.id !== "utility") return null;
              return (
                <section className="legend-group" key={group.id}>
                  <h3>{group.name}</h3>
                  {group.id === "utility" && (
                    <button
                      className={showQuestMarkers ? "legend-row quest-objective enabled" : "legend-row quest-objective"}
                      onClick={onToggleQuestMarkers}
                      aria-pressed={showQuestMarkers}
                    >
                      <span className="legend-symbol">
                        <PoiGlyph category="quest-objective" />
                      </span>
                      <span>Quest markers</span>
                      <b>{activeQuestCount}</b>
                      <i aria-hidden="true" />
                    </button>
                  )}
                  {available.map((category) => (
                    <div
                      className={category.id === "loot" ? "legend-category-with-children" : undefined}
                      key={category.id}
                    >
                      <button
                        className={
                          visible.has(category.id) ? `legend-row ${category.id} enabled` : `legend-row ${category.id}`
                        }
                        aria-pressed={visible.has(category.id)}
                        onClick={() => onToggle(category.id)}
                      >
                        <span className="legend-symbol">
                          <PoiGlyph category={category.id} />
                        </span>
                        <span>{category.name}</span>
                        <b>{definition.poiCounts[category.id]}</b>
                        <i aria-hidden="true" />
                      </button>
                      {category.id === "loot" && (
                        <div className="loot-filter-grid" aria-label="Loot container categories">
                          {lootGroupDefinitions.map((lootGroup) => {
                            const count = lootCounts.get(lootGroup.id) ?? 0;
                            if (!count) return null;
                            const enabled = visible.has("loot") && visibleLootGroups.has(lootGroup.id);
                            return (
                              <button
                                className={
                                  enabled ? `loot-filter ${lootGroup.id} enabled` : `loot-filter ${lootGroup.id}`
                                }
                                key={lootGroup.id}
                                aria-pressed={enabled}
                                onClick={() => onToggleLootGroup(lootGroup.id)}
                              >
                                <span className="loot-filter-symbol">
                                  <LootGroupGlyph group={lootGroup.id} />
                                </span>
                                <span>{lootGroup.name}</span>
                                <b>{count}</b>
                                <i aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>

          {loading && <p className="drawer-message">Loading bundled map intelligence…</p>}
          {error && <p className="drawer-message error">{error}</p>}
          {!loading && !error && bundle && bundle.pois.length === 0 && (
            <p className="drawer-message">No intelligence is currently available for this map.</p>
          )}
          <footer className="intel-note">
            Locations are possible static points. Raid availability is not guaranteed.
          </footer>
        </div>
      )}
    </aside>
  );
}
