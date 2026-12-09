import type {
  QuestBundle,
  QuestDefinition,
  QuestDisplayStatus,
  QuestGameMode,
  QuestObjective,
  QuestObjectivePoi,
  QuestProgress,
  QuestStatus,
  TrackedQuest,
} from "./types";

export const questStatuses: QuestStatus[] = ["locked", "available", "active", "completed", "failed"];

export function effectiveQuestStatus(
  quest: QuestDefinition,
  progress: Map<string, QuestProgress>,
  playerLevel?: number | null,
  gameMode: QuestGameMode = "regular",
): QuestDisplayStatus {
  const saved = progress.get(quest.id)?.status;
  if (saved) return saved;
  if (gameMode === "pvp-season") return "unknown";
  if (playerLevel !== null && playerLevel !== undefined && playerLevel < quest.minPlayerLevel) return "locked";
  return quest.requirements.every((requirement) => progress.get(requirement.taskId)?.status === "completed")
    ? "available"
    : "locked";
}

export function buildActiveQuestObjectivePois(
  bundle: QuestBundle | null,
  mapId: string,
  progress: Map<string, QuestProgress>,
): QuestObjectivePoi[] {
  if (!bundle) return [];

  return bundle.quests
    .filter((quest) => quest.mapIds.includes(mapId))
    .filter((quest) => effectiveQuestStatus(quest, progress) === "active")
    .flatMap((quest) =>
      quest.objectives.flatMap((objective) => {
        const possiblePositions = objective.possibleLocations
          .filter((location) => location.mapId === mapId)
          .flatMap((location) => location.positions)
          .filter(
            (position, index, positions) =>
              positions.findIndex(
                (candidate) => candidate.x === position.x && candidate.y === position.y && candidate.z === position.z,
              ) === index,
          );

        return [
          ...objective.zones
            .filter((zone) => zone.mapId === mapId)
            .map((zone, zoneIndex) => ({
              id: `quest-active-${quest.id}-${objective.id}-${mapId}-${zoneIndex}`,
              kind: "quest-objective" as const,
              category: "quest-objective" as const,
              mapId,
              name: quest.name,
              aliases: [objective.description],
              description: objective.description,
              taskId: quest.id,
              objectiveId: objective.id,
              position: zone.position,
              outline: zone.outline,
              top: zone.top,
              bottom: zone.bottom,
            })),
          ...possiblePositions.map((position, positionIndex) => ({
            id: `quest-active-${quest.id}-${objective.id}-${mapId}-possible-${positionIndex}`,
            kind: "quest-possible-location" as const,
            category: "quest-objective" as const,
            mapId,
            name: quest.name,
            aliases: [objective.description],
            description: objective.description,
            taskId: quest.id,
            objectiveId: objective.id,
            position,
            locationIndex: positionIndex,
            locationCount: possiblePositions.length,
          })),
        ];
      }),
    );
}

// Builds the marker used to focus one objective on one map: its zone when known, otherwise the
// first candidate spawn point of a find-item objective. Returns null when the map has neither.
export function objectiveFocusPoi(
  quest: QuestDefinition,
  objective: QuestObjective,
  mapId: string,
): QuestObjectivePoi | null {
  const zone = objective.zones.find((candidate) => candidate.mapId === mapId);
  const shared = {
    id: `quest-${quest.id}-${objective.id}-${mapId}`,
    category: "quest-objective" as const,
    mapId,
    name: quest.name,
    aliases: [objective.description],
    description: objective.description,
    taskId: quest.id,
    objectiveId: objective.id,
  };
  if (zone) {
    return {
      ...shared,
      kind: "quest-objective",
      position: zone.position,
      outline: zone.outline,
      top: zone.top,
      bottom: zone.bottom,
    };
  }
  const candidate = objective.possibleLocations.find(
    (location) => location.mapId === mapId && location.positions.length,
  );
  return candidate
    ? {
        ...shared,
        kind: "quest-possible-location",
        position: candidate.positions[0],
        locationIndex: 0,
        locationCount: candidate.positions.length,
      }
    : null;
}

export function objectiveMapIds(quest: QuestDefinition, objective: QuestObjective) {
  return objective.mapIds.length ? objective.mapIds : quest.mapIds;
}

// The active quest log shown in the tracker: every explicitly active quest of the profile,
// quests for the viewed map first, objectives annotated with where clicking should navigate.
export function buildActiveQuestTracker(
  bundle: QuestBundle | null,
  progress: Map<string, QuestProgress>,
  mapId: string,
): TrackedQuest[] {
  if (!bundle) return [];
  return bundle.quests
    .filter((quest) => progress.get(quest.id)?.status === "active")
    .map((quest) => {
      const entry = progress.get(quest.id);
      const objectives = quest.objectives.map((objective) => {
        const maps = objectiveMapIds(quest, objective);
        const onCurrentMap = maps.includes(mapId);
        const focusMapId = onCurrentMap ? mapId : (maps[0] ?? null);
        return {
          id: objective.id,
          description: objective.description,
          optional: objective.optional,
          onCurrentMap,
          focusMapId,
          focusPoi: focusMapId ? objectiveFocusPoi(quest, objective, focusMapId) : null,
        };
      });
      return {
        id: quest.id,
        name: quest.name,
        traderName: quest.traderName,
        mapIds: quest.mapIds,
        onCurrentMap: quest.mapIds.includes(mapId) || objectives.some((objective) => objective.onCurrentMap),
        source: entry?.source ?? null,
        updatedAt: entry?.updatedAt ?? 0,
        objectives,
      };
    })
    .sort(
      (left, right) =>
        Number(right.onCurrentMap) - Number(left.onCurrentMap) ||
        left.traderName.localeCompare(right.traderName) ||
        left.name.localeCompare(right.name),
    );
}

const statusRank: Record<QuestDisplayStatus, number> = {
  active: 0,
  available: 1,
  unknown: 2,
  locked: 3,
  failed: 4,
  completed: 5,
};

export function compareQuests(
  left: QuestDefinition,
  right: QuestDefinition,
  progress: Map<string, QuestProgress>,
  playerLevel?: number | null,
  gameMode: QuestGameMode = "regular",
) {
  const statusDelta =
    statusRank[effectiveQuestStatus(left, progress, playerLevel, gameMode)] -
    statusRank[effectiveQuestStatus(right, progress, playerLevel, gameMode)];
  return (
    statusDelta ||
    left.minPlayerLevel - right.minPlayerLevel ||
    left.chainDepth - right.chainDepth ||
    left.traderName.localeCompare(right.traderName) ||
    left.name.localeCompare(right.name)
  );
}
