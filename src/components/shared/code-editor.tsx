"use client";

import dynamic from "next/dynamic";
import type { EditorProps } from "@monaco-editor/react";

import { Skeleton } from "@/components/ui/skeleton";
import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";

import { defineMonacoThemes, useMonacoTheme } from "./monaco-theme";

/** Placeholder shown while the Monaco bundle loads. Fills its container. */
export function CodeEditorSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-full w-full flex-col gap-2 bg-card p-3", className)} aria-hidden>
      <Skeleton className="h-3.5 w-2/5" />
      <Skeleton className="h-3.5 w-3/5" />
      <Skeleton className="h-3.5 w-1/2" />
      <Skeleton className="h-3.5 w-1/3" />
    </div>
  );
}

// Monaco touches `window`, so it must never render on the server.
const MonacoEditor = dynamic(() => import("@monaco-editor/react").then((m) => m.Editor), {
  ssr: false,
  loading: () => <CodeEditorSkeleton />,
});

export type MonacoOptions = NonNullable<EditorProps["options"]>;

export type CodeEditorProps = {
  /** Mnemo language id; mapped to Monaco's language and indentation settings. */
  language: Language;
  value: string;
  /** Called with the full new contents on every edit. */
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** CSS height (number = px). Default 320. */
  height?: number | string;
  className?: string;
  /** Extra Monaco options, merged over Mnemo's defaults. */
  options?: MonacoOptions;
  /** Accessible label for the editor. Default "Code editor". */
  ariaLabel?: string;
};

/** Mnemo's default editor options: calm, compact and usable on phones. */
export function defaultEditorOptions(language: Language, readOnly: boolean): MonacoOptions {
  return {
    readOnly,
    domReadOnly: readOnly,
    tabSize: LANGUAGES[language].tabSize,
    insertSpaces: true,
    detectIndentation: false,
    fontSize: 14,
    lineHeight: 21,
    minimap: { enabled: false },
    wordWrap: "on",
    scrollBeyondLastLine: false,
    automaticLayout: true,
    padding: { top: 12, bottom: 12 },
    lineNumbersMinChars: 3,
    folding: false,
    glyphMargin: false,
    renderLineHighlight: readOnly ? "none" : "line",
    overviewRulerLanes: 0,
    scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 10 },
    fixedOverflowWidgets: true,
    contextmenu: !readOnly,
  };
}

/**
 * Monaco code editor, lazy-loaded on the client with a skeleton fallback.
 * Theme follows the app theme; indentation follows `LANGUAGES[language]`
 * (Python 3 / Python 2 4 spaces, C++ 2 spaces).
 *
 * @example
 * const { language } = useLanguage();
 * const [code, setCode] = useState(starter);
 * <CodeEditor language={language} value={code} onChange={setCode} height={400} />
 */
export function CodeEditor({
  language,
  value,
  onChange,
  readOnly = false,
  height = 320,
  className,
  options,
  ariaLabel = "Code editor",
}: CodeEditorProps) {
  const theme = useMonacoTheme();
  return (
    <div
      className={cn("overflow-hidden rounded-lg border bg-card", className)}
      style={{ height }}
    >
      <MonacoEditor
        height="100%"
        language={LANGUAGES[language].monacoId}
        value={value}
        onChange={(next) => onChange?.(next ?? "")}
        theme={theme}
        beforeMount={defineMonacoThemes}
        loading={<CodeEditorSkeleton />}
        options={{ ariaLabel, ...defaultEditorOptions(language, readOnly), ...options }}
      />
    </div>
  );
}
