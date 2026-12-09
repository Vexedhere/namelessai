(() => {
  if (window.__namelessDesktopEffects) return;
  window.__namelessDesktopEffects = true;

  const canvas = document.createElement("canvas");
  canvas.id = "nameless-desktop-particles";
  Object.assign(canvas.style, {
    position: "fixed", inset: "0", width: "100%", height: "100%",
    pointerEvents: "none", zIndex: "9998", opacity: ".72"
  });
  document.documentElement.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, particles = [], storm = 0;
  const pointer = { x: -1000, y: -1000 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(110, Math.max(38, Math.floor(w * h / 18000)));
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * .22, vy: (Math.random() - .5) * .22,
      r: Math.random() * 1.5 + .35, a: Math.random() * .5 + .12,
      phase: Math.random() * Math.PI * 2
    }));
  }
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", e => { pointer.x = e.clientX; pointer.y = e.clientY; });
  window.addEventListener("pointerleave", () => { pointer.x = -1000; pointer.y = -1000; });
  window.addEventListener("keydown", e => { if (e.key === "Enter") storm = 1; }, true);
  document.addEventListener("click", e => {
    if (e.target.closest("button,[role=button]")) storm = Math.max(storm, .45);
  }, true);

  const observer = new MutationObserver(records => {
    if (records.some(r => r.addedNodes.length)) storm = Math.max(storm, .85);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  function frame(t) {
    ctx.clearRect(0, 0, w, h);
    storm *= .987;
    for (const p of particles) {
      const dx = pointer.x - p.x, dy = pointer.y - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      const force = dist < 150 ? (1 - dist / 150) * .018 : 0;
      p.vx += (dx / dist) * force + (Math.random() - .5) * .002;
      p.vy += (dy / dist) * force + (Math.random() - .5) * .002;
      if (storm > .04) {
        p.vx += Math.sin(t * .001 + p.phase) * .018 * storm;
        p.vy += Math.cos(t * .0013 + p.phase) * .018 * storm;
      }
      p.vx *= .992; p.vy *= .992;
      p.x += p.vx * (1 + storm * 7); p.y += p.vy * (1 + storm * 7);
      if (p.x < -5) p.x = w + 5; if (p.x > w + 5) p.x = -5;
      if (p.y < -5) p.y = h + 5; if (p.y > h + 5) p.y = -5;
      const alpha = p.a + storm * .35;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + storm * .6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(155,166,255,${Math.min(alpha, .85)})`; ctx.fill();
      if (dist < 115) {
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(pointer.x, pointer.y);
        ctx.strokeStyle = `rgba(125,140,255,${(1 - dist / 115) * .12})`; ctx.lineWidth = .7; ctx.stroke();
      }
    }
    if (storm > .12) {
      const gradient = ctx.createRadialGradient(w * .5, h * .48, 0, w * .5, h * .48, Math.max(w, h) * .7);
      gradient.addColorStop(0, `rgba(91,95,210,${storm * .055})`);
      gradient.addColorStop(1, "rgba(5,6,20,0)");
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    }
    requestAnimationFrame(frame);
  }
  resize();
  requestAnimationFrame(frame);
})();