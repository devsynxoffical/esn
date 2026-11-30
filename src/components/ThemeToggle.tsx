"use client";

import { Moon, Sun } from "lucide-react";
import { THEME_KEY } from "@/lib/theme";


/** Switches between the dark orange theme and the light blue theme. Saved per browser. */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch light or dark theme"
      title="Switch light or dark theme"
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-line bg-panel text-mute transition hover:text-fg ${className}`}
    >
      {/* both icons render; CSS shows the right one, so there is no hydration mismatch */}
      <Moon size={17} className="theme-icon-moon" />
      <Sun size={17} className="theme-icon-sun" />
    </button>
  );
}
