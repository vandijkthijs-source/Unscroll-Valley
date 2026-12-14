// Beoordeel volle seconden. Eén hapering bij het laden mag de resolutie niet verlagen.
export function frameBudget() {
  let frames = 0, seconds = 0, slow = 0, fast = 0;
  let ceiling = 2;
  return (dt: number, dpr: number) => {
    if (dt <= 0 || dt > .5) {
      frames = seconds = slow = fast = 0;
      return;
    }
    frames++;
    seconds += dt;
    if (seconds < 1) return;
    const fps = frames / seconds;
    frames = seconds = 0;
    slow = fps < 50 ? slow + 1 : 0;
    fast = fps >= 58 ? fast + 1 : 0;
    if (slow >= 2) {
      ceiling = Math.max(.85, Math.min(ceiling, dpr) - .25);
      slow = 0;
    } else if (fast >= 8) {
      ceiling = Math.min(2, ceiling + .25);
      fast = 0;
    }
    return { fps: Math.round(fps), ceiling };
  };
}
