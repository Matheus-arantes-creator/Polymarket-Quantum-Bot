import { useEffect, useState } from "react";

export function usePath(): string {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return path;
}

export function navigate(to: string): void {
  const url = new URL(to, window.location.origin);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const same = url.pathname === window.location.pathname;
  if (!same) {
    window.history.pushState({}, "", next);
    window.dispatchEvent(new PopStateEvent("popstate"));
  } else if (url.hash) {
    window.history.pushState({}, "", next);
  }
  if (url.hash) {
    window.setTimeout(() => {
      document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
    }, same ? 0 : 40);
    return;
  }
  window.scrollTo(0, 0);
}
