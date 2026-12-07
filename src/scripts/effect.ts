export type Effect = {
  // Color changes into or out of this effect switch at once under a fading layer (see fx.ts).
  snapColors?: boolean;
  // Listeners belong on `signal`; it aborts before `leave` runs.
  enter?: (signal: AbortSignal) => void | Promise<void>;
  leave?: () => void;
};
