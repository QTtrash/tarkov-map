import { useState, useEffect } from "react";
import type { QuestGameMode } from "../types";
import { questItemRefsSchema, type QuestItemRefs } from "../quest-reference";
import type { ItemLookup } from "./ItemPrices";

const pending = new Map<QuestGameMode, Promise<QuestItemRefs>>();
function load(mode: QuestGameMode) {
  let promise = pending.get(mode);
  if (!promise) {
    promise = fetch("/maps/quests/item-refs-" + mode + ".json")
      .then(async (r) => {
        if (!r.ok) throw new Error("Quest item references unavailable");
        const raw: unknown = await r.json();
        return questItemRefsSchema.parse(raw && typeof raw === "object" && "quests" in raw ? raw.quests : null);
      })
      .catch((e: unknown) => {
        pending.delete(mode);
        throw e;
      });
    pending.set(mode, promise);
  }
  return promise;
}
export function useQuestItemRefs(mode: QuestGameMode, enabled: boolean) {
  const [data, setData] = useState<{ mode: QuestGameMode; refs: QuestItemRefs } | null>(null);
  useEffect(() => {
    let active = true;
    if (enabled)
      void load(mode)
        .then((refs) => {
          if (active) setData({ mode, refs });
        })
        .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [mode, enabled]);
  return enabled && data?.mode === mode ? data.refs : undefined;
}
export function QuestItemDetail({
  detail,
  items,
  mode,
  onItemPrice,
}: {
  detail: string;
  items?: { id: string; name: string }[];
  mode: QuestGameMode;
  onItemPrice?: (lookup: ItemLookup) => void;
}) {
  if (
    !onItemPrice ||
    !items?.length ||
    !(detail.startsWith("Required item: ") || detail.startsWith("Accepted items: "))
  )
    return <>{detail}</>;
  return (
    <>
      {detail.split(":")[0]}:{" "}
      {items.map((item) => (
        <button className="price-link" key={item.id} onClick={() => onItemPrice({ mode, itemId: item.id })}>
          {item.name}
        </button>
      ))}
    </>
  );
}
