import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '../../types';

interface WorkspaceParticlesProps {
  theme: ThemeMode;
  reducedMotion?: boolean;
  incognito?: boolean;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  colorIndex: 0 | 1 | 2;
}

/**
 * Ultra-lightweight ambient obsidian stardust canvas.
 * - Fixed 1x DPR and ~30fps cap for minimal CPU/GPU footprint
 * - Pauses automatically when the browser tab is hidden
 * - Static CSS aurora veil (never redraws full-screen gradients per frame)
 * - Zero O(N^2) line loops; batched single-path cursor interaction only
 */
export function WorkspaceParticles({
  theme,
  reducedMotion = false,
  incognito = false,
}: WorkspaceParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let lastTime = 0;
    let isHidden = document.hidden;

    const mouse = { x: -9999, y: -9999, active: false };
    let particles: AmbientParticle[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      // DPR=1 keeps tiny stardust crisp while cutting pixel fill by 4x on HiDPI displays
      canvas.width = width;
      canvas.height = height;

      const count = Math.min(38, Math.max(22, Math.floor((width * height) / 48000)));
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -0.06 - Math.random() * 0.22,
        radius: 1.0 + Math.random() * 1.4,
        baseAlpha: 0.22 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.02,
        colorIndex: (idx % 3) as 0 | 1 | 2,
      }));
    };

    resize();

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 150);
    };
    window.addEventListener('resize', onResize, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };
    const onPointerLeave = () => {
      mouse.active = false;
    };
    const onVisibility = () => {
      isHidden = document.hidden;
      if (!isHidden && !reducedMotion && !rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(loop);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    const palette: [string, string, string] = incognito
      ? theme === 'dark'
        ? ['245,158,11', '251,191,36', '228,228,231']
        : ['217,119,6', '245,158,11', '113,113,122']
      : theme === 'dark'
        ? ['139,92,246', '167,139,250', '228,228,231']
        : ['109,40,217', '124,58,237', '113,113,122'];

    const lineStroke = incognito
      ? theme === 'dark'
        ? 'rgba(251, 191, 36, 0.14)'
        : 'rgba(217, 119, 6, 0.1)'
      : theme === 'dark'
        ? 'rgba(167, 139, 250, 0.15)'
        : 'rgba(109, 40, 217, 0.09)';

    const alphaScale = theme === 'dark' ? 0.78 : 0.45;
    const mouseRadiusSq = 120 * 120;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Single batched path for subtle cursor filaments (O(N), zero sqrt)
      if (mouse.active) {
        ctx.beginPath();
        let hasLine = false;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          if (dx * dx + dy * dy < mouseRadiusSq) {
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            hasLine = true;
          }
        }
        if (hasLine) {
          ctx.strokeStyle = lineStroke;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reducedMotion) {
          p.phase += p.speed;
          p.x += p.vx;
          p.y += p.vy;

          if (p.x < -8) p.x = width + 8;
          else if (p.x > width + 8) p.x = -8;
          if (p.y < -8) p.y = height + 8;
          else if (p.y > height + 8) p.y = -8;
        }

        const twinkle = 0.62 + 0.38 * Math.sin(p.phase);
        const a = (p.baseAlpha * twinkle * alphaScale).toFixed(2);
        ctx.fillStyle = `rgba(${palette[p.colorIndex]},${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      if (isHidden) {
        rafId = 0;
        return;
      }
      // Cap to ~30fps so ambient stardust stays silky without spinning up fans
      if (now - lastTime >= 32) {
        lastTime = now;
        draw();
      }
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    draw();
    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [theme, reducedMotion, incognito]);

  return (
    <>
      {/* Zero-cost static atmospheric aurora veil */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background: incognito
            ? theme === 'dark'
              ? 'radial-gradient(60% 45% at 52% 10%, rgba(245,158,11,0.09) 0%, rgba(0,0,0,0) 100%)'
              : 'radial-gradient(60% 45% at 52% 10%, rgba(245,158,11,0.06) 0%, rgba(0,0,0,0) 100%)'
            : theme === 'dark'
              ? 'radial-gradient(60% 48% at 52% 8%, rgba(124,58,237,0.12) 0%, rgba(79,70,229,0.04) 48%, rgba(0,0,0,0) 100%)'
              : 'radial-gradient(60% 48% at 52% 8%, rgba(124,58,237,0.06) 0%, rgba(99,102,241,0.02) 48%, rgba(0,0,0,0) 100%)',
        }}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0"
      />
    </>
  );
}

interface VoiceParticleOrbProps {
  state: 'idle' | 'listening' | 'thinking' | 'speaking';
  audioLevel: number; // 0..1
  reducedMotion?: boolean;
  size?: number;
}

export function VoiceParticleOrb({
  state,
  audioLevel,
  reducedMotion = false,
  size = 240,
}: VoiceParticleOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(audioLevel);

  stateRef.current = state;
  levelRef.current = audioLevel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 115 pre-allocated Fibonacci sphere points (smooth + ultra-low CPU)
    const count = 115;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const spherePoints = Array.from({ length: count }, (_, i) => {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      return {
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        jitter: Math.random() * Math.PI * 2,
      };
    });

    const projected = Array.from({ length: count }, () => ({
      sx: 0,
      sy: 0,
      z: 0,
      depth: 0,
    }));

    let angleY = 0;
    let angleX = 0.25;
    let rafId = 0;
    let lastTime = 0;
    let isHidden = document.hidden;

    const scaleRatio = size / 240;
    const cx = size / 2;
    const cy = size / 2;

    const onVisibility = () => {
      isHidden = document.hidden;
      if (!isHidden && !reducedMotion && !rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(render);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const render = (time: number) => {
      if (isHidden) {
        rafId = 0;
        return;
      }
      if (time - lastTime < 28) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastTime = time;

      const t = time * 0.001;
      const curState = stateRef.current;
      const lvl = Math.min(1, Math.max(0, levelRef.current));

      ctx.clearRect(0, 0, size, size);

      const speedMul =
        curState === 'thinking'
          ? 2.4
          : curState === 'listening'
            ? 1.4 + lvl * 1.5
            : curState === 'speaking'
              ? 1.5
              : 0.45;

      if (!reducedMotion) {
        angleY += 0.011 * speedMul;
        angleX = 0.25 + Math.sin(t * 0.6) * 0.14;
      }

      // Soft inner core aura
      const coreGrad = ctx.createRadialGradient(cx, cy, 4 * scaleRatio, cx, cy, 94 * scaleRatio);
      if (curState === 'listening') {
        coreGrad.addColorStop(0, `rgba(139, 92, 246, ${0.34 + lvl * 0.28})`);
        coreGrad.addColorStop(0.6, 'rgba(109, 40, 217, 0.12)');
        coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (curState === 'speaking') {
        coreGrad.addColorStop(0, 'rgba(16, 185, 129, 0.34)');
        coreGrad.addColorStop(0.6, 'rgba(139, 92, 246, 0.14)');
        coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (curState === 'thinking') {
        coreGrad.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
        coreGrad.addColorStop(0.6, 'rgba(139, 92, 246, 0.14)');
        coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        coreGrad.addColorStop(0, 'rgba(139, 92, 246, 0.24)');
        coreGrad.addColorStop(0.65, 'rgba(99, 102, 241, 0.08)');
        coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 96 * scaleRatio, 0, Math.PI * 2);
      ctx.fill();

      const baseRadius =
        (curState === 'listening'
          ? 62 + lvl * 16 + Math.sin(t * 5) * 2.5
          : curState === 'speaking'
            ? 64 + Math.sin(t * 7) * 6.5
            : curState === 'thinking'
              ? 60 + Math.cos(t * 4) * 4
              : 58 + Math.sin(t * 1.8) * 2.2) * scaleRatio;

      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      for (let i = 0; i < count; i++) {
        const pt = spherePoints[i];
        const wave =
          curState === 'listening'
            ? 1 + Math.sin(pt.jitter + t * 8) * (0.04 + lvl * 0.14)
            : curState === 'speaking'
              ? 1 + Math.sin(pt.y * 5 + t * 9) * 0.09
              : 1;

        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;

        const out = projected[i];
        out.sx = cx + x1 * baseRadius * wave;
        out.sy = cy + y2 * baseRadius * wave;
        out.z = z2;
        out.depth = (z2 + 1.6) / 2.6;
      }

      projected.sort((a, b) => a.z - b.z);

      for (let i = 0; i < count; i++) {
        const p = projected[i];
        const dotSize = (0.95 + p.depth * 1.9) * scaleRatio;
        const alpha = (0.2 + p.depth * 0.8).toFixed(2);
        if (curState === 'speaking') {
          ctx.fillStyle =
            p.depth > 0.65 ? `rgba(52,211,153,${alpha})` : `rgba(167,139,250,${alpha})`;
        } else if (curState === 'thinking') {
          ctx.fillStyle =
            p.depth > 0.65 ? `rgba(251,191,36,${alpha})` : `rgba(167,139,250,${alpha})`;
        } else if (curState === 'listening') {
          ctx.fillStyle =
            p.depth > 0.6 ? `rgba(196,181,253,${alpha})` : `rgba(139,92,246,${alpha})`;
        } else {
          ctx.fillStyle =
            p.depth > 0.65 ? `rgba(228,228,231,${alpha})` : `rgba(139,92,246,${alpha})`;
        }
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, dotSize, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [reducedMotion, size]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="pointer-events-none select-none"
    />
  );
}
