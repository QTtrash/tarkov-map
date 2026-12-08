import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { isTauriRuntime } from "../locator";
import { storyCatalogSchema, type StoryChapter } from "../quest-reference";
import type { QuestGameMode } from "../types";

const checkList = z.array(z.string().regex(/^[a-z0-9-]{1,96}\/[a-z0-9-]{1,96}$/)).max(12000);
let catalog: Promise<StoryChapter[]> | undefined;
function loadChapters() {
  catalog ??= fetch("/maps/quests/story.json")
    .then(async (r) => {
      if (!r.ok) throw new Error("Story catalog unavailable");
      return storyCatalogSchema.parse(await r.json()).chapters;
    })
    .catch((e: unknown) => {
      catalog = undefined;
      throw e;
    });
  return catalog;
}

export function StoryChecklist({
  mode,
  profileKey,
  query,
}: {
  mode: QuestGameMode;
  profileKey?: string;
  query: string;
}) {
  const [chapters, setChapters] = useState<StoryChapter[]>([]);
  const [checks, setChecks] = useState(new Set<string>());
  const [expanded, setExpanded] = useState<string | null>("tour");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const storageKey = "story-checks:" + mode + ":" + (profileKey ?? "manual");
  useEffect(() => {
    let active = true;
    async function load() {
      const chapters = await loadChapters();
      const raw: unknown = isTauriRuntime()
        ? await invoke("get_story_checks", { gameMode: mode, profileKey })
        : JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      const saved = checkList.parse(raw);
      const known = new Set(
        chapters.flatMap((c) => [
          c.id + "/complete",
          ...c.objectives.filter((o) => o.type !== "section").map((o) => c.id + "/" + o.id),
        ]),
      );
      if (active) {
        setChecks(new Set(saved.filter((id) => known.has(id))));
        setChapters(chapters);
        setError("");
      }
    }
    void load().catch(() => {
      if (active) setError("Story progress could not be loaded.");
    });
    return () => {
      active = false;
    };
  }, [mode, profileKey, storageKey, retry]);
  async function toggle(step: string) {
    setBusy(true);
    try {
      const next = new Set(checks);
      const checked = !next.delete(step);
      if (checked) next.add(step);
      if (isTauriRuntime()) await invoke("set_story_check", { gameMode: mode, profileKey, step, checked });
      else localStorage.setItem(storageKey, JSON.stringify([...next]));
      setChecks(next);
      setError("");
    } catch {
      setError("Could not save this step. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const needle = query.trim().toLowerCase();
  const shown = chapters.filter(
    (c) =>
      c.name.toLowerCase().includes(needle) || c.objectives.some((o) => o.description.toLowerCase().includes(needle)),
  );
  return (
    <div className="quest-list story-list">
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry((r) => r + 1)}>Retry</button>
        </p>
      )}
      {!error && !chapters.length && <p role="status">Loading story chapters…</p>}
      {!!chapters.length && !shown.length && <p>No matching chapters or objectives.</p>}
      {shown.map((c) => {
        const open = expanded === c.id;
        const complete = checks.has(c.id + "/complete");
        return (
          <article className="quest-card" key={c.id}>
            <header>
              <button className="quest-expand" aria-expanded={open} onClick={() => setExpanded(open ? null : c.id)}>
                <strong>{c.name}</strong>
                <small>
                  {complete
                    ? "Chapter complete"
                    : c.objectives.filter((o) => checks.has(c.id + "/" + o.id)).length + " steps checked"}
                </small>
              </button>
            </header>
            {open && (
              <div className="story-steps">
                {c.objectives.map((o) =>
                  o.type === "section" ? (
                    <h4 key={o.id}>{o.description}</h4>
                  ) : (
                    <label key={o.id}>
                      <input
                        type="checkbox"
                        checked={checks.has(c.id + "/" + o.id)}
                        disabled={busy}
                        onChange={() => void toggle(c.id + "/" + o.id)}
                      />
                      <span>
                        {o.description}
                        {o.type === "optional" && <em> · Optional</em>}
                      </span>
                    </label>
                  ),
                )}
                <label className="story-complete">
                  <input
                    type="checkbox"
                    checked={complete}
                    disabled={busy}
                    onChange={() => void toggle(c.id + "/complete")}
                  />
                  Mark chapter complete
                </label>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
