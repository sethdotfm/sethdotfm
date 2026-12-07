// Pointer lock lets a drag continue past the screen edge. If the browser refuses the lock (touch,
// or Chrome just after Esc), pointer capture continues to track the drag.
import type { OrbitScene } from './orbit3d';
import { still, tween } from './motion';

const root = document.documentElement;
// The sliders and the real links keep their own pointer behavior.
const skipped = (e: Event) => !!(e.target as Element).closest('input, a, .axis, .fx');

// Camera angles in degrees. orbit.ts also uses them for the entry and exit animations.
export const view = { yaw: 0, pitch: 0 };

// After many turns, the yaw goes back the short way.
const normalizeYaw = (yaw: number) => ((((yaw + 180) % 360) + 360) % 360) - 180;

// k goes from 0 to 1. The start angle is the camera angle at the time of the call.
export const towardHome = (scene: OrbitScene) => {
  const from = { yaw: normalizeYaw(view.yaw), pitch: view.pitch, pan: scene.pan.clone() };
  return (k: number) => {
    view.yaw = from.yaw * (1 - k);
    view.pitch = from.pitch * (1 - k);
    scene.pan.copy(from.pan).multiplyScalar(1 - k);
  };
};

type Gesture =
  | { kind: 'idle' }
  // A left press on a link in the scene opens the link on release. If the pointer moves far, it is a drag.
  | { kind: 'press'; a: HTMLAnchorElement; x: number; y: number }
  | { kind: 'drag'; mode: 'orbit' | 'pan' };

export function bindOrbitControls(signal: AbortSignal, scene: OrbitScene, render: () => void) {
  let gesture: Gesture = { kind: 'idle' };
  let vel = { yaw: 0, pitch: 0 };
  let spinFrame = 0;
  let stopReset = () => {};

  const clampPitch = (p: number) => Math.max(-60, Math.min(60, p));

  const coast = () => {
    if (gesture.kind === 'drag') return;
    vel.yaw *= 0.9;
    vel.pitch *= 0.9;
    view.yaw += vel.yaw;
    view.pitch = clampPitch(view.pitch + vel.pitch);
    render();
    if (Math.abs(vel.yaw) + Math.abs(vel.pitch) > 0.02) spinFrame = requestAnimationFrame(coast);
  };

  const startDrag = (e: PointerEvent) => {
    gesture = { kind: 'drag', mode: e.button === 0 || e.buttons & 1 ? 'orbit' : 'pan' };
    stopReset();
    cancelAnimationFrame(spinFrame);
    vel = { yaw: 0, pitch: 0 };
    root.classList.remove('fx-orbit-link');
    root.classList.add('fx-orbit-dragging');
    try {
      (e.target as Element).setPointerCapture(e.pointerId);
    } catch {
      /* The pointer is already gone. */
    }
    if (e.pointerType === 'mouse') {
      try {
        Promise.resolve(root.requestPointerLock()).catch(() => {});
      } catch {
        /* No pointer lock in this browser. */
      }
    }
  };

  // Does not open a link. Esc also uses this path, because the lock ends without a pointerup.
  const endGesture = () => {
    const g = gesture;
    gesture = { kind: 'idle' };
    if (g.kind !== 'drag') return;
    root.classList.remove('fx-orbit-dragging');
    if (document.pointerLockElement) document.exitPointerLock();
    if (g.mode === 'orbit' && !still && (vel.yaw || vel.pitch)) spinFrame = requestAnimationFrame(coast);
  };

  const onDown = (e: PointerEvent) => {
    if (skipped(e) || e.button > 2) return;
    e.preventDefault();
    const a = e.button === 0 ? scene.linkAt(e.clientX, e.clientY) : null;
    if (a) gesture = { kind: 'press', a, x: e.clientX, y: e.clientY };
    else startDrag(e);
  };

  // Extra buttons on an active pointer come as moves with new `buttons`, not as pointerdowns.
  const onMove = (e: PointerEvent) => {
    if (gesture.kind === 'press') {
      if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5) return;
      startDrag(e);
    }
    if (gesture.kind !== 'drag') {
      if (e.pointerType === 'mouse') root.classList.toggle('fx-orbit-link', !!scene.linkAt(e.clientX, e.clientY));
      return;
    }
    if (e.buttons & 6) gesture.mode = 'pan';
    else if (e.buttons & 1) gesture.mode = 'orbit';
    const dx = e.movementX;
    const dy = e.movementY;
    if (gesture.mode === 'pan') {
      vel = { yaw: 0, pitch: 0 };
      scene.panBy(dx, dy);
      render();
      return;
    }
    view.yaw += dx * 0.25;
    view.pitch = clampPitch(view.pitch - dy * 0.25);
    // Release speed in degrees per frame. The cap makes a fast flick spin, not blur.
    const cap = (v: number) => Math.max(-1.5, Math.min(1.5, v));
    vel = { yaw: cap(dx * 0.25), pitch: cap(-dy * 0.25) };
    render();
  };

  const onUp = (e: PointerEvent) => {
    if (gesture.kind === 'press') {
      const { a } = gesture;
      gesture = { kind: 'idle' };
      // A synthetic click on the real, hidden anchor keeps the modifier keys, target and rel.
      a.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        }),
      );
      return;
    }
    endGesture();
  };

  const onReset = (e: MouseEvent) => {
    if (skipped(e)) return;
    cancelAnimationFrame(spinFrame);
    const home = towardHome(scene);
    stopReset();
    stopReset = tween(500, (k) => {
      home(k);
      render();
    });
  };

  addEventListener('pointerdown', onDown, { signal });
  addEventListener('pointermove', onMove, { signal });
  addEventListener('pointerup', onUp, { signal });
  addEventListener('pointercancel', endGesture, { signal });
  addEventListener('dblclick', onReset, { signal });
  document.addEventListener('pointerlockchange', () => document.pointerLockElement || endGesture(), { signal });
  // On Windows and Linux, a middle-button mousedown starts autoscroll.
  addEventListener('mousedown', (e) => e.button === 1 && !skipped(e) && e.preventDefault(), { signal });
  addEventListener('contextmenu', (e) => !skipped(e) && e.preventDefault(), { signal });

  return {
    stop() {
      cancelAnimationFrame(spinFrame);
      stopReset();
      gesture = { kind: 'idle' };
      if (document.pointerLockElement) document.exitPointerLock();
      root.classList.remove('fx-orbit-dragging', 'fx-orbit-link');
    },
  };
}
