import { useEffect, useRef } from "react";

const PARTICLE_COUNT = 22;
const MAX_DPR = 2;

export default function InteractiveBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    let width = 0;
    let height = 0;
    let rafId = 0;
    let mouse = { x: 0.5, y: 0.5, active: false };
    const ripples = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00018,
      r: 2 + (i % 4) * 1.4,
      depth: 0.4 + (i % 5) * 0.25,
      color: i % 2 === 0 ? "rgba(120, 161, 138, 0.24)" : "rgba(201, 223, 208, 0.34)",
    }));

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    };

    const onMouseMove = (event) => {
      mouse.x = event.clientX / Math.max(width, 1);
      mouse.y = event.clientY / Math.max(height, 1);
      mouse.active = true;
    };

    const onClick = (event) => {
      if (prefersReduced) return;
      ripples.push({ x: event.clientX, y: event.clientY, r: 6, alpha: 0.35 });
    };

    const frame = () => {
      if (document.hidden) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      ctx.clearRect(0, 0, width, height);
      const offsetX = mouse.active ? (mouse.x - 0.5) * 26 : 0;
      const offsetY = mouse.active ? (mouse.y - 0.5) * 26 : 0;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -0.05) p.x = 1.05;
        if (p.x > 1.05) p.x = -0.05;
        if (p.y < -0.05) p.y = 1.05;
        if (p.y > 1.05) p.y = -0.05;

        const px = p.x * width + offsetX * p.depth;
        const py = p.y * height + offsetY * p.depth;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rp = ripples[i];
        rp.r += 2.2;
        rp.alpha -= 0.012;
        if (rp.alpha <= 0 || rp.r > 76) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(61, 120, 99, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(frame);
    };

    resize();
    if (prefersReduced) {
      drawStatic();
    } else {
      window.addEventListener("mousemove", onMouseMove, { passive: true });
      window.addEventListener("click", onClick, { passive: true });
      rafId = requestAnimationFrame(frame);
    }
    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
}
