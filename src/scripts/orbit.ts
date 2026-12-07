// Orbit: layers at depth around one world point; drag orbits the camera (orbit-controls.ts).
// Entering lifts the flat page into depth; leaving settles the view back to front-on and
// flattens it, then hands back to the DOM.
import type { Effect } from './effect';
import { tween } from './motion';
import { bindOrbitControls, normalizeYaw, view } from './orbit-controls';
import type { OrbitLayer, OrbitScene } from './orbit3d';

const root = document.documentElement;

// Layers declare their depth in markup (data-orbit-z, data-orbit-depth) and CSS hides them by
// the same attribute. Depth is px, positive toward the viewer; `depth` is how thick the solids
// are. The sliders are not layers, so they stay flat and usable.
const pageLayers = (): OrbitLayer[] =>
  [...document.querySelectorAll<HTMLElement>('[data-orbit-z]')].map((el) => ({
    el,
    z: Number(el.dataset.orbitZ),
    depth: Number(el.dataset.orbitDepth),
  }));

let stage: OrbitScene | null = null;
let controls: ReturnType<typeof bindOrbitControls> | null = null;
let stopLift = () => {};
let exiting: OrbitScene | null = null;
let exitScroll: AbortController | null = null;
let rebuildFrame = 0;

const render = () => stage?.render(view.yaw, view.pitch);

// Overlapping rebuilds collapse into the latest one.
const queueRebuild = (build: (scene: OrbitScene) => Promise<void>) => {
  cancelAnimationFrame(rebuildFrame);
  rebuildFrame = requestAnimationFrame(async () => {
    if (stage) await build(stage);
    render();
  });
};
const rebuild = () => queueRebuild((s) => s.rebuild());
const reweight = () => queueRebuild((s) => s.reweight());

const finishExit = () => {
  exitScroll?.abort();
  exitScroll = null;
  exiting?.dispose();
  exiting = null;
  if (!stage) root.classList.remove('fx-orbit-ready');
};

export const orbit: Effect = {
  async enter(signal) {
    stopLift();
    finishExit();
    view.yaw = 0;
    view.pitch = 0;
    const { OrbitScene } = await import('./orbit3d');
    if (signal.aborted) return;
    const scene = new OrbitScene(pageLayers());
    stage = scene;
    scene.lift = 0;
    await scene.rebuild();
    if (scene.disposed || stage !== scene) return;
    render();
    // Swap the page for the canvas only once the canvas can stand in for it.
    root.classList.add('fx-orbit-ready');
    stopLift = tween(800, (k) => {
      scene.lift = k;
      render();
    });
    controls = bindOrbitControls(signal, scene, render);
    addEventListener('scroll', render, { passive: true, signal });
    addEventListener('resize', rebuild, { signal });
    document.getElementById('weight')?.addEventListener('input', reweight, { signal });
  },
  leave() {
    cancelAnimationFrame(rebuildFrame);
    controls?.stop();
    controls = null;
    const scene = stage;
    stage = null;
    if (!scene || !root.classList.contains('fx-orbit-ready')) {
      scene?.dispose();
      root.classList.remove('fx-orbit-ready');
      return;
    }
    exiting = scene;
    const from = { yaw: normalizeYaw(view.yaw), pitch: view.pitch, lift: scene.lift, pan: scene.pan.clone() };
    const draw = () => scene.render(view.yaw, view.pitch);
    exitScroll = new AbortController();
    addEventListener('scroll', draw, { passive: true, signal: exitScroll.signal });
    stopLift();
    stopLift = tween(
      600,
      (k) => {
        view.yaw = from.yaw * (1 - k);
        view.pitch = from.pitch * (1 - k);
        scene.pan.copy(from.pan).multiplyScalar(1 - k);
        scene.lift = from.lift * (1 - k);
        draw();
      },
      () => {
        view.yaw = 0;
        view.pitch = 0;
        finishExit();
      },
    );
  },
};
