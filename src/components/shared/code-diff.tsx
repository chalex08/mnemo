"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import type { DiffEditorProps, DiffOnMount } from "@monaco-editor/react";

import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";

import { CodeEditorSkeleton } from "./code-editor";
import { defineMonacoThemes, useMonacoTheme } from "./monaco-theme";
import { useMediaQuery } from "./use-media-query";

const MonacoDiffEditor = dynamic(
  () => import("@monaco-editor/react").then((m) => m.DiffEditor),
  { ssr: false, loading: () => <CodeEditorSkeleton /> },
);

export type CodeDiffProps = {
  /** Left / "before" text, e.g. the reference template. */
  original: string;
  /** Right / "after" text, e.g. the user's attempt. */
  modified: string;
  language: Language;
  /** CSS height (number = px). Default 320. */
  height?: number | string;
  /**
   * Force side-by-side (true) or inline (false). Default: side-by-side from
   * 768px wide, inline below that.
   */
  sideBySide?: boolean;
  className?: string;
  /** Extra Monaco diff options, merged over the defaults. */
  options?: NonNullable<DiffEditorProps["options"]>;
};

/**
 * Read-only Monaco diff viewer (lazy-loaded, client only), e.g. for comparing
 * a drill attempt against the reference template.
 *
 * @example
 * <CodeDiff original={template.code} modified={attempt.code} language="python" />
 */
export function CodeDiff({
  original,
  modified,
  language,
  height = 320,
  sideBySide,
  className,
  options,
}: CodeDiffProps) {
  const theme = useMonacoTheme();
  const isWide = useMediaQuery("(min-width: 768px)");
  const renderSideBySide = sideBySide ?? isWide;

  // @monaco-editor/react disposes the text models before the diff widget lets go of them, which
  // throws "TextModel got disposed before DiffEditorWidget model got reset" on unmount. Keep the
  // models (keepCurrent*Model) and dispose them ourselves once the editor itself is gone.
  const models = useRef<{ dispose(): void }[]>([]);
  const onMount: DiffOnMount = (editor) => {
    const model = editor.getModel();
    models.current = model ? [model.original, model.modified] : [];
  };
  useEffect(
    () => () => {
      const toDispose = models.current;
      models.current = [];
      setTimeout(() => toDispose.forEach((m) => m.dispose()), 0);
    },
    [],
  );

  return (
    <div
      className={cn("overflow-hidden rounded-lg border bg-card", className)}
      style={{ height }}
    >
      <MonacoDiffEditor
        height="100%"
        language={LANGUAGES[language].monacoId}
        original={original}
        modified={modified}
        theme={theme}
        beforeMount={defineMonacoThemes}
        onMount={onMount}
        keepCurrentOriginalModel
        keepCurrentModifiedModel
        loading={<CodeEditorSkeleton />}
        options={{
          readOnly: true,
          originalEditable: false,
          domReadOnly: true,
          renderSideBySide,
          useInlineViewWhenSpaceIsLimited: false,
          fontSize: 14,
          lineHeight: 21,
          minimap: { enabled: false },
          wordWrap: "on",
          scrollBeyondLastLine: false,
          automaticLayout: true,
          lineNumbersMinChars: 3,
          folding: false,
          glyphMargin: false,
          renderOverviewRuler: false,
          scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 10 },
          ...options,
        }}
      />
    </div>
  );
}
