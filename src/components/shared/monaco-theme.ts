"use client";

import type { Monaco } from "@monaco-editor/react";
import { useTheme } from "next-themes";

/** Monaco themes matching the Mnemo palette (inherit from vs-dark / light). */
export const MONACO_THEME = { dark: "mnemo-dark", light: "mnemo-light" } as const;

let cancelGuardInstalled = false;

/**
 * Monaco cancels its pending async work (diffing, word highlights…) when an editor is disposed and
 * rejects those promises with an Error named "Canceled" that nobody awaits. That is harmless but
 * shows up as an unhandled rejection; swallow exactly that error, once per page.
 */
function installCancelGuard() {
  if (cancelGuardInstalled || typeof window === "undefined") return;
  cancelGuardInstalled = true;
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { name?: unknown; message?: unknown } | null;
    if (reason?.name === "Canceled" && reason?.message === "Canceled") event.preventDefault();
  });
}

/** Register the Mnemo Monaco themes. Pass as `beforeMount` to Editor/DiffEditor. */
export function defineMonacoThemes(monaco: Monaco) {
  installCancelGuard();
  monaco.editor.defineTheme(MONACO_THEME.dark, {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#181b21",
      "editor.lineHighlightBackground": "#20242c",
      "editorGutter.background": "#181b21",
    },
  });
  monaco.editor.defineTheme(MONACO_THEME.light, {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#ffffff",
      "editorGutter.background": "#ffffff",
    },
  });
}

/** Current Monaco theme name, following next-themes (dark unless the user chose light). */
export function useMonacoTheme(): string {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "light" ? MONACO_THEME.light : MONACO_THEME.dark;
}
