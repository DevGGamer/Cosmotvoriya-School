import { useEffect, type ReactNode } from "react";

/** Dark-only platform: always apply the dark theme class on <html>. */
export function DarkThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("dark");
    root.classList.remove("light");
  }, []);
  return <>{children}</>;
}
