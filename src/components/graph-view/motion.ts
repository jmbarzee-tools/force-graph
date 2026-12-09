/** Whether the user asks for reduced motion: then nothing animates that need not. */
export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
