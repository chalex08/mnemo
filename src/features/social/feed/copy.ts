/**
 * Turns feed events into friendly, structured copy. Pure and client-safe.
 *
 *   const d = describeEvent(entry);
 *   d.text   // "Sam solved Two Sum II in Python in 12 min"
 *   d.parts  // [{ kind: "text", text: "solved " }, { kind: "link", text: "Two Sum II", href: "/problems/two-sum-ii" }, …]
 */
import type { Language } from "@/lib/language";
import { problemHref } from "@/lib/links";
import type { FeedAuthor } from "@/lib/activity";
import type { FeedUserRef } from "./types";

const LANGUAGE_NAMES: Record<Language, string> = { cpp: "C++", python: "Python" };

export type DescriptionPart =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "user"; username: string; displayName: string }
  | { kind: "language"; language: Language };

export type EventDescription = {
  actor: Pick<FeedAuthor, "username" | "displayName">;
  /** Everything after the actor's name, in reading order. Text parts carry their own spacing. */
  parts: DescriptionPart[];
  /** Primary destination for the card (also linked from the object part). */
  href: string | null;
  /** Language the event is about, if any (render as LanguageBadge). */
  language: Language | null;
  /** Formatted duration ("12 min"), if any. */
  duration: string | null;
  /** Plain-text sentence including the actor, for aria labels and tests. */
  text: string;
};

/** Minimal input: a FeedEntry or FeedItem satisfies it. */
export type DescribableEvent = {
  type: string;
  payload: unknown;
  author: Pick<FeedAuthor, "username" | "displayName">;
  refs?: Record<string, FeedUserRef>;
};

/** "45 s", "12 min", "1 h 5 min", "2 h". Null for missing/negative/non-numeric input. */
export function formatFeedDuration(totalSeconds: unknown): string | null {
  if (typeof totalSeconds !== "number" || !Number.isFinite(totalSeconds) || totalSeconds < 0) return null;
  const s = Math.round(totalSeconds);
  if (s < 60) return `${s} s`;
  const totalMinutes = Math.round(s / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "3h ago"-style relative time; falls back to a short date after a week. */
export function formatRelativeTime(iso: string | Date, now: Date = new Date()): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const t = date.getTime();
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, now.getTime() - t) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86_400) return `${Math.floor(diff / 86_400)}d ago`;
  return date.toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

// --- defensive payload readers ---------------------------------------------

type Payload = Record<string, unknown>;

function asPayload(value: unknown): Payload {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Payload) : {};
}

function str(p: Payload, key: string): string | null {
  const v = p[key];
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function num(p: Payload, key: string): number | null {
  const v = p[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function lang(p: Payload): Language | null {
  const v = p.language;
  return v === "cpp" || v === "python" ? v : null;
}

function slugHref(base: string, slug: string | null): string | null {
  return slug ? `${base}/${encodeURIComponent(slug)}` : null;
}

/** Problem page link carrying the event's language (and challenge), like every other entry point. */
function problemLink(slug: string | null, language: Language | null, challengeId?: string | null): string | null {
  return slug ? problemHref(slug, { language, challengeId }) : null;
}

// --- builders ----------------------------------------------------------------

class Builder {
  parts: DescriptionPart[] = [];
  text(text: string) {
    if (text) this.parts.push({ kind: "text", text });
    return this;
  }
  /** A link when `href` is known, plain text otherwise. */
  link(text: string, href: string | null) {
    this.parts.push(href ? { kind: "link", text, href } : { kind: "text", text });
    return this;
  }
  user(ref: FeedUserRef | null, fallback: string) {
    if (ref) this.parts.push({ kind: "user", username: ref.username, displayName: ref.displayName });
    else this.text(fallback);
    return this;
  }
  language(language: Language | null, prefix = " in ") {
    if (language) {
      this.text(prefix);
      this.parts.push({ kind: "language", language });
    }
    return this;
  }
}

function partText(part: DescriptionPart): string {
  switch (part.kind) {
    case "text":
    case "link":
      return part.text;
    case "user":
      return part.displayName;
    case "language":
      return LANGUAGE_NAMES[part.language];
  }
}

function resolveRef(refs: Record<string, FeedUserRef> | undefined, id: string | null): FeedUserRef | null {
  if (!id || !refs) return null;
  return refs[id] ?? null;
}

function outcomeSuffix(outcome: string | null): string {
  if (outcome === "solved_hints") return " with hints";
  return "";
}

function solveVerb(outcome: string | null, redo: boolean): string {
  switch (outcome) {
    case "read_solution":
      return "studied the solution to ";
    case "failed":
      return redo ? "re-attempted " : "attempted ";
    default:
      return redo ? "re-solved " : "solved ";
  }
}

const DRILL_RATING: Record<string, string> = {
  perfect: "perfect",
  minor_slip: "a minor slip",
  forgot: "needs another pass",
};

/** Structured copy for a feed event. Never throws, whatever the payload looks like. */
export function describeEvent(item: DescribableEvent): EventDescription {
  const p = asPayload(item.payload);
  const b = new Builder();
  const actor = {
    username: item.author?.username ?? "",
    displayName: item.author?.displayName || item.author?.username || "Someone",
  };
  let href: string | null = null;
  let language: Language | null = lang(p);
  let duration: string | null = null;

  switch (item.type) {
    case "problem_solved":
    case "problem_redo": {
      const outcome = str(p, "outcome");
      href = problemLink(str(p, "slug"), language);
      duration = formatFeedDuration(num(p, "durationSeconds"));
      b.text(solveVerb(outcome, item.type === "problem_redo"))
        .link(str(p, "title") ?? "a problem", href)
        .text(outcomeSuffix(outcome))
        .language(language);
      if (duration) b.text(` in ${duration}`);
      break;
    }
    case "template_mastered": {
      href = slugHref("/patterns", str(p, "slug"));
      const name = str(p, "name");
      if (name) b.text("mastered the ").link(name, href).text(" template");
      else b.text("mastered a ").link("pattern template", href);
      b.language(language);
      break;
    }
    case "drill_completed": {
      href = slugHref("/patterns", str(p, "slug")) ?? "/drills";
      duration = formatFeedDuration(num(p, "durationSeconds"));
      b.text("completed a ");
      if (language) b.parts.push({ kind: "language", language });
      b.text(language ? " drill of " : "drill of ").link(str(p, "name") ?? "a pattern", href);
      const rating = str(p, "rating");
      if (rating && DRILL_RATING[rating]) b.text(` — ${DRILL_RATING[rating]}`);
      break;
    }
    case "mock_completed": {
      href = "/mock";
      const solved = num(p, "solvedCount");
      const total = num(p, "problemCount");
      const minutes = num(p, "durationMinutes");
      duration = minutes !== null ? formatFeedDuration(minutes * 60) : null;
      b.text("finished a ").link("mock interview", href).language(language);
      const bits: string[] = [];
      if (solved !== null && total !== null) bits.push(`${solved}/${total} solved`);
      else if (solved !== null) bits.push(`${solved} solved`);
      if (duration) bits.push(`in ${duration}`);
      if (bits.length) b.text(`: ${bits.join(" ")}`);
      break;
    }
    case "sprint_completed": {
      href = "/sprints";
      // Sprints are language-neutral: no language label, score is correct out of total.
      const correct = num(p, "problemsSolved");
      const total = num(p, "total");
      const minutes = num(p, "minutes");
      duration = minutes !== null ? formatFeedDuration(minutes * 60) : null;
      b.text("finished a ").link("recognition sprint", href);
      const bits: string[] = [];
      if (correct !== null && total !== null && total > 0) bits.push(`${correct}/${total} correct`);
      else if (correct !== null) bits.push(`${correct} correct`);
      if (duration) bits.push(`in ${duration}`);
      if (bits.length) b.text(`: ${bits.join(" ")}`);
      break;
    }
    case "streak_milestone": {
      href = actor.username ? `/u/${encodeURIComponent(actor.username)}` : null;
      const days = num(p, "days");
      b.text(days !== null && days > 0 ? `hit a ${Math.floor(days)}-day streak 🔥` : "kept their streak going 🔥");
      break;
    }
    case "pattern_mastered": {
      href = slugHref("/patterns", str(p, "slug"));
      language = null;
      const name = str(p, "name");
      if (name) b.text("mastered the ").link(name, href).text(" pattern");
      else b.text("mastered a new ").link("pattern", href);
      break;
    }
    case "challenge_sent": {
      href = "/challenges";
      const to = resolveRef(item.refs, str(p, "toUserId"));
      b.text("challenged ")
        .user(to, "a friend")
        .text(" to ")
        .link(str(p, "title") ?? "a problem", problemLink(str(p, "slug"), language, str(p, "challengeId")))
        .language(language);
      break;
    }
    case "challenge_completed": {
      href = "/challenges";
      const from = resolveRef(item.refs, str(p, "fromUserId"));
      b.text("completed ");
      if (from) b.user(from, "").text("’s challenge: ");
      else b.text("a challenge: ");
      b.link(str(p, "title") ?? "a problem", problemLink(str(p, "slug"), language))
        .text(outcomeSuffix(str(p, "outcome")))
        .language(language);
      break;
    }
    case "joined": {
      href = actor.username ? `/u/${encodeURIComponent(actor.username)}` : null;
      language = null;
      b.text("joined Mnemo");
      const inviter = resolveRef(item.refs, str(p, "invitedBy"));
      if (inviter) b.text(", invited by ").user(inviter, "");
      break;
    }
    default: {
      language = null;
      b.text("was active");
    }
  }

  const text = [actor.displayName, " ", ...b.parts.map(partText)].join("");
  return { actor, parts: b.parts, href, language, duration, text };
}
