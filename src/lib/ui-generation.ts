type Variant = 'ui' | 'generation' | 'scan';

export function playGeneration(target: HTMLElement | null, variant: Variant) {
  if (!target || typeof window === 'undefined' || !window.matchMedia) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) return;

  let run: { cancel(): void; finished: Promise<void> } | undefined;
  let cancelled = false;
  function cancel() {
    cancelled = true;
    run?.cancel();
    reduced.removeEventListener('change', cancel);
    window.removeEventListener('hashchange', cancel);
  }
  reduced.addEventListener('change', cancel);
  window.addEventListener('hashchange', cancel);
  void (async () => {
    try {
      await document.fonts.ready;
      const url = '/vendor/ui-generation/ui-generation.js';
      const { generate } = await import(/* @vite-ignore */ url);
      if (cancelled || !target.isConnected || !target.getClientRects().length) return;
      run = generate(target, variant === 'scan'
        ? { variant, loop: false, sweeps: 1, duration: 2000 }
        : { variant, duration: variant === 'generation' ? 1650 : 2400 });
      await run?.finished;
    } catch {
      run?.cancel();
    } finally {
      reduced.removeEventListener('change', cancel);
      window.removeEventListener('hashchange', cancel);
    }
  })();
  return cancel;
}
