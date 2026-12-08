import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { format } from "prettier";
import { questItemRefsSchema, storyCatalogSchema } from "../src/quest-reference.ts";

const root = new URL("../public/maps/", import.meta.url);
const read = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));
const checksums = await read("asset-checksums.json");
const formatJson = async (value) => format(JSON.stringify(value), { parser: "json", printWidth: 120 });
const download = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Source unavailable: " + url);
  return response.json();
};
const outputs = new Map();
const storySource =
  "https://raw.githubusercontent.com/szepiz/tarkov-quest-data/26e334a29f68743eedce4bd175a6e608354afb59/mapdata/story.json";
const story = storyCatalogSchema.parse(await download(storySource));
const expected = [
  "tour",
  "falling-skies",
  "batya",
  "the-unheard",
  "blue-fire",
  "they-are-already-here",
  "accidental-witness",
  "the-labyrinth",
  "the-ticket",
  "boreas",
];
if (expected.length !== story.chapters.length || expected.some((id) => !story.chapters.some((c) => c.id === id)))
  throw new Error("Incomplete story catalog");
outputs.set("quests/story.json", { source: storySource, ...story });
const itemSources = ["https://json.tarkov.dev/regular/items", "https://json.tarkov.dev/regular/items_en"];
const [items, translations] = await Promise.all(itemSources.map(download));
const nameOf = (id) =>
  translations.data[items.data.items[id]?.name] ?? items.data.items[id]?.normalizedName?.replaceAll("-", " ");
for (const mode of ["regular", "pve", "pvp-season"]) {
  const source = "https://json.tarkov.dev/" + mode + "/tasks";
  const { data } = await download(source);
  const { quests } = await read("quests/" + mode + ".json");
  const refs = {};
  for (const quest of quests) {
    const task = data.tasks[quest.id];
    if (!task) continue;
    const objectives = {};
    for (const obj of quest.objectives) {
      const current = task.objectives.find((o) => o.id === obj.id);
      const ids = [...new Set(current?.items ?? [])];
      const links = ids.map((id) => ({ id, name: nameOf(id) })).filter((item) => item.name);
      if (
        links.length &&
        links.length <= 4 &&
        obj.details.some(
          (detail) =>
            (links.length === 1 && detail === "Required item: " + links[0].name) ||
            detail === "Accepted items: " + links.map((link) => link.name).join(", "),
        )
      )
        objectives[obj.id] = links;
    }
    const rewards = (task.finishRewards?.items ?? []).slice(0, 4).flatMap(({ item: id, count }) => {
      const name = Number(count || 1).toLocaleString("en-US") + " × " + nameOf(id);
      return quest.rewardSummary.includes(name) ? [{ id, name }] : [];
    });
    if (Object.keys(objectives).length || rewards.length) refs[quest.id] = { objectives, rewards };
  }
  outputs.set("quests/item-refs-" + mode + ".json", {
    sources: [source, ...itemSources],
    quests: questItemRefsSchema.parse(refs),
  });
}
for (const [path, value] of outputs) {
  const contents = JSON.stringify(value) + "\n";
  await writeFile(new URL(path, root), contents);
  checksums[path] = createHash("sha256").update(contents).digest("hex");
}
await writeFile(new URL("asset-checksums.json", root), await formatJson(checksums));
const manifest = await read("data-manifest.json");
manifest.assetCount = Object.keys(checksums).length;
await writeFile(new URL("data-manifest.json", root), await formatJson(manifest));
