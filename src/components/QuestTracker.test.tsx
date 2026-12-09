import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuestTrackerSnapshot } from "../types";
import { QuestTracker } from "./QuestTracker";

const poi = {
  id: "quest-a-o1-customs",
  kind: "quest-objective" as const,
  category: "quest-objective" as const,
  mapId: "customs",
  name: "Debut",
  description: "Eliminate 5 Scavs",
  taskId: "a",
  objectiveId: "o1",
  position: { x: 1, y: 0, z: 2 },
};

const snapshot: QuestTrackerSnapshot = {
  gameMode: "pve",
  syncEnabled: true,
  ready: true,
  quests: [
    {
      id: "a",
      name: "Debut",
      traderName: "Prapor",
      mapIds: ["customs"],
      onCurrentMap: true,
      source: "logs",
      updatedAt: 1,
      objectives: [
        {
          id: "o1",
          description: "Eliminate 5 Scavs",
          optional: false,
          onCurrentMap: true,
          focusMapId: "customs",
          focusPoi: poi,
        },
      ],
    },
    {
      id: "b",
      name: "Shortage",
      traderName: "Therapist",
      mapIds: ["woods"],
      onCurrentMap: false,
      source: "logs",
      updatedAt: 2,
      objectives: [
        {
          id: "o2",
          description: "Find Salewa",
          optional: true,
          onCurrentMap: false,
          focusMapId: "woods",
          focusPoi: null,
        },
      ],
    },
  ],
};

describe("QuestTracker", () => {
  afterEach(cleanup);

  it("groups active quests by the viewed map and focuses objectives", () => {
    const onFocusObjective = vi.fn();
    render(
      <QuestTracker mapId="customs" snapshot={snapshot} onFocusObjective={onFocusObjective} onOpenQuests={vi.fn()} />,
    );

    expect(screen.getByText("LOG SYNC ON")).toBeInTheDocument();
    expect(screen.getByText("PVE")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Customs" })).toHaveTextContent("Debut");
    expect(screen.getByRole("region", { name: "Other locations" })).toHaveTextContent("Shortage");

    fireEvent.click(screen.getByRole("button", { name: /Eliminate 5 Scavs/ }));
    expect(onFocusObjective).toHaveBeenCalledWith("customs", poi);
    fireEvent.click(screen.getByRole("button", { name: /Find Salewa \(optional\)/ }));
    expect(onFocusObjective).toHaveBeenLastCalledWith("woods", null);
  });

  it("collapses a quest's objectives", () => {
    render(<QuestTracker mapId="customs" snapshot={snapshot} onFocusObjective={vi.fn()} onOpenQuests={vi.fn()} />);
    const title = screen.getByRole("button", { name: /Debut/ });
    expect(title).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(title);
    expect(title).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /Eliminate 5 Scavs/ })).not.toBeInTheDocument();
  });

  it("explains how to start tracking when nothing is active", () => {
    const onOpenQuests = vi.fn();
    render(
      <QuestTracker
        mapId="customs"
        snapshot={{ ...snapshot, syncEnabled: false, quests: [] }}
        onFocusObjective={vi.fn()}
        onOpenQuests={onOpenQuests}
      />,
    );
    expect(screen.getByText("No active quests")).toBeInTheDocument();
    expect(screen.getByText("LOG SYNC OFF")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "OPEN QUESTS · IMPORT LOG" }));
    expect(onOpenQuests).toHaveBeenCalledOnce();
  });
});
