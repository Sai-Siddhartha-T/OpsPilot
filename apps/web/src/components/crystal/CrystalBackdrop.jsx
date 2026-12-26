import { useEffect, useRef } from 'react';

/**
 * Living obsidian-indigo background with:
 * 1. Giant movable, parallax-reactive redesigned OpsPilot hexagonal prism
 *    & delta chevron emblem floating seamlessly behind completely see-through cards
 * 2. 60fps HiDPI 3D particle-cloud neural shell + trailing dispersion plume
 * 3. Subtle prismatic iridescent caustic arc under the lower contour
 * 4. Fine precision architectural grid with calibration dots
 * Zero WebGL/Three.js bundle overhead; respects prefers-reduced-motion.
 */
export function CrystalBackdrop({ showCenterLogo = true }) {
  const canvasRef = useRef(null);
  const logoWrapRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    const prefersReduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let rafId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    // Damped mouse parallax target (drives both 3D canvas + giant movable logo)
    let targetMx = 0;
    let targetMy = 0;
    let mx = 0;
    let my = 0;
    const onMove = (e) => {
      targetMx = (e.clientX / Math.max(width, 1) - 0.5) * 2;
      targetMy = (e.clientY / Math.max(height, 1) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });

    // 1. Primary 3D neural particle shell (Fibonacci sphere + harmonic ripple)
    const SHELL_COUNT = 1200;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const shell = Array.from({ length: SHELL_COUNT }, (_, i) => {
      const yNorm = 1 - (i / (SHELL_COUNT - 1)) * 2;
      const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i;
      const rand = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
      return {
        bx: Math.cos(theta) * rRing,
        by: yNorm,
        bz: Math.sin(theta) * rRing,
        phase: theta * 1.5 + yNorm * 3.1,
        jitter: (rand - 0.5) * 0.14,
        size: 0.75 + rand * 1.15,
        hue: rand < 0.6 ? 'ice' : rand < 0.85 ? 'cyan' : 'violet',
      };
    });

    // 2. Trailing dispersion plume
    const PLUME_COUNT = 340;
    const plume = Array.from({ length: PLUME_COUNT }, (_, i) => {
      const t = (i / PLUME_COUNT) * Math.PI * 2;
      const spread = 0.25 + ((i * 73) % 100) / 100;
      return {
        angle: t,
        radius: 1.05 + spread * 0.9,
        yOffset: (((i * 37) % 100) / 100 - 0.5) * 1.5,
        speed: 0.18 + (((i * 19) % 100) / 100) * 0.28,
        size: 0.55 + (((i * 53) % 100) / 100) * 1.1,
        phase: i * 0.41,
      };
    });

    // 3. Ambient deep-space dust
    const dust = Array.from({ length: 85 }, (_, i) => ({
      x: ((i * 197.3) % 100) / 100,
      y: ((i * 83.7) % 100) / 100,
      r: 0.55 + ((i * 29) % 100) / 100,
      vx: ((((i * 17) % 100) / 100) - 0.5) * 0.00018,
      vy: ((((i * 43) % 100) / 100) - 0.5) * 0.00018,
      a: 0.2 + (((i * 61) % 100) / 100) * 0.36,
    }));

    const rotate3D = (x, y, z, rx, ry) => {
      const cy = Math.cos(ry);
      const sy = Math.sin(ry);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cx = Math.cos(rx);
      const sx = Math.sin(rx);
      const y2 = y * cx - z1 * sx;
      const z2 = y * sx + z1 * cx;
      return [x1, y2, z2];
    };

    let t = 0;
    const render = () => {
      t += prefersReduced ? 0 : 0.0068;
      mx += (targetMx - mx) * 0.05;
      my += (targetMy - my) * 0.05;

      // Drive the giant movable OpsPilot emblem with silky 3D tilt + float drift
      if (logoWrapRef.current) {
        const driftX = Math.sin(t * 0.55) * 26 + mx * 46;
        const driftY = Math.cos(t * 0.42) * 18 + my * 32;
        const tiltY = Math.sin(t * 0.38) * 12 + mx * 18;
        const tiltX = Math.cos(t * 0.32) * 8 - my * 14;
        const roll = Math.sin(t * 0.22) * 6;
        logoWrapRef.current.style.transform = `translate3d(calc(-50% + ${driftX.toFixed(1)}px), calc(-50% + ${driftY.toFixed(1)}px), 0) perspective(1100px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) rotateZ(${roll.toFixed(2)}deg)`;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.54 + mx * 24;
      const cy = height * 0.5 + my * 18;
      const baseRadius = Math.min(width, height) * 0.36;
      const fov = baseRadius * 3.3;

      // Prismatic rainbow caustic arc beneath the lower contour
      ctx.save();
      ctx.translate(cx - baseRadius * 0.24, cy + baseRadius * 0.56);
      ctx.rotate(-0.24 + mx * 0.06);
      const arcGrad = ctx.createLinearGradient(-baseRadius * 0.85, 0, baseRadius * 0.85, 0);
      arcGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      arcGrad.addColorStop(0.22, 'rgba(56, 189, 248, 0.28)');
      arcGrad.addColorStop(0.46, 'rgba(167, 139, 250, 0.30)');
      arcGrad.addColorStop(0.7, 'rgba(52, 211, 153, 0.20)');
      arcGrad.addColorStop(0.86, 'rgba(251, 191, 36, 0.14)');
      arcGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 22;
      ctx.filter = 'blur(14px)';
      ctx.beginPath();
      ctx.arc(0, -baseRadius * 0.28, baseRadius * 0.78, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
      ctx.filter = 'none';
      ctx.restore();

      // Ambient starfield dust
      for (const d of dust) {
        if (!prefersReduced) {
          d.x = (d.x + d.vx + 1) % 1;
          d.y = (d.y + d.vy + 1) % 1;
        }
        ctx.fillStyle = `rgba(224, 242, 254, ${d.a})`;
        ctx.beginPath();
        ctx.arc(d.x * width, d.y * height, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const rotY = t * 0.4 + mx * 0.26;
      const rotX = 0.24 + Math.sin(t * 0.28) * 0.12 + my * 0.18;

      // Primary 3D neural particle shell
      for (let i = 0; i < shell.length; i += 1) {
        const p = shell[i];
        const wave =
          Math.sin(p.phase + t * 1.45) * 0.075 +
          Math.cos(p.by * 5.2 - t * 1.1) * 0.045;
        const rMod = 1 + wave + p.jitter;
        const [x, y, z] = rotate3D(p.bx * rMod, p.by * rMod, p.bz * rMod, rotX, rotY);
        const scale = fov / (fov + z * baseRadius);
        const sx = cx + x * baseRadius * scale;
        const sy = cy + y * baseRadius * scale;
        const normDepth = Math.max(0, Math.min(1, (1.15 - z) / 2.2));
        const alpha = 0.08 + normDepth * normDepth * 0.56;
        const radius = p.size * scale * (0.55 + normDepth * 0.55);

        if (p.hue === 'ice') {
          ctx.fillStyle = `rgba(241, 245, 249, ${alpha})`;
        } else if (p.hue === 'cyan') {
          ctx.fillStyle = `rgba(125, 211, 252, ${alpha * 0.96})`;
        } else {
          ctx.fillStyle = `rgba(167, 139, 250, ${alpha * 0.9})`;
        }
        ctx.fillRect(sx - radius * 0.5, sy - radius * 0.5, radius, radius);
      }

      // Trailing dispersion plume
      for (let i = 0; i < plume.length; i += 1) {
        const p = plume[i];
        const a = p.angle + t * p.speed;
        const drift = Math.sin(p.phase + t * 0.9) * 0.14;
        const px = Math.cos(a) * (p.radius + drift);
        const py = p.yOffset + Math.cos(p.phase + t * 0.7) * 0.08;
        const pz = Math.sin(a) * (p.radius + drift);
        const [x, y, z] = rotate3D(px, py, pz, rotX * 0.6, rotY * 0.5);
        const scale = fov / (fov + z * baseRadius);
        const sx = cx + x * baseRadius * scale + baseRadius * 0.12;
        const sy = cy + y * baseRadius * scale - baseRadius * 0.04;
        const normDepth = Math.max(0, Math.min(1, (1.6 - z) / 3.0));
        const alpha = 0.05 + normDepth * 0.34;
        const size = p.size * scale;
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(186, 230, 253, ${alpha})`
            : `rgba(226, 232, 240, ${alpha})`;
        ctx.fillRect(sx, sy, size, size);
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse 85% 65% at 55% 44%, #091433 0%, #030714 56%, #01030A 100%)',
      }}
    >
      {/* Obsidian-violet & electric-cyan volumetric nebula blooms */}
      <div
        className="aurora-orb-a absolute left-[6%] top-[-14%] h-[600px] w-[600px] rounded-full opacity-[0.30]"
        style={{
          background: 'radial-gradient(circle, #00E5FF 0%, rgba(0, 229, 255, 0) 70%)',
          filter: 'blur(110px)',
        }}
      />
      <div
        className="aurora-orb-b absolute right-[-8%] top-[12%] h-[680px] w-[680px] rounded-full opacity-[0.34]"
        style={{
          background: 'radial-gradient(circle, #6366F1 0%, rgba(99, 102, 241, 0) 70%)',
          filter: 'blur(120px)',
        }}
      />
      <div
        className="aurora-orb-c absolute bottom-[-18%] left-[32%] h-[560px] w-[560px] rounded-full opacity-[0.28]"
        style={{
          background: 'radial-gradient(circle, #7C3AED 0%, rgba(124, 58, 237, 0) 70%)',
          filter: 'blur(120px)',
        }}
      />

      {/* Precision architectural grid + calibration dot intersections */}
      <div
        className="absolute inset-0 opacity-90"
        style={{
          backgroundImage:
            'linear-gradient(rgba(125, 211, 252, 0.075) 1px, transparent 1px), linear-gradient(90deg, rgba(125, 211, 252, 0.075) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 92% 86% at 52% 45%, #000 42%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 92% 86% at 52% 45%, #000 42%, transparent 100%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-55"
        style={{
          backgroundImage:
            'radial-gradient(circle at 0 0, rgba(186, 230, 253, 0.4) 1px, transparent 1.5px)',
          backgroundSize: '96px 96px',
          maskImage: 'radial-gradient(ellipse 85% 80% at 52% 45%, #000 35%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 80% at 52% 45%, #000 35%, transparent 100%)',
        }}
      />

      {/* 60fps 3D particle-cloud neural sculpture */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Giant movable 3D-tilting OpsPilot Emblem floating razor-sharply behind see-through cards.
          Hidden on Command Center (/) so it never competes visually with the JarvisIntelligenceCore orb. */}
      {showCenterLogo && (
        <div
          ref={logoWrapRef}
          className="absolute left-[54%] top-[50%] h-[min(68vmin,620px)] w-[min(68vmin,620px)] will-change-transform"
          style={{ transform: 'translate3d(-50%, -50%, 0)' }}
        >
          <svg
            viewBox="0 0 240 240"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-full w-full opacity-[0.42] drop-shadow-[0_0_32px_rgba(56,189,248,0.4)]"
          >
            <defs>
              <linearGradient id="bg-opspilot-edge" x1="20" y1="16" x2="220" y2="224" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="32%" stopColor="#38BDF8" />
                <stop offset="68%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#22D3EE" />
              </linearGradient>
              <linearGradient id="bg-opspilot-chevron" x1="60" y1="44" x2="180" y2="196" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="45%" stopColor="#7DD3FC" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#6366F1" stopOpacity="0.35" />
              </linearGradient>
              <radialGradient id="bg-opspilot-core" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                <stop offset="35%" stopColor="#38BDF8" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
              </radialGradient>
            </defs>

            <g className="animate-core-spin" style={{ transformOrigin: '120px 120px' }}>
              <circle
                cx="120"
                cy="120"
                r="112"
                stroke="url(#bg-opspilot-edge)"
                strokeWidth="0.9"
                strokeDasharray="10 8"
                opacity="0.6"
              />
              <circle cx="120" cy="8" r="2.2" fill="#E0F2FE" />
              <circle cx="120" cy="232" r="1.8" fill="#818CF8" />
            </g>

            <g className="animate-core-spin-reverse" style={{ transformOrigin: '120px 120px' }}>
              <circle
                cx="120"
                cy="120"
                r="94"
                stroke="url(#bg-opspilot-edge)"
                strokeWidth="0.7"
                strokeDasharray="3 7"
                opacity="0.55"
              />
            </g>

            <polygon
              points="120,24 203,72 203,168 120,216 37,168 37,72"
              stroke="url(#bg-opspilot-edge)"
              strokeWidth="2.2"
              fill="rgba(56, 189, 248, 0.025)"
            />

            <polygon
              points="120,38 191,79 191,161 120,202 49,161 49,79"
              stroke="url(#bg-opspilot-edge)"
              strokeWidth="0.8"
              opacity="0.5"
            />

            <path
              d="M120 48L178 162L120 133L62 162L120 48Z"
              stroke="url(#bg-opspilot-chevron)"
              strokeWidth="2.4"
              strokeLinejoin="round"
              fill="rgba(56, 189, 248, 0.05)"
            />

            <path
              d="M120 48L120 133"
              stroke="#FFFFFF"
              strokeWidth="1.2"
              opacity="0.7"
            />

            <path
              d="M120 24V48M203 168L178 162M37 168L62 162M120 133V216"
              stroke="url(#bg-opspilot-edge)"
              strokeWidth="0.7"
              opacity="0.4"
            />

            <circle cx="120" cy="128" r="34" fill="url(#bg-opspilot-core)" />
            <circle cx="120" cy="128" r="4.2" fill="#FFFFFF" />
          </svg>
        </div>
      )}
    </div>
  );
}
