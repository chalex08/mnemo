"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Dark/light toggle. Icons are swapped with the `dark:` variant (not JS state),
 * so the button renders identically on the server and the client.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={className}
          onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
        >
          <SunIcon className="hidden dark:block" />
          <MoonIcon className="dark:hidden" />
          <span className="sr-only">Toggle light/dark theme</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Toggle theme</TooltipContent>
    </Tooltip>
  );
}
