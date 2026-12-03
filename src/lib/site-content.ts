export const publicContentPaths = new Set([
  "/",
  "/apply",
  "/contact",
  "/terms",
  "/policies",
  "/policies/governance",
  "/policies/community-standards",
  "/policies/event-prize",
  "/auth",
  "/forgot-password",
  "/reset-password",
]);

export function isPublicContentPath(routePath: string) {
  return publicContentPaths.has(routePath);
}

export function clampUnit(value: number) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** A deterministic DOM path that can be used to find the marked element later. */
export function elementSelector(element: Element): string {
  if (element.id) return `#${CSS.escape(element.id)}`;
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current !== document.body && current !== document.documentElement) {
    const parent: Element | null = current.parentElement;
    if (!parent) break;
    const tag = current.tagName.toLowerCase();
    const siblings = Array.from(parent.children).filter((child) => child.tagName === current!.tagName);
    const index = siblings.indexOf(current) + 1;
    parts.unshift(`${tag}:nth-of-type(${Math.max(1, index)})`);
    current = parent;
  }
  return parts.join(" > ") || "body";
}

export function markAnchorText(element: Element) {
  const content = element.textContent?.trim().replace(/\s+/g, " ")
    || element.getAttribute("alt")?.trim()
    || element.getAttribute("aria-label")?.trim()
    || element.tagName.toLowerCase();
  return (content || "element").slice(0, 500);
}
