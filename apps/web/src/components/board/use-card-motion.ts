"use client";

import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

const CARD = '[data-testid="board-card"]';
const MOVE = { duration: 320, easing: "cubic-bezier(0.2, 0, 0, 1)" };
const APPEAR = { duration: 220, easing: "ease-out" };

function positions(root: HTMLElement | null): Map<string, DOMRect> {
  const found = new Map<string, DOMRect>();
  for (const card of root?.querySelectorAll<HTMLElement>(CARD) ?? []) {
    if (card.dataset.slug) found.set(card.dataset.slug, card.getBoundingClientRect());
  }
  return found;
}

const visible = (rect: DOMRect | undefined) => Boolean(rect && rect.width > 0 && rect.height > 0);

/**
 * Slides each card from where it was to where it is after a change of status. Call the returned
 * function just before the change. After the next render, each card that moved plays a short
 * animation from its old place, so a card glides to its new column and the others close the gap.
 * Nothing moves if the device asks for reduced motion.
 */
export function useCardMotion(root: RefObject<HTMLElement | null>): () => void {
  const before = useRef<Map<string, DOMRect> | null>(null);

  const capture = useCallback(() => {
    before.current = positions(root.current);
  }, [root]);

  useLayoutEffect(() => {
    const old = before.current;
    if (!old) return;
    before.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    for (const card of root.current?.querySelectorAll<HTMLElement>(CARD) ?? []) {
      const from = old.get(card.dataset.slug ?? "");
      const to = card.getBoundingClientRect();
      if (!visible(to)) continue;
      if (!visible(from)) {
        card.animate(
          [
            { opacity: 0, transform: "scale(0.96)" },
            { opacity: 1, transform: "none" },
          ],
          APPEAR,
        );
        continue;
      }
      const dx = (from?.left ?? 0) - to.left;
      const dy = (from?.top ?? 0) - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      // The moving card goes over the cards that it passes.
      card.style.zIndex = "10";
      card
        .animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], MOVE)
        .finished.finally(() => card.style.removeProperty("z-index"));
    }
  });

  return capture;
}
