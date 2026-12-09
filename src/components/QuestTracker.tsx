import { useState } from "react";
import { getMapDefinition } from "../data/maps";
import type { QuestGameMode, QuestObjectivePoi, QuestTrackerSnapshot, TrackedQuest } from "../types";

interface QuestTrackerProps {
  mapId: string;
  snapshot: QuestTrackerSnapshot | null;
  onFocusObjective: (mapId: string, poi: QuestObjectivePoi | null) => void;
  onOpenQuests: () => void;
}

const modeLabels: Record<QuestGameMode, string> = {
  regular: "PVP",
  pve: "PVE",
  "pvp-season": "SEASONAL",
};

function mapLabel(mapId: string) {
  return getMapDefinition(mapId)?.displayName ?? mapId.replaceAll("-", " ");
}

function QuestEntry({
  quest,
  collapsed,
  onToggle,
  onFocusObjective,
}: {
  quest: TrackedQuest;
  collapsed: boolean;
  onToggle: () => void;
  onFocusObjective: QuestTrackerProps["onFocusObjective"];
}) {
  return (
    <article className={quest.onCurrentMap ? "tracker-quest on-map" : "tracker-quest"}>
      <button className="tracker-quest-title" onClick={onToggle} aria-expanded={!collapsed}>
        <i aria-hidden="true">{collapsed ? "+" : "−"}</i>
        <strong>{quest.name}</strong>
      </button>
      <small className="tracker-quest-meta">
        {quest.traderName.toUpperCase()}
        {quest.source === "logs" ? " · LOG" : quest.source === "manual" ? " · MANUAL" : ""}
        {!quest.onCurrentMap && quest.mapIds.length > 0 && ` · ${quest.mapIds.map(mapLabel).join(", ").toUpperCase()}`}
      </small>
      {!collapsed && (
        <ul className="tracker-objectives">
          {quest.objectives.map((objective) => {
            const target = objective.focusMapId;
            const label = `${objective.description}${objective.optional ? " (optional)" : ""}`;
            return (
              <li key={objective.id} className={objective.onCurrentMap ? "on-map" : undefined}>
                {target ? (
                  <button
                    onClick={() => onFocusObjective(target, objective.focusPoi)}
                    title={objective.focusPoi ? `Show on ${mapLabel(target)}` : `Open ${mapLabel(target)}`}
                  >
                    <span aria-hidden="true">–</span>
                    <span>
                      {label}
                      {!objective.onCurrentMap && <em>{mapLabel(target)}</em>}
                    </span>
                  </button>
                ) : (
                  <p>
                    <span aria-hidden="true">–</span>
                    <span>{label}</span>
                  </p>
                )}
              </li>
            );
          })}
          {!quest.objectives.length && (
            <li>
              <p>
                <span aria-hidden="true">–</span>
                <span>No objective details bundled</span>
              </p>
            </li>
          )}
        </ul>
      )}
    </article>
  );
}

export function QuestTracker({ mapId, snapshot, onFocusObjective, onOpenQuests }: QuestTrackerProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const quests = snapshot?.quests ?? [];
  const here = quests.filter((quest) => quest.onCurrentMap);
  const elsewhere = quests.filter((quest) => !quest.onCurrentMap);

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const renderGroup = (title: string, group: TrackedQuest[]) =>
    group.length > 0 && (
      <section className="tracker-group" aria-label={title}>
        <div className="drawer-section-title">
          <span>{title}</span>
          <small>{group.length}</small>
        </div>
        {group.map((quest) => (
          <QuestEntry
            key={quest.id}
            quest={quest}
            collapsed={collapsed.has(quest.id)}
            onToggle={() => toggle(quest.id)}
            onFocusObjective={onFocusObjective}
          />
        ))}
      </section>
    );

  return (
    <div className="quest-tracker">
      <div className={snapshot?.syncEnabled ? "tracker-sync live" : "tracker-sync"} aria-live="polite">
        <i aria-hidden="true" />
        <span>{snapshot?.syncEnabled ? "LOG SYNC ON" : "LOG SYNC OFF"}</span>
        <b>{snapshot ? modeLabels[snapshot.gameMode] : "—"}</b>
      </div>

      {!snapshot?.ready ? (
        <p className="drawer-message">Loading quest log…</p>
      ) : quests.length === 0 ? (
        <div className="tracker-empty">
          <strong>No active quests</strong>
          <p>
            {snapshot.syncEnabled
              ? "Quests you accept in Tarkov appear here after the next log sync."
              : "Import your Tarkov quest log, or mark quests as active, to track them here."}
          </p>
        </div>
      ) : (
        <>
          {renderGroup(mapLabel(mapId), here)}
          {renderGroup("Other locations", elsewhere)}
        </>
      )}

      <button className="tracker-open-quests" onClick={onOpenQuests}>
        {snapshot?.syncEnabled ? "OPEN QUEST NAVIGATOR" : "OPEN QUESTS · IMPORT LOG"}
      </button>
    </div>
  );
}
