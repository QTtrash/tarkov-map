import { z } from "zod";

export const storyId = z.string().regex(/^[a-z0-9-]{1,96}$/);
const label = z.string().trim().min(1).max(1000);
const hexId = z.string().regex(/^[a-f0-9]{24}$/);
export const storyCatalogSchema = z
  .object({
    chapters: z
      .array(
        z.object({
          id: storyId,
          name: label,
          objectives: z
            .array(z.object({ id: storyId, type: z.enum(["main", "optional", "section"]), description: label }))
            .min(1)
            .max(350),
        }),
      )
      .min(1)
      .max(32),
  })
  .superRefine(({ chapters }, ctx) => {
    const unique = (ids: string[]) => ids.length === new Set(ids).size;
    if (!unique(chapters.map((c) => c.id)) || chapters.some((c) => !unique(c.objectives.map((o) => o.id)))) {
      ctx.addIssue({ code: "custom", message: "Duplicate story identifier" });
    }
  });
export type StoryChapter = z.infer<typeof storyCatalogSchema>["chapters"][number];

const itemRef = z.object({ id: hexId, name: label });
export const questItemRefsSchema = z.record(
  hexId,
  z.object({
    objectives: z.record(hexId, z.array(itemRef).max(4)),
    rewards: z.array(itemRef).max(4),
  }),
);
export type QuestItemRefs = z.infer<typeof questItemRefsSchema>;
