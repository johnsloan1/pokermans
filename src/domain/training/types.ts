/**
 * Training Ground: visual study packs (diagrams, maps, tables) for things that are
 * learned by where they are, not just by a word: cell parts, the periodic table,
 * states on a map. Each pack is data only: a picture made of simple shapes, the
 * items you can point at, facts about each item, and question templates.
 *
 * Pack questions become ordinary study questions with a picture attached
 * (Question.figure), so grading, review scheduling and rewards all work as usual.
 */

/** A simple SVG shape. Coordinates are in the figure's viewBox. */
export type Shape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rotate?: number }
  | { kind: 'path'; d: string; /** Thick open lines (like folded membranes) are clicked along the line. */ line?: number };

export interface Decoration {
  shape: Shape;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dash?: string;
  /** Dashes, dots or text drawn on top of an item (never clickable). */
}

export interface FigureText { x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' | 'end'; weight?: number; fill?: string; /** Shown only when labels are on (it can give the answer away). */ label?: boolean }

export interface PackItem {
  key: string;
  /** Main name, the usual answer. */
  label: string;
  /** Other accepted spellings or names. */
  aliases?: string[];
  /** Extra facts templates can ask about (for example capital, symbol). */
  facts?: Record<string, string>;
  /** Where the item is: one or more clickable shapes. */
  region: Shape[];
  fill?: string;
  stroke?: string;
  /** Drawn over the item (texture, inner detail). */
  detail?: Decoration[];
  /** Small text drawn on the item itself (for example a state's postal code). */
  tag?: FigureText;
  /** One-line description for the study card. */
  blurb?: string;
}

export interface PackFigure {
  viewBox: [number, number, number, number];
  /** Drawn first, under every item. */
  background?: Decoration[];
  /** Drawn last (never clickable). */
  foreground?: Decoration[];
  texts?: FigureText[];
}

/**
 * How a question is asked about one item.
 * - locate: "Click the mitochondrion": the player clicks it on the picture.
 * - name: the item is highlighted; the player types (or picks) its name.
 * - fact: asks for one of the item's facts (capital, symbol), with the item highlighted or named.
 * - order: a puzzle (Practice only): put a few items in order (timelines, by their position).
 */
export interface PackTemplate {
  id: string;
  title: string;
  kind: 'locate' | 'name' | 'fact' | 'order';
  /** Prompt with {label} and {facts.x} placeholders. Items missing a fact the prompt uses are skipped. */
  prompt: string;
  /** For 'fact': which fact is the answer (otherwise the answer is the item's name). */
  fact?: string;
  /** A short fixed list of answers (solid / liquid / gas): asked as multiple choice. */
  choices?: string[];
  /** Numeric answers: how far off still counts (0.5 lets "35" stand for 35.45). */
  tolerance?: number;
  /** Math answers: compared by value (3/4 = 0.75, −2 ≠ 2, "(3, -2)" = "3,-2"). */
  math?: boolean;
  /** Capital letters must match (chemical symbols). */
  caseSensitive?: boolean;
  /** Show the item highlighted on the picture. */
  highlight?: boolean;
  /** Only these items (order puzzles: in this order; otherwise the pack's order). */
  keys?: string[];
  /** Used when adding a pack to a unit unless the player changes it. */
  default?: boolean;
}

export interface PackSubset { id: string; title: string; keys: string[] }

/** What the Training Ground page needs before a pack is downloaded. */
export interface PackInfo {
  id: string;
  title: string;
  subject: 'Science' | 'Social Studies' | 'Math' | 'English';
  /** Heading it's listed under on the Training Ground page. */
  topic: string;
  /** Where it usually comes up (Texas grades 6–12 courses). */
  courses: string[];
  blurb: string;
  /** Emoji shown on the pack's button. */
  icon: string;
  /** Name for one item in prompts ("state", "element", "organelle"). */
  noun: string;
  /** Phrases that suggest a study guide covers this pack (two are needed). */
  keywords: string[];
  /** Added to a unit on its own only if the material also says one of these (see match.ts). */
  needs?: string[];
  /** ...unless it names at least this many of the pack's terms (default 5). A history unit names a few states in passing. */
  needsUnless?: number;
  /** Names of things in the pack (each counts half a keyword). */
  terms?: string[];
}

/** The downloaded part of a pack. */
export interface PackBody {
  figure: PackFigure;
  items: PackItem[];
  templates: PackTemplate[];
  subsets?: PackSubset[];
  /** Names for this pack's facts in Explore (beyond the common ones). */
  factNames?: Record<string, string>;
  /**
   * What the tap bubble says in Explore: the first of these that the item has
   * every fact for, with {label} and {facts.x} filled in. Default: the label.
   */
  popup?: string[];
}

export interface TrainingPack extends PackInfo, PackBody {}

/** Attached to a study question that uses a pack picture. */
export interface QuestionFigure {
  packId: string;
  itemKey: string;
  templateId: string;
  /** Show the item highlighted (otherwise the whole picture, nothing marked). */
  highlight: boolean;
}
