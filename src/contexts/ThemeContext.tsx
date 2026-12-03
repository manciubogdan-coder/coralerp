import React, { createContext, useContext, useEffect, useMemo } from "react";
import { useAuth } from "./AuthContext";

export type ThemeMode = "light" | "dark" | "auto";
export type ThemePalette = "coral" | "blue" | "green" | "violet" | "mocha";
/** "modern" = dark cockpit look (default for everyone), "classic" = the previous look. */
export type ThemeStyle = "modern" | "classic";

const STYLE_EVENT = "coral-theme-style";
const styleKey = (userId?: string | null) => `coral.themeStyle.${userId || "anon"}`;

export const readThemeStyle = (userId?: string | null): ThemeStyle => {
  try {
    return localStorage.getItem(styleKey(userId)) === "classic" ? "classic" : "modern";
  } catch {
    return "modern";
  }
};

export const saveThemeStyle = (userId: string | null | undefined, style: ThemeStyle) => {
  try { localStorage.setItem(styleKey(userId), style); } catch { /* ignore */ }
  window.dispatchEvent(new Event(STYLE_EVENT));
};

interface ThemeContextValue {
  mode: ThemeMode;
  palette: ThemePalette;
  chatBackground: string | null;
  style: ThemeStyle;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "auto",
  palette: "coral",
  chatBackground: null,
  style: "modern",
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, user } = useAuth();
  const userId = (user as any)?.id ?? null;
  const [style, setStyle] = React.useState<ThemeStyle>(() => readThemeStyle(userId));
  useEffect(() => {
    const sync = () => setStyle(readThemeStyle(userId));
    sync();
    window.addEventListener(STYLE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(STYLE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  useEffect(() => {
    document.documentElement.setAttribute("data-style", style);
  }, [style]);

  const mode: ThemeMode = (profile as any)?.theme_mode || "auto";
  const palette: ThemePalette = (profile as any)?.theme_palette || "coral";
  const chatBackground: string | null = (profile as any)?.chat_background || null;

  // Apply palette on <html>
  useEffect(() => {
    const html = document.documentElement;
    if (palette === "coral") {
      html.removeAttribute("data-palette");
    } else {
      html.setAttribute("data-palette", palette);
    }
  }, [palette]);

  // Apply light/dark/auto
  useEffect(() => {
    const html = document.documentElement;
    const apply = (isDark: boolean) => {
      if (isDark) html.classList.add("dark");
      else html.classList.remove("dark");
    };

    if (style === "modern") apply(true);
    else if (mode === "dark") apply(true);
    else if (mode === "light") apply(false);
    else {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [mode, style]);

  const value = useMemo(
    () => ({ mode, palette, chatBackground, style }),
    [mode, palette, chatBackground, style]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
