import { describe, expect, it } from "vitest";
import {
  buildActiveQuestObjectivePois,
  buildActiveQuestTracker,
  compareQuests,
  effectiveQuestStatus,
  objectiveFocusPoi,
} from "./quest";
import type { QuestBundle, QuestDefinition, QuestProgress } from "./types";

const quest = (id: string, requirements: string[] = [], level = 1): QuestDefinition => ({
  id,
  name: id,
  traderId: "trader",
  traderName: "Prapor",
  minPlayerLevel: level,
  primaryMapId: "customs",
  mapIds: ["customs"],
  summary: "Do the thing",
  experience: 100,
  chainDepth: requirements.length,
  rewardSummary: ["100 XP"],
  objectives: [],
  requirements: requirements.map((taskId) => ({ taskId, statuses: ["Success"] })),
});

describe("quest ordering", () => {
  it("derives availability from completed prerequisites", () => {
    const progress = new Map<string, QuestProgress>([
      ["first", { taskId: "first", status: "completed", updatedAt: 1 }],
    ]);
    expect(effectiveQuestStatus(quest("second", ["first"]), progress)).toBe("available");
    expect(effectiveQuestStatus(quest("third", ["missing"]), progress)).toBe("locked");
  });

  it("uses an optional player level conservatively and never infers Seasonal eligibility", () => {
    const progress = new Map<string, QuestProgress>();
    expect(effectiveQuestStatus(quest("levelled", [], 20), progress, 12, "regular")).toBe("locked");
    expect(effectiveQuestStatus(quest("levelled", [], 20), progress, null, "regular")).toBe("available");
    expect(effectiveQuestStatus(quest("seasonal"), progress, 79, "pvp-season")).toBe("unknown");
    progress.set("seasonal", { taskId: "seasonal", status: "active", updatedAt: 1, source: "logs" });
    expect(effectiveQuestStatus(quest("seasonal"), progress, 79, "pvp-season")).toBe("active");
  });

  it("puts active and available work before locked and completed work", () => {
    const quests = [quest("locked", ["missing"]), quest("available"), quest("active"), quest("done")];
    const progress = new Map<string, QuestProgress>([
      ["active", { taskId: "active", status: "active", updatedAt: 1 }],
      ["done", { taskId: "done", status: "completed", updatedAt: 1 }],
    ]);
    expect(quests.sort((a, b) => compareQuests(a, b, progress)).map(({ id }) => id)).toEqual([
      "active",
      "available",
      "locked",
      "done",
    ]);
  });

  it("collects active objective markers for the active map", () => {
    const activeQuest: QuestDefinition = {
      ...quest("active"),
      mapIds: ["customs", "shoreline"],
      objectives: [
        {
          id: "objective-1",
          description: "Inspect the checkpoint",
          type: "kill",
          optional: false,
          mapIds: ["customs"],
          details: [],
          zones: [
            {
              mapId: "customs",
              position: { x: 10, y: 0, z: 20 },
              outline: [{ x: 10, y: 0, z: 20 }],
              top: 0,
              bottom: 0,
            },
            {
              mapId: "shoreline",
              position: { x: 30, y: 0, z: 40 },
              outline: [{ x: 30, y: 0, z: 40 }],
              top: 0,
              bottom: 0,
            },
          ],
          possibleLocations: [],
        },
      ],
    };
    const progress = new Map<string, QuestProgress>([["active", { taskId: "active", status: "active", updatedAt: 1 }]]);
    const bundle: QuestBundle = {
      schemaVersion: 2,
      generatedAt: "2026-01-01",
      gameMode: "regular",
      quests: [activeQuest],
    };

    expect(buildActiveQuestObjectivePois(bundle, "customs", progress)).toMatchObject([{ mapId: "customs" }]);
    expect(buildActiveQuestObjectivePois(bundle, "shoreline", progress)).toHaveLength(1);
    expect(buildActiveQuestObjectivePois(bundle, "woods", progress)).toHaveLength(0);
  });

  it("marks every candidate spawn point of an objective that has no zone", () => {
    const activeQuest: QuestDefinition = {
      ...quest("active"),
      mapIds: ["interchange"],
      objectives: [
        {
          id: "objective-1",
          description: "Locate the magazine",
          type: "findQuestItem",
          optional: false,
          mapIds: ["interchange"],
          details: [],
          zones: [],
          possibleLocations: [
            {
              mapId: "interchange",
              positions: [
                { x: 14.6, y: 38.4, z: -4.7 },
                { x: 19.5, y: 36.5, z: -12.5 },
              ],
            },
            {
              mapId: "interchange",
              positions: [
                { x: 14.6, y: 38.4, z: -4.7 },
                { x: 25.1, y: 34.2, z: -10.3 },
              ],
            },
            { mapId: "woods", positions: [{ x: 1, y: 2, z: 3 }] },
          ],
        },
      ],
    };
    const progress = new Map<string, QuestProgress>([["active", { taskId: "active", status: "active", updatedAt: 1 }]]);
    const bundle: QuestBundle = {
      schemaVersion: 2,
      generatedAt: "2026-01-01",
      gameMode: "regular",
      quests: [activeQuest],
    };

    const pois = buildActiveQuestObjectivePois(bundle, "interchange", progress);
    expect(pois).toHaveLength(3);
    expect(pois.every((poi) => poi.kind === "quest-possible-location")).toBe(true);
    expect(new Set(pois.map((poi) => poi.id)).size).toBe(3);
    expect(pois[0]).toMatchObject({ locationIndex: 0, locationCount: 3, position: { x: 14.6, y: 38.4, z: -4.7 } });
    expect(pois[2]).toMatchObject({ locationIndex: 2, locationCount: 3, position: { x: 25.1, y: 34.2, z: -10.3 } });
    expect(buildActiveQuestObjectivePois(bundle, "customs", progress)).toHaveLength(0);
  });
});

describe("active quest tracker", () => {
  const objective = (id: string, mapIds: string[], zoneMap?: string) => ({
    id,
    description: `Objective ${id}`,
    type: "visit",
    optional: false,
    mapIds,
    details: [],
    zones: zoneMap ? [{ mapId: zoneMap, position: { x: 1, y: 0, z: 2 }, outline: [], top: null, bottom: null }] : [],
    possibleLocations: [],
  });
  const bundle: QuestBundle = {
    schemaVersion: 2,
    generatedAt: "2026-01-01",
    gameMode: "pve",
    quests: [
      {
        ...quest("woods-job"),
        name: "Woods job",
        mapIds: ["woods"],
        objectives: [objective("w1", ["woods"], "woods")],
      },
      {
        ...quest("customs-job"),
        name: "Customs job",
        traderName: "Therapist",
        objectives: [objective("c1", ["customs"], "customs"), objective("c2", [], undefined)],
      },
      { ...quest("finished"), objectives: [objective("f1", ["customs"], "customs")] },
      { ...quest("not-started"), objectives: [objective("n1", ["customs"], "customs")] },
    ],
  };
  const progress = new Map<string, QuestProgress>([
    ["woods-job", { taskId: "woods-job", status: "active", updatedAt: 5, source: "logs" }],
    ["customs-job", { taskId: "customs-job", status: "active", updatedAt: 9, source: "manual" }],
    ["finished", { taskId: "finished", status: "completed", updatedAt: 3, source: "logs" }],
  ]);

  it("lists only explicitly active quests, viewed map first", () => {
    const tracked = buildActiveQuestTracker(bundle, progress, "customs");
    expect(tracked.map((entry) => entry.id)).toEqual(["customs-job", "woods-job"]);
    expect(tracked[0]).toMatchObject({ onCurrentMap: true, source: "manual", traderName: "Therapist" });
    expect(tracked[1]).toMatchObject({ onCurrentMap: false, source: "logs" });
    expect(buildActiveQuestTracker(null, progress, "customs")).toEqual([]);
  });

  it("targets the viewed map when possible and otherwise the objective's own map", () => {
    const [customs, woods] = buildActiveQuestTracker(bundle, progress, "customs");
    expect(customs.objectives[0]).toMatchObject({ onCurrentMap: true, focusMapId: "customs" });
    expect(customs.objectives[0].focusPoi).toMatchObject({ kind: "quest-objective", mapId: "customs" });
    // Objectives without their own map ids inherit the quest's maps; no zone means no exact marker.
    expect(customs.objectives[1]).toMatchObject({ onCurrentMap: true, focusMapId: "customs", focusPoi: null });
    expect(woods.objectives[0]).toMatchObject({ onCurrentMap: false, focusMapId: "woods" });
    expect(woods.objectives[0].focusPoi).toMatchObject({ mapId: "woods", taskId: "woods-job", objectiveId: "w1" });
  });

  it("falls back to the first candidate spawn for find-item objectives", () => {
    const findItem = {
      ...objective("i1", ["interchange"]),
      possibleLocations: [
        {
          mapId: "interchange",
          positions: [
            { x: 7, y: 8, z: 9 },
            { x: 1, y: 1, z: 1 },
          ],
        },
      ],
    };
    expect(objectiveFocusPoi(quest("find"), findItem, "interchange")).toMatchObject({
      kind: "quest-possible-location",
      position: { x: 7, y: 8, z: 9 },
      locationCount: 2,
    });
    expect(objectiveFocusPoi(quest("find"), findItem, "woods")).toBeNull();
  });
});
