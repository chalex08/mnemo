import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const SIZE_CLASSES = {
  xs: { box: "size-5", text: "text-[0.55rem]" },
  sm: { box: "size-6", text: "text-[0.65rem]" },
  md: { box: "size-8", text: "text-xs" },
  lg: { box: "size-10", text: "text-sm" },
  xl: { box: "size-16", text: "text-xl" },
} as const;

export type UserAvatarSize = keyof typeof SIZE_CLASSES;

export type UserAvatarProps = {
  displayName: string;
  avatarUrl?: string | null;
  /** xs 20px · sm 24px · md 32px (default) · lg 40px · xl 64px. */
  size?: UserAvatarSize;
  className?: string;
};

/** Up to two initials from a display name ("Ada Lovelace" -> "AL", "Ada (demo)" -> "AD", "ada" -> "A"). */
export function getInitials(name: string): string {
  // First letter or digit of each word; words with none (e.g. "-") are skipped.
  const letters = name
    .trim()
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((c): c is string => !!c);
  if (letters.length === 0) return "?";
  return (letters[0] + (letters.length > 1 ? letters[letters.length - 1] : "")).toUpperCase();
}

/** Deterministic hue (0–359) from a string, so a user keeps the same colour everywhere. */
export function hueFromString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 360;
}

/**
 * Round avatar: the user's image when available, otherwise initials on a
 * colour derived from their name. Server-safe (renders a client primitive).
 */
export function UserAvatar({ displayName, avatarUrl, size = "md", className }: UserAvatarProps) {
  const hue = hueFromString(displayName);
  return (
    <Avatar className={cn(SIZE_CLASSES[size].box, className)}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName} /> : null}
      <AvatarFallback
        className={cn("font-medium text-white", SIZE_CLASSES[size].text)}
        style={{ backgroundColor: `oklch(0.58 0.12 ${hue})` }}
      >
        <span aria-hidden>{getInitials(displayName)}</span>
        <span className="sr-only">{displayName}</span>
      </AvatarFallback>
    </Avatar>
  );
}
