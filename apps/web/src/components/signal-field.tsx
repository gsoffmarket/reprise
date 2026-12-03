"use client";

// Two ASCII-character animations in the style's electric blue: a drifting field behind the hero, and a
// strip that replays one recovery (send, failure, Reactive loop, delivery) across the three chains.
// Both draw to a canvas on a monospace grid, cap their frame rate, stop when off-screen or when the tab
// is hidden, and render one still frame for visitors who prefer reduced motion.
import { useEffect, useRef } from "react";

const COBALT = "#4141fc";
const PERIWINKLE = "#8b8bfe";
const LIME = "#7fd579";
const AMBER = "#e8b04b";
const MUTED = "#a1a1a1";
const FRAME_MS = 1000 / 24;
const RAMP = " .·:;=+*#%@";

// Canvas text cannot read CSS variables, so the served monospace family is resolved once at runtime.
let mono = "ui-monospace, monospace";

type Draw = (context: CanvasRenderingContext2D, width: number, height: number, seconds: number) => void;

/** useCanvas sizes a canvas to its box at device resolution and runs `draw` while it is visible. */
function useCanvas(draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const served = getComputedStyle(document.documentElement).getPropertyValue("--font-jetbrains").trim();
    if (served !== "") mono = `${served}, ui-monospace, monospace`;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    let last = 0;
    const start = performance.now();

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (still) draw(context, width, height, 5.4);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (!visible || document.hidden || now - last < FRAME_MS) return;
      last = now;
      draw(context, width, height, (now - start) / 1000);
    };

    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(canvas);
    resize();
    const viewObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    viewObserver.observe(canvas);
    if (!still) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      viewObserver.disconnect();
    };
  }, [draw]);
  return ref;
}

const CELL = 14;

const drawField: Draw = (context, width, height, t) => {
  context.clearRect(0, 0, width, height);
  context.font = `12px ${mono}`;
  context.textBaseline = "top";
  // Cobalt, from the same blue family: pure #0000ff glyphs are too dark to read on near-black.
  context.fillStyle = COBALT;
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      // Layered slow waves give an organic, drifting density without a noise library.
      const wave =
        Math.sin(column * 0.09 + t * 0.35) + Math.sin(row * 0.13 - t * 0.27) + Math.sin((column + row) * 0.05 + t * 0.18) + Math.sin(column * 0.031 - row * 0.047 + t * 0.11);
      // Dense on the right, fading out behind the headline on the left.
      const reach = Math.min(1, Math.max(0, (column / columns - 0.28) * 1.6));
      const level = ((wave + 4) / 8) * reach;
      const index = Math.floor(level * RAMP.length * 1.15);
      const glyph = RAMP[Math.min(index, RAMP.length - 1)] ?? " ";
      if (glyph !== " ") context.fillText(glyph, column * CELL, row * CELL);
    }
  }
};

/** SignalField is the drifting ASCII texture behind the landing hero. Decorative only. */
export function SignalField({ className = "" }: { className?: string }) {
  const ref = useCanvas(drawField);
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}

// One recovery, replayed every CYCLE seconds.
const CYCLE = 8;
const phases = [
  { until: 2.2, text: "Ethereum Sepolia sends the message and enrolls it", short: "Sepolia sends and enrolls", color: PERIWINKLE },
  { until: 3.2, text: "Base Sepolia: the original delivery fails", short: "Base: delivery fails", color: AMBER },
  { until: 5.4, text: "Reactive Lasna reacts and asks Base to check again", short: "Lasna reacts, Base rechecks", color: PERIWINKLE },
  { until: 7.2, text: "Base Sepolia: the original message is delivered once", short: "Base: delivered once", color: LIME },
  { until: CYCLE, text: "Base Sepolia: the original message is delivered once", short: "Base: delivered once", color: LIME },
];

const ROUTE_CELL = 18;

const drawRoute: Draw = (context, width, height, seconds) => {
  const CELL = ROUTE_CELL;
  const t = seconds % CYCLE;
  context.clearRect(0, 0, width, height);
  context.font = `15px ${mono}`;
  context.textBaseline = "middle";
  const columns = Math.floor(width / CELL);
  const baseline = Math.round(height * 0.62 / CELL);
  const loopRow = Math.max(1, baseline - 4);
  const source = Math.round(columns * 0.12);
  const lasna = Math.round(columns * 0.5);
  const base = Math.round(columns * 0.88);
  const put = (column: number, row: number, glyph: string, color: string) => {
    context.fillStyle = color;
    context.fillText(glyph, column * CELL, row * CELL + CELL / 2);
  };

  // The rail between the chains, faint.
  for (let column = source; column <= base; column++) put(column, baseline, "·", "rgba(65,65,252,0.9)");
  // The Reactive loop from Base up to Lasna, faint.
  for (let row = loopRow; row < baseline; row++) put(base, row, ":", "rgba(65,65,252,0.7)");
  for (let column = lasna; column <= base; column++) put(column, loopRow, "·", "rgba(65,65,252,0.7)");

  const phase = phases.find((p) => t < p.until) ?? phases[phases.length - 1];
  // Packet travel, with a fading trail.
  const trail = (path: [number, number][], progress: number, color: string) => {
    const head = Math.floor(progress * (path.length - 1));
    for (let i = Math.max(0, head - 8); i <= head; i++) {
      const point = path[i];
      if (!point) continue;
      context.globalAlpha = 1 - (head - i) / 9;
      put(point[0], point[1], i === head ? "■" : "=", color);
    }
    context.globalAlpha = 1;
  };
  const rail: [number, number][] = [];
  for (let column = source; column <= base; column++) rail.push([column, baseline]);
  // Base reports to Lasna, and Lasna's callback comes back the same way: the loop never touches the
  // source rail, so it cannot be read as a second send.
  const loop: [number, number][] = [];
  for (let row = baseline - 1; row >= loopRow; row--) loop.push([base, row]);
  for (let column = base - 1; column >= lasna; column--) loop.push([column, loopRow]);
  for (let column = lasna + 1; column <= base; column++) loop.push([column, loopRow]);
  for (let row = loopRow + 1; row < baseline; row++) loop.push([base, row]);

  if (t < 2.2) trail(rail, t / 2.2, PERIWINKLE);
  if (t >= 3.2 && t < 5.4) trail(loop, (t - 3.2) / 2.2, PERIWINKLE);

  // Nodes.
  const node = (column: number, row: number, label: string, glyph: string, color: string, below: boolean) => {
    context.font = `24px ${mono}`;
    put(column, row, glyph, color);
    context.fillStyle = MUTED;
    context.font = `11px ${mono}`;
    const offset = context.measureText(label).width / 2;
    context.fillText(label, column * CELL + CELL / 2 - offset, (below ? row + 1.6 : row - 1.2) * CELL + CELL / 2);
    context.font = `15px ${mono}`;
  };
  const failed = t >= 2.2 && t < 5.4;
  const delivered = t >= 5.4;
  node(source, baseline, "SEPOLIA", "◆", PERIWINKLE, true);
  node(lasna, loopRow, "LASNA", "◆", t >= 3.2 && t < 5.4 ? LIME : PERIWINKLE, false);
  node(base, baseline, "BASE", delivered ? "✓" : failed ? "✕" : "◆", delivered ? LIME : failed ? AMBER : PERIWINKLE, true);

  // Caption.
  context.fillStyle = phase?.color ?? PERIWINKLE;
  context.font = `15px ${mono}`;
  context.fillText(`› ${(width < 560 ? phase?.short : phase?.text) ?? ""}`, source * CELL, Math.min(height - CELL, (baseline + 3.4) * CELL));
};

/** RouteStrip replays one recovery across the three chains. The text alternative is given alongside. */
export function RouteStrip({ className = "" }: { className?: string }) {
  const ref = useCanvas(drawRoute);
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
