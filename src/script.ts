import { z } from 'zod';

/**
 * A TutorialScript is the full shot list of one video: every scene carries the exact narration that is
 * spoken over it and the visual that explains it. The heuristic planner and the optional AI enrichment
 * both produce this shape, and the renderer only consumes this shape.
 */
const text = (max: number) => z.string().trim().min(1).max(max);
const narration = z.string().trim().min(1).max(4000);

export const CodeFocus = z.object({
  lines: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  note: text(140),
});

const base = { id: z.string().regex(/^[a-z0-9-]{1,64}$/), narration, chapter: z.string().trim().max(80).optional() };

export const TitleScene = z.object({ ...base, kind: z.literal('title'), title: text(120), subtitle: z.string().trim().max(200).optional() });
export const ConceptScene = z.object({ ...base, kind: z.literal('concept'), heading: text(90), bullets: z.array(text(160)).min(1).max(6), keyTerms: z.array(text(40)).max(8).default([]) });
export const DefinitionScene = z.object({ ...base, kind: z.literal('definition'), term: text(60), meaning: text(240), example: z.string().trim().max(200).optional() });
export const CodeScene = z.object({
  ...base,
  kind: z.literal('code'),
  heading: text(90),
  language: z.string().trim().min(1).max(20).default('text'),
  filename: z.string().trim().max(80).optional(),
  code: z.string().min(1).max(6000),
  focus: z.array(CodeFocus).max(8).default([]),
  output: z.string().max(1500).optional(),
  /** The same code as the previous scene: shown fully typed, only the focus moves. */
  continued: z.boolean().optional(),
});
export const TerminalScene = z.object({
  ...base,
  kind: z.literal('terminal'),
  heading: text(90),
  commands: z.array(z.object({ cmd: text(240), output: z.string().max(1200).optional() })).min(1).max(6),
});
export const StepsScene = z.object({ ...base, kind: z.literal('steps'), heading: text(90), items: z.array(text(140)).min(2).max(8) });
export const DiagramScene = z.object({
  ...base,
  kind: z.literal('diagram'),
  heading: text(90),
  nodes: z.array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,32}$/), label: text(40) })).min(2).max(7),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().trim().max(30).optional() })).max(10),
});
export const ComparisonScene = z.object({
  ...base,
  kind: z.literal('comparison'),
  heading: text(90),
  left: z.object({ title: text(40), points: z.array(text(120)).min(1).max(5) }),
  right: z.object({ title: text(40), points: z.array(text(120)).min(1).max(5) }),
});
export const RecapScene = z.object({ ...base, kind: z.literal('recap'), heading: text(90).default('Key takeaways'), points: z.array(text(140)).min(1).max(6) });
export const CtaScene = z.object({ ...base, kind: z.literal('cta'), heading: text(90), nextUp: z.string().trim().max(120).optional() });

export const Scene = z.discriminatedUnion('kind', [TitleScene, ConceptScene, DefinitionScene, CodeScene, TerminalScene, StepsScene, DiagramScene, ComparisonScene, RecapScene, CtaScene]);

export const TutorialScript = z.object({
  title: text(100),
  summary: z.string().trim().max(600).default(''),
  language: z.string().default('en'),
  tags: z.array(text(60)).max(30).default([]),
  scenes: z.array(Scene).min(2).max(160),
}).superRefine((script, ctx) => {
  const ids = new Set<string>();
  script.scenes.forEach((scene, index) => {
    if (ids.has(scene.id)) ctx.addIssue({ code: 'custom', path: ['scenes', index, 'id'], message: `duplicate scene id ${scene.id}` });
    ids.add(scene.id);
    if (scene.kind === 'diagram') {
      const nodes = new Set(scene.nodes.map(n => n.id));
      scene.edges.forEach((edge, e) => {
        if (!nodes.has(edge.from) || !nodes.has(edge.to)) ctx.addIssue({ code: 'custom', path: ['scenes', index, 'edges', e], message: 'edge refers to an unknown node' });
      });
    }
    if (scene.kind === 'code') {
      const lineCount = scene.code.split('\n').length;
      scene.focus.forEach((focus, f) => {
        if (focus.lines[0] > focus.lines[1] || focus.lines[1] > lineCount) ctx.addIssue({ code: 'custom', path: ['scenes', index, 'focus', f], message: 'focus lines are outside the code' });
      });
    }
  });
});

export type Scene = z.infer<typeof Scene>;
export type SceneKind = Scene['kind'];
export type TutorialScript = z.infer<typeof TutorialScript>;
export type CodeScene = z.infer<typeof CodeScene>;

/** When each scene starts/ends in the narration and the sentence-level timing inside it. */
export interface SceneTiming { id: string; start: number; end: number; sentences: { text: string; start: number; end: number }[]; }
export interface NarrationTimings { duration: number; segments: SceneTiming[]; }

export interface CaptionWord { word: string; start: number; end: number; }
export interface CaptionLine { start: number; end: number; text: string; words: CaptionWord[]; }

export function validateScript(input: unknown): TutorialScript {
  return TutorialScript.parse(input);
}
