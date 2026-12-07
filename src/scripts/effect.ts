export type Effect = {
  // Colors change immediately into or out of this effect, below a layer that fades out (fx.ts).
  snapColors?: boolean;
  // Attach listeners to `signal`. It aborts before `leave` runs.
  enter?: (signal: AbortSignal) => void | Promise<void>;
  leave?: () => void;
};
