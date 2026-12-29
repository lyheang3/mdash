import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type { RefObject } from 'react';

gsap.registerPlugin(useGSAP);

type Scope = RefObject<HTMLElement | null>;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useDeckEntrance(scope: Scope, dependencies: unknown[] = []) {
  useGSAP(
    () => {
      if (reduced() || !scope.current?.getClientRects().length) return;
      const cards = scope.current.querySelectorAll('[data-motion="card"]');
      if (!cards.length) return;
      gsap.fromTo(
        cards,
        { opacity: 0, y: 6 },
        {
          opacity: 1,
          y: 0,
          duration: 0.25,
          stagger: 0.04,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      );
    },
    { scope, dependencies, revertOnUpdate: true },
  );
}
