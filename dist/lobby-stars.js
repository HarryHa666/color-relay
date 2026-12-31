(() => {
  const canvas = document.getElementById('lobby-stars');
  const context = canvas.getContext('2d');
  if (!context) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const surface = canvas.parentElement;
  const tau = 2 * Math.PI;
  let seed = 135239;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }

  const stars = Array.from({ length: 300 }, (_, index) => ({
    position: random(),
    offset: (random() - random()) * (index < 245 ? 1 : 2.6),
    size: .28 + .94 * random() ** 2.4,
    speed: .015 + .025 * random(),
    brightness: .21 + .62 * random() ** 1.45,
    phase: random() * tau,
  }));

  let lastPaint = -Infinity;
  let paintedStill = false;
  let wasLight = false;
  let haze;

  function paint(now) {
    requestAnimationFrame(paint);
    if (now - lastPaint < 32 || surface.closest('[hidden]')) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;

    const scale = Math.min(window.devicePixelRatio, 1.5);
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);
    const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    const still = reducedMotion.matches;
    const light = document.documentElement.dataset.appearance === 'light';
    if (still && paintedStill && !resized && light === wasLight) return;

    lastPaint = now;
    paintedStill = still;
    wasLight = light;
    if (resized) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      haze = undefined;
    }
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    context.clearRect(0, 0, width, height);

    if (light) {
      if (!haze) {
        const radius = Math.max(width, height) * .60;
        haze = context.createRadialGradient(width * .59, height * .50, 0, width * .59, height * .50, radius);
        haze.addColorStop(0, 'rgba(75, 86, 111, .26)');
        haze.addColorStop(.68, 'rgba(75, 86, 111, .13)');
        haze.addColorStop(1, 'rgba(75, 86, 111, 0)');
      }
      context.fillStyle = haze;
      context.fillRect(0, 0, width, height);
    }

    const time = still ? 0 : now / 1000;
    context.fillStyle = '#fff';
    for (const star of stars) {
      const along = (star.position + time * star.speed) % 1;
      const x = width * along;
      const center = .52 + .13 * Math.sin(along * tau + .8) - .10 * (along - .5);
      const spread = .12 + .11 * Math.sin(Math.PI * along);
      const drift = .022 * Math.sin(time * .65 + star.phase + along * tau);
      const y = height * (center + spread * star.offset + drift);
      const fade = Math.min(1, along * 9, (1 - along) * 9);
      context.globalAlpha = star.brightness * fade * (.84 + .16 * Math.sin(time * 1.2 + star.phase));
      context.beginPath();
      context.ellipse(x, y, star.size * 1.22, star.size, -.31, 0, tau);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  requestAnimationFrame(paint);
})();
