"use client";

import * as React from "react";

export type Theme = "light" | "dark";
type Preference = Theme | "system";

type ThemeContextValue = {
  /** The active theme, resolved from the user's preference (system → actual system value). */
  theme: Theme;
  /** The user's stated preference, which may be "system". */
  preference: Preference;
  setPreference: (next: Preference) => void;
  toggle: () => void;
};

const STORAGE_KEY = "arcive:theme";
const ThemeContext = React.createContext<ThemeContextValue | null>(null);

function systemTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function readPreference(): Preference {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark" || stored === "system") return stored;
  return "dark";
}

function applyThemeClass(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;
}

const PREFERENCE_EVENT = "arcive:theme-change";

function subscribe(callback: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: light)");
  window.addEventListener(PREFERENCE_EVENT, callback);
  window.addEventListener("storage", callback);
  mq.addEventListener("change", callback);
  return () => {
    window.removeEventListener(PREFERENCE_EVENT, callback);
    window.removeEventListener("storage", callback);
    mq.removeEventListener("change", callback);
  };
}

// The server always renders "dark"; useSyncExternalStore swaps to the stored value right after
// hydration without a mismatch warning. The inline ThemeScript has already set the html class.
const getServerPreference = (): Preference => "dark";
const getServerSystem = (): Theme => "dark";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preference = React.useSyncExternalStore(subscribe, readPreference, getServerPreference);
  const system = React.useSyncExternalStore(subscribe, systemTheme, getServerSystem);
  const resolved: Theme = preference === "system" ? system : preference;

  React.useEffect(() => {
    // Read the live value rather than `resolved`: on the hydration pass `resolved` is still the
    // server default and would briefly flip a light-mode page to dark.
    const live = readPreference();
    applyThemeClass(live === "system" ? systemTheme() : live);
  }, [resolved]);

  const setPreference = React.useCallback((next: Preference) => {
    window.localStorage.setItem(STORAGE_KEY, next);
    window.dispatchEvent(new Event(PREFERENCE_EVENT));
  }, []);

  const toggle = React.useCallback(() => {
    setPreference(resolved === "light" ? "dark" : "light");
  }, [resolved, setPreference]);

  const value = React.useMemo(
    () => ({ theme: resolved, preference, setPreference, toggle }),
    [resolved, preference, setPreference, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = React.useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside <ThemeProvider>");
  return value;
}

/**
 * Inline <script> that runs before React hydrates. Reads the stored preference and sets the html class,
 * so dark mode doesn't flash to light on reload.
 */
export function ThemeScript() {
  const js = `
    (function() {
      try {
        var stored = localStorage.getItem('${STORAGE_KEY}') || 'dark';
        var sys = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        var t = stored === 'system' ? sys : stored;
        document.documentElement.classList.remove('light','dark');
        document.documentElement.classList.add(t);
        document.documentElement.style.colorScheme = t;
      } catch (e) {}
    })();
  `;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}
