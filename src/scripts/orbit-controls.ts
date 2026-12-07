// Orbit pointer controls: left drag orbits, right or middle drag pans, a press on a drawn link
// follows it, double click resets. Pointer lock lets a drag run past the screen edge; where it's
// refused (touch, or Chrome's cooldown after Esc) capture still tracks it.
import type { OrbitScene } from './orbit3d';
import { still, tween } from './motion';

const root = document.documentElement;
const SKIP = 'input, a, .axis, .fx';

// Camera angles in degrees, shared with the entry and exit animations in orbit.ts.
export const view = { yaw: 0, pitch: 0 };

// Spins of many turns unwind by the short way.
export const normalizeYaw = (yaw: number) => ((((yaw + 180) % 360) + 360) % 360) - 180;

type Gesture =
  | { kind: 'idle' }
  // A left press on a drawn link follows it on release, unless it moves far enough to be a drag.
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
      /* pointer already gone */
    }
    if (e.pointerType === 'mouse') {
      try {
        Promise.resolve(root.requestPointerLock()).catch(() => {});
      } catch {
        /* unsupported */
      }
    }
  };

  // Ends any gesture without following a link. Also the Esc path: the lock drops without a pointerup.
  const endGesture = () => {
    const g = gesture;
    gesture = { kind: 'idle' };
    if (g.kind !== 'drag') return;
    root.classList.remove('fx-orbit-dragging');
    if (document.pointerLockElement) document.exitPointerLock();
    if (g.mode === 'orbit' && !still && (vel.yaw || vel.pitch)) spinFrame = requestAnimationFrame(coast);
  };

  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest(SKIP)) return;
    if (e.button > 2) return;
    e.preventDefault();
    const a = e.button === 0 ? scene.linkAt(e.clientX, e.clientY) : null;
    if (a) gesture = { kind: 'press', a, x: e.clientX, y: e.clientY };
    else startDrag(e);
  };

  // Extra buttons on an active pointer arrive as moves with new `buttons`, not as pointerdowns.
  const onMove = (e: PointerEvent) => {
    if (gesture.kind === 'press') {
      if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5) return;
      startDrag(e);
    }
    if (gesture.kind !== 'drag') {
      if (e.pointerType === 'mouse') root.classList.toggle('fx-orbit-link', !!scene.linkAt(e.clientX, e.clientY));
      return;
    }
    // Pressing right or middle during a left drag pauses the orbit and pans until it's released.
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
    // Release speed in deg per frame, capped so a flick spins rather than blurs.
    const cap = (v: number) => Math.max(-1.5, Math.min(1.5, v));
    vel = { yaw: cap(dx * 0.25), pitch: cap(-dy * 0.25) };
    render();
  };

  const onUp = (e: PointerEvent) => {
    if (gesture.kind === 'press') {
      const { a } = gesture;
      gesture = { kind: 'idle' };
      // Synthetic click on the real (hidden) anchor keeps modifier keys, target and rel.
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
    if ((e.target as Element).closest(SKIP)) return;
    cancelAnimationFrame(spinFrame);
    const from = { yaw: normalizeYaw(view.yaw), pitch: view.pitch, pan: scene.pan.clone() };
    stopReset();
    stopReset = tween(500, (k) => {
      view.yaw = from.yaw * (1 - k);
      view.pitch = from.pitch * (1 - k);
      scene.pan.copy(from.pan).multiplyScalar(1 - k);
      render();
    });
  };

  addEventListener('pointerdown', onDown, { signal });
  addEventListener('pointermove', onMove, { signal });
  addEventListener('pointerup', onUp, { signal });
  addEventListener('pointercancel', endGesture, { signal });
  addEventListener('dblclick', onReset, { signal });
  document.addEventListener('pointerlockchange', () => document.pointerLockElement || endGesture(), { signal });
  // Windows and Linux start autoscroll from the middle button's mousedown.
  addEventListener('mousedown', (e) => e.button === 1 && !(e.target as Element).closest(SKIP) && e.preventDefault(), { signal });
  addEventListener('contextmenu', (e) => !(e.target as Element).closest(SKIP) && e.preventDefault(), { signal });

  // Stops motion and drops any gesture without coasting or following a link.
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
