import { useEffect, type RefObject } from 'react';

export const shellSpring = { type: 'spring', stiffness: 420, damping: 34 } as const;
export const dockProximitySpring = { mass: 0.1, stiffness: 170, damping: 14 };

type Scope = RefObject<HTMLElement | null>;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useDeckEntrance(scope: Scope, dependencies: unknown[] = []) {
  useEffect(() => {
    if (reduced() || !scope.current?.getClientRects().length) return;
    const cards = Array.from(scope.current.querySelectorAll<HTMLElement>('[data-motion="card"]'));
    const animations = cards.map((card, i) =>
      card.animate(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        {
          duration: 240,
          delay: i * 40,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      ),
    );
    return () => {
      for (const anim of animations) anim.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);
}
