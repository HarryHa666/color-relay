export const MIX_RIPPLE_MS = 1000;
const FUSION_MS = 470;
const RESTORE_MS = 850;
const REFRACTION_MS = 480;

export async function animateHeartRestoration(slot, heart, color, timing, signal, onRestore) {
  const animations = [];
  function animate(node, frames, options) {
    const animation = node.animate(frames, options);
    animations.push(animation);
    return animation;
  }
  const cancel = () => animations.forEach((animation) => animation.cancel());
  signal.addEventListener('abort', cancel, { once: true });

  try {
    const shake = animate(slot, [
      { transform: 'translate(0) rotate(0deg) scale(1)' },
      { offset: .16, transform: 'translate(-1px, 0) rotate(-4deg) scale(1)' },
      { offset: .30, transform: 'translate(1px, -1px) rotate(5deg) scale(1.03)' },
      { offset: .48, transform: 'translate(-2px, 1px) rotate(-7deg) scale(1.05)' },
      { offset: .63, transform: 'translate(3px, -1px) rotate(8deg) scale(1.09)' },
      { offset: .75, transform: 'translate(-3px, 1px) rotate(-10deg) scale(1.11)' },
      { offset: .86, transform: 'translate(4px, -2px) rotate(12deg) scale(1.15)' },
      { offset: .94, transform: 'translate(-2px, 1px) rotate(-8deg) scale(1.08)' },
      { transform: 'translate(0) rotate(0deg) scale(.90)' },
    ], { delay: timing?.delay ?? 0, duration: (timing?.duration ?? 900) * .76 });
    await shake.finished;
    if (signal.aborted) return;
    animations.length = 0;

    const burst = document.createElement('span');
    burst.className = 'heart-burst';
    burst.dataset.color = color;
    burst.setAttribute('aria-hidden', 'true');
    const wave = document.createElement('span');
    wave.className = 'heart-burst-wave';
    burst.append(wave);
    delete slot.dataset.selected;
    slot.replaceChildren(heart, burst);
    onRestore();

    animate(wave, [
      { scale: '.55', opacity: 1 }, { scale: '2.25', opacity: 0 },
    ], { duration: 330, easing: 'ease-out', fill: 'forwards' });
    for (let i = 0; i < 12; i++) {
      const shard = document.createElement('span');
      shard.className = i % 3 === 0 ? 'heart-glint' : 'heart-shard';
      burst.append(shard);
      const angle = (i + .16 * Math.sin(i * 7)) * Math.PI / 6;
      const distance = 22 + (i * 7 % 5) * 3.4;
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance;
      animate(shard, [
        { transform: `translate(${x * .22}px, ${y * .22}px) rotate(${i * 27}deg) scale(.9)`, opacity: 1, easing: 'ease-out' },
        { offset: .48, transform: `translate(${x * .83}px, ${y * .83}px) rotate(${i * 27 + 70}deg) scale(.95)`, opacity: .92 },
        { transform: `translate(${x}px, ${y + 5}px) rotate(${i * 27 + 115}deg) scale(.25)`, opacity: 0 },
      ], { duration: 310 + (i % 4) * 34, fill: 'forwards' });
    }
    animate(heart, [
      { scale: '.24', translate: '0 4px' },
      { offset: .27, scale: '1.48', translate: '0 -6px' },
      { offset: .49, scale: '.89', translate: '0 2px' },
      { offset: .71, scale: '1.19', translate: '0 -2px' },
      { scale: '1', translate: '0 0' },
    ], { duration: 480, easing: 'ease-out' });
    await Promise.all(animations.map(({ finished }) => finished));
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

const PALETTES = {
  red: { core: '#fff2cb', light: '#ffc28e', flare: '#ff665c', plume: '#fc3d75', shade: '#9d306e' },
  yellow: { core: '#ffffdb', light: '#fff2a1', flare: '#ffc03e', plume: '#ff8b38', shade: '#bd424c' },
  blue: { core: '#ebfcff', light: '#b9f5ff', flare: '#60c7ff', plume: '#5474ff', shade: '#6247d5' },
  orange: { core: '#fff4cf', light: '#ffce8b', flare: '#ffa54c', plume: '#f87636', shade: '#ad3c50' },
  green: { core: '#f4ffd8', light: '#d1ffa6', flare: '#a6ec64', plume: '#53ca83', shade: '#2a916d' },
  purple: { core: '#fff0ff', light: '#f5bfff', flare: '#e98aff', plume: '#b453f6', shade: '#763bb5' },
};

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => value * value * (3 - 2 * value);

function star(ctx, x, y, size, color, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.2);
  ctx.quadraticCurveTo(size * .17, -size * .22, size * .71, 0);
  ctx.quadraticCurveTo(size * .16, size * .20, 0, size * 1.2);
  ctx.quadraticCurveTo(-size * .17, size * .22, -size * .71, 0);
  ctx.quadraticCurveTo(-size * .16, -size * .20, 0, -size * 1.2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

class SandTrail {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.seed = 0x13ca7a91;
    this.visible = false;
    this.clear();
  }

  resize(width, height, density) {
    if (this.width !== width || this.height !== height) this.clear();
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.ctx?.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
  }

  clear() {
    this.grains = [];
    this.emitters = new WeakMap();
  }

  sample() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  follow(flight, point, launch, diameter, contact, bodyScale, reduced) {
    const previous = this.emitters.get(flight) ?? { ...launch, now: flight.start, remainder: 0 };
    const dt = (point.now - previous.now) / 1000;
    if (dt <= 0) return;

    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.min(distance / dt, diameter * 12);
    const directionX = distance > .01 ? dx / distance : 1;
    const directionY = distance > .01 ? dy / distance : 0;
    const spacing = Math.max(1.25, diameter * .018);
    const emission = (distance / spacing + dt * 24) * (1 - contact) ** 1.55 * (reduced ? .42 : 1);
    const total = emission + previous.remainder;
    const count = Math.min(48, Math.floor(total));
    this.emitters.set(flight, { ...point, remainder: total % 1 });
    if (!count) return;

    const palette = PALETTES[flight.color];
    const colors = [palette.plume, palette.flare, palette.light, palette.core];
    const size = Math.max(.63, Math.min(1.2, diameter / 128));
    const rear = diameter * bodyScale * .44;
    for (let index = 0; index < count; index += 1) {
      const t = (index + this.sample()) / count;
      const side = (this.sample() + this.sample() - 1) * diameter * .105;
      const depth = rear + (this.sample() - .5) * diameter * .05;
      const drift = (this.sample() + this.sample() - 1) * diameter * (reduced ? .25 : .86);
      const inherited = speed * (.14 + .28 * this.sample());
      const vx = directionX * inherited - directionY * drift;
      const vy = directionY * inherited + directionX * drift;
      this.grains.push({
        x: previous.x + dx * t - directionX * depth - directionY * side,
        y: previous.y + dy * t - directionY * depth + directionX * side,
        vx, vy, angle: Math.atan2(vy, vx),
        born: previous.now + (point.now - previous.now) * t,
        life: .31 + this.sample() * (reduced ? .20 : .37),
        drag: 5.2 + this.sample() * 4.5,
        settling: diameter * (.10 + .26 * this.sample()),
        radius: size * (.39 + this.sample() ** 2.3 * 1.12),
        strength: .39 + this.sample() * .45,
        color: colors[Math.floor(this.sample() ** 1.45 * colors.length)],
      });
    }
    if (this.grains.length > 960) this.grains.splice(0, this.grains.length - 960);
  }

  draw(now) {
    const ctx = this.ctx;
    if (!ctx || (!this.visible && !this.grains.length)) return;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    let keep = 0;
    for (const grain of this.grains) {
      const age = Math.max(0, (now - grain.born) / 1000);
      if (age >= grain.life) continue;
      this.grains[keep++] = grain;
      const damping = Math.exp(-grain.drag * age);
      const travel = (1 - damping) / grain.drag;
      const x = grain.x + grain.vx * travel;
      const y = grain.y + grain.vy * travel + grain.settling * (age - travel) / grain.drag;
      const fade = (1 - age / grain.life) ** 1.7;
      const alpha = grain.strength * smooth(clamp(age / .035)) * fade;
      const radius = grain.radius * (.78 + .22 * fade);
      const stretch = 1 + .32 * damping;
      ctx.fillStyle = grain.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(x, y, radius * stretch, radius, grain.angle, 0, Math.PI * 2);
      ctx.fill();
    }
    this.grains.length = keep;
    this.visible = keep > 0;
    ctx.restore();
  }
}

function drawGlassBridge(ctx, palette, x, y, targetX, targetY, size, strength) {
  const dx = targetX - x;
  const dy = targetY - y;
  const length = Math.hypot(dx, dy);
  if (length < 2 || length > size * .73) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  const light = ctx.createLinearGradient(-size * .17, 0, length + size * .12, 0);
  light.addColorStop(0, palette.flare + '00');
  light.addColorStop(.26, palette.flare + '8f');
  light.addColorStop(.58, palette.core);
  light.addColorStop(.88, palette.light + 'a5');
  light.addColorStop(1, palette.flare + '00');
  const neck = size * (.045 + .055 * strength);
  const shoulder = size * (.11 + .085 * strength);
  ctx.beginPath();
  ctx.moveTo(-size * .13, -neck);
  ctx.bezierCurveTo(length * .23, -shoulder, length * .56, -neck, length, -shoulder);
  ctx.quadraticCurveTo(length + size * .18, 0, length, shoulder);
  ctx.bezierCurveTo(length * .56, neck, length * .23, shoulder, -size * .13, neck);
  ctx.quadraticCurveTo(-size * .20, 0, -size * .13, -neck);
  ctx.fillStyle = light;
  ctx.globalAlpha = strength * .78;
  ctx.fill();
  ctx.restore();
}

function drawGlassBloom(ctx, palette, x, y, size, strength) {
  if (strength <= 0) return;
  const radius = size * (.30 + .60 * strength);
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, '#fff');
  light.addColorStop(.13, palette.core + 'f6');
  light.addColorStop(.34, palette.light + 'a6');
  light.addColorStop(.52, palette.flare + '56');
  light.addColorStop(.76, palette.plume + '21');
  light.addColorStop(1, palette.plume + '00');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = strength;
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function frontRadius(reach, age) {
  return reach * (.022 + 1.12 * (1 - (1 - age) ** 2.75));
}

class MixRipple {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  hide() {
    if (!this.canvas.hidden) this.canvas.hidden = true;
  }

  draw(x, y, palette, age, reduced) {
    const ctx = this.ctx;
    if (!ctx) return null;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const density = Math.min(1.4, window.devicePixelRatio);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
      ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    }
    if (this.canvas.hidden) this.canvas.hidden = false;
    ctx.clearRect(0, 0, width, height);

    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const shortSide = Math.min(width, height);
    const head = (1 - clamp(age / .108)) ** 2.45;
    const echo = (age - .145) / .032;
    const glint = Math.exp(-echo * echo);
    const flash = reduced ? .30 * head : Math.max(head, .58 * glint);
    drawGlassBloom(ctx, palette, x, y, shortSide * .24, flash);
    if (reduced) return null;

    ctx.save();
    ctx.translate(x, y);
    const radius = frontRadius(reach, age);
    const halfWidth = Math.max(14, shortSide * (.037 + age * .029));
    const lobe = radius * .017 * (1 - age * .54);
    const phase = age * 4.3;
    const band = ctx.createRadialGradient(0, 0, Math.max(0, radius - halfWidth), 0, 0, radius + halfWidth);
    band.addColorStop(0, palette.shade + '00');
    band.addColorStop(.24, palette.plume + '33');
    band.addColorStop(.42, palette.flare + '92');
    band.addColorStop(.54, palette.light + 'da');
    band.addColorStop(.69, palette.flare + '74');
    band.addColorStop(.82, palette.plume + '35');
    band.addColorStop(1, palette.shade + '00');

    ctx.beginPath();
    for (let step = 0; step < 180; step++) {
      const angle = step * Math.PI / 90;
      const r = radius + lobe * (Math.sin(angle * 3 + phase) + .34 * Math.sin(angle * 7 - phase));
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = band;
    ctx.globalAlpha = (1 - age) ** .91 * .64;
    ctx.lineWidth = halfWidth * 2;
    ctx.stroke();
    ctx.restore();
    return { radius, strength: (1 - age) ** 1.28 };
  }
}

function fuse(ctx, palette, age, reduced) {
  const pull = reduced ? 1 : clamp(age * 6.7);
  if (pull < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - pull * .70;
    star(ctx, -.30 * (1 - pull), 0, .29 * (1 - pull * .79), palette.flare, pull);
    star(ctx, -.30 * (1 - pull), 0, .17 * (1 - pull * .79), palette.core, pull);
    ctx.restore();
  }
  const spread = reduced ? .55 : 1 - (1 - age) ** 2;
  const radius = .38 + spread * .45;
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, age * 1.1)) * .69;
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = .023 * (1 - age);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius, radius * (.81 + .17 * spread), -.26, 0, Math.PI * 2);
  ctx.stroke();
  for (let index = 0; index < 7; index += 1) {
    const angle = index * Math.PI * 2 / 7 - .24;
    star(ctx, Math.cos(angle) * radius * 1.14, Math.sin(angle) * radius, .068 * (1 - age), palette.core, angle);
  }
  ctx.restore();
}

function restoreWave(ctx, palette, age, reduced) {
  ctx.save();
  const glowRadius = .24 + .42 * (1 - (1 - age) ** 3);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, glowRadius);
  glow.addColorStop(0, palette.light);
  glow.addColorStop(.32, palette.flare + 'd0');
  glow.addColorStop(1, palette.plume + '00');
  ctx.globalAlpha = .37 * Math.max(0, 1 - age * 3.5);
  ctx.fillStyle = glow;
  ctx.fillRect(-glowRadius, -glowRadius, 2 * glowRadius, 2 * glowRadius);

  for (const [index, delay] of [0, .095, .19].entries()) {
    if (age < delay) continue;
    const life = (age - delay) / (1 - delay);
    const spread = reduced ? .63 - index * .17 : 1 - (1 - life) ** 2.65;
    const radius = .17 + 1.67 * spread;
    const width = .19 + life * .07;
    const phase = life * 6 - index * .9;
    const lobe = reduced ? 0 : .07 * spread * (1 - life * .38);
    const envelope = Math.min(1, life * 13 + .18) * (1 - life) ** 1.25;
    const band = ctx.createRadialGradient(0, 0, Math.max(0, radius - width), 0, 0, radius + width);
    band.addColorStop(0, palette.shade + '00');
    band.addColorStop(.32, palette.plume + '48');
    band.addColorStop(.55, palette.flare + 'b6');
    band.addColorStop(.72, palette.light + '72');
    band.addColorStop(1, palette.plume + '00');

    ctx.beginPath();
    for (let step = 0; step < 96; step += 1) {
      const angle = step * Math.PI / 48;
      const r = radius + lobe * (Math.sin(angle * 5 + phase) + .37 * Math.cos(angle * 8 - phase));
      const x = r * Math.cos(angle);
      const y = r * Math.sin(angle);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = band;
    ctx.globalAlpha = envelope * (.77 - .11 * index);
    ctx.lineWidth = width * 2;
    ctx.stroke();
    ctx.strokeStyle = palette.light;
    ctx.globalAlpha = envelope * (.37 - .07 * index);
    ctx.lineWidth = .025 - life * .013;
    ctx.stroke();
  }
  ctx.restore();
}

const IMPACT_VISUALS = {
  catch: { duration: FUSION_MS, paint: fuse },
  mix: { duration: MIX_RIPPLE_MS },
  restore: { duration: RESTORE_MS, paint: restoreWave },
};

const ringSamples = Array.from({ length: 120 }, (_, index) => {
  const angle = index * Math.PI / 60;
  return [Math.cos(angle), Math.sin(angle), .64 + .44 * Math.cos(2 * angle - 1.2)];
});

function drawReceiveRing(ctx, size, time, color) {
  const center = size / 2;
  const radius = center - 1.5;
  const pulse = .16 * Math.sin(time / 720);
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  for (const edge of [1, -1]) {
    for (const [index, [x, y, weight]] of ringSamples.entries()) {
      const r = radius + edge * (weight + pulse);
      if (index === 0) ctx.moveTo(center + x * r, center + y * r);
      else ctx.lineTo(center + x * r, center + y * r);
    }
    ctx.closePath();
  }
  ctx.fillStyle = color;
  ctx.fill('evenodd');
}

function drawLaunchFuse(ctx, size, remaining, color, track, reduced, white, whiteShadow) {
  const center = size / 2;
  const line = Math.max(2.7, size * .025);
  const radius = center - line * 1.22;
  const end = Math.PI * 1.5;
  const head = end - remaining * Math.PI * 2;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.strokeStyle = track;
  ctx.lineWidth = line;
  ctx.stroke();
  if (remaining <= 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  let stroke = white === 1 ? '#fff' : color;
  if (white > 0 && white < 1) {
    const split = 1 - white;
    stroke = ctx.createLinearGradient(0, 0, 0, size);
    stroke.addColorStop(0, color);
    stroke.addColorStop(split, color);
    stroke.addColorStop(split, '#fff');
    stroke.addColorStop(1, '#fff');
  }
  if (white > 0 && whiteShadow) {
    ctx.shadowColor = whiteShadow;
    ctx.shadowBlur = 2;
  }
  ctx.strokeStyle = stroke;
  ctx.beginPath();
  ctx.arc(center, center, radius, head, end);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (remaining < 1 && !reduced) {
    const x = center + Math.cos(head) * radius;
    const y = center + Math.sin(head) * radius;
    const spread = line * 2.1;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, spread);
    glow.addColorStop(0, '#fff');
    const glowColor = y >= size * (1 - white) ? '#fff' : color;
    glow.addColorStop(.24, glowColor);
    glow.addColorStop(.48, glowColor);
    glow.addColorStop(1, 'transparent');
    ctx.globalAlpha = .8;
    ctx.fillStyle = glow;
    ctx.fillRect(x - spread, y - spread, spread * 2, spread * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, line * .53, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export class SpellEffects {
  constructor(canvas, trailCanvas, mixCanvas, launchRing, receiveRing, orbitRing, reducedMotion) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.launchRing = launchRing;
    this.launchContext = launchRing.getContext('2d');
    this.receiveRing = receiveRing;
    this.receiveContext = receiveRing.getContext('2d');
    this.orbitRing = orbitRing;
    this.reducedMotion = reducedMotion;
    this.needsClear = false;
    this.trail = new SandTrail(trailCanvas);
    this.mixRipple = new MixRipple(mixCanvas);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height || !this.ctx) return;
    const density = Math.min(2, window.devicePixelRatio);
    this.trail.resize(width, height, density);
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.ctx.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    this.width = width;
    this.height = height;
    this.launchX = this.launchRing.offsetLeft;
    this.launchSize = this.launchRing.offsetWidth;
    this.receiveX = this.receiveRing.offsetLeft;
    this.receiveSize = this.receiveRing.offsetWidth;
    this.size = this.receiveSize / 1.28;
    this.orbitRadius = this.orbitRing.offsetWidth / 2;
    for (const [ring, context, size] of [
      [this.launchRing, this.launchContext, this.launchSize],
      [this.receiveRing, this.receiveContext, this.receiveSize],
    ]) {
      if (!context || !size) continue;
      ring.width = ring.height = Math.round(size * density);
      const scale = ring.width / size;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }
    this.refreshTheme();
  }

  refreshTheme() {
    const style = getComputedStyle(this.launchRing);
    this.fuseColor = style.color;
    this.fuseTrack = style.getPropertyValue('--fuse-track').trim();
    this.fuseWhiteShadow = style.getPropertyValue('--fuse-white-shadow').trim();
    this.receiveColor = style.getPropertyValue('--receive-stroke').trim();
    this.lastFuse = null;
    this.ringFrame = -Infinity;
  }

  reset() {
    this.impact = null;
    this.receiver = null;
    this.wave = null;
    this.fuseRemaining = 1;
    this.fuseWhite = 0;
    this.trail.clear();
    this.mixRipple.hide();
    this.render(0, []);
  }

  render(now, flights, receiver = this.receiver, fraction = this.fuseRemaining, white = this.fuseWhite) {
    const ctx = this.ctx;
    this.wave = null;
    if (!ctx || !this.width) return;
    this.receiver = receiver;
    this.fuseRemaining = fraction;
    this.fuseWhite = white;
    const reduced = this.reducedMotion.matches;
    if (this.launchContext && this.launchSize && (this.lastFuse !== fraction || this.lastReduced !== reduced || this.lastFuseWhite !== white)) {
      drawLaunchFuse(this.launchContext, this.launchSize, fraction, this.fuseColor, this.fuseTrack,
        reduced, white, this.fuseWhiteShadow);
      this.lastFuse = fraction;
      this.lastReduced = reduced;
      this.lastFuseWhite = white;
    }
    const ringTime = reduced ? 0 : now;
    if (this.receiveContext && Math.abs(ringTime - this.ringFrame) >= 32) {
      drawReceiveRing(this.receiveContext, this.receiveSize, ringTime, this.receiveColor);
      this.ringFrame = ringTime;
    }
    const visual = this.impact ? IMPACT_VISUALS[this.impact.type] : null;
    if (this.impact && now >= this.impact.start + visual.duration) this.impact = null;
    if (this.impact?.type !== 'mix') this.mixRipple.hide();
    if (this.needsClear) ctx.clearRect(0, 0, this.width, this.height);
    this.needsClear = Boolean(flights.length || this.impact);

    const y = this.height / 2;
    const tx = this.receiveX + (1 + (receiver?.x ?? -1)) * this.orbitRadius;
    const ty = y + (receiver?.y ?? 0) * this.orbitRadius;
    for (const flight of flights) {
      const progress = clamp((now - flight.start) / (flight.arrival - flight.start));
      const travel = reduced ? progress : smooth(progress);
      const contact = smooth(clamp((progress - .68) / .32));
      const charge = smooth(clamp((progress - .73) / .23));
      const distance = (this.receiveX - this.launchX) * travel;
      const lift = reduced ? 0 : this.size * .29;
      const x = this.launchX + distance + (tx - this.receiveX) * contact;
      const height = y - lift * Math.sin(Math.PI * travel) + (ty - y) * contact;
      const speed = reduced ? 0 : Math.sin(Math.PI * progress) ** 2;
      const scale = .63 - .12 * travel - .23 * contact;
      const stretch = reduced ? 0 : .37 * speed + .25 * contact;
      const sink = reduced ? 0 : .15 * speed + .37 * contact;
      flight.node.style.left = `${x.toFixed(2)}px`;
      flight.node.style.top = `${height.toFixed(2)}px`;
      flight.node.style.setProperty('--flight-x', (scale * (1 + stretch)).toFixed(3));
      flight.node.style.setProperty('--flight-y', (scale * (1 - sink)).toFixed(3));
      flight.node.style.setProperty('--brilliance', (1 + charge * (reduced ? .45 : 2.15)).toFixed(2));
      flight.node.style.opacity = (1 - .88 * contact ** 2).toFixed(3);

      const palette = PALETTES[flight.color];
      this.trail.follow(flight, { x, y: height, now }, { x: this.launchX, y }, this.size, contact, scale, reduced);

      const joinX = (x + tx) / 2;
      const joinY = (height + ty) / 2;
      if (!reduced && charge > 0) {
        drawGlassBridge(ctx, palette, x, height, tx, ty, this.size * (receiver?.scale ?? 1), charge);
        if (charge > .12 && charge * .57 > (this.wave?.strength ?? 0)) {
          this.wave = { x: joinX, y: joinY, radius: .24 + .37 * charge, strength: charge * .57, color: flight.color };
        }
      }
      drawGlassBloom(ctx, palette, joinX, joinY, this.size, charge * (reduced ? .28 : .91));
    }
    this.trail.draw(now);
    if (this.impact) {
      const impact = this.impact;
      const ix = this.receiveX + (1 + impact.x) * this.orbitRadius;
      const iy = y + impact.y * this.orbitRadius;
      const ageMs = Math.max(0, now - impact.start);
      const palette = PALETTES[impact.color];
      if (impact.type === 'mix') {
        const frame = this.canvas.getBoundingClientRect();
        const front = this.mixRipple.draw(frame.left + ix, frame.top + iy, palette, clamp(ageMs / visual.duration), reduced);
        const arenaReach = Math.hypot(Math.max(ix, this.width - ix), Math.max(iy, this.height - iy));
        if (front && front.radius < arenaReach + this.size * .6 && front.strength > (this.wave?.strength ?? 0)) {
          this.wave = { x: ix, y: iy, radius: front.radius / this.size, strength: front.strength, color: impact.color, fullscreen: true };
        }
        return;
      }
      ctx.save();
      ctx.translate(ix, iy);
      ctx.scale(this.size, this.size);
      visual.paint(ctx, palette, clamp((now - impact.start) / visual.duration), reduced);
      ctx.restore();
      const strength = Math.max(0, 1 - ageMs / 138) ** 2;
      drawGlassBloom(ctx, palette, ix, iy, this.size * impact.scale, strength * (reduced ? .25 : .94));
      const spread = clamp(ageMs / REFRACTION_MS);
      const energy = (1 - spread) ** 1.35;
      if (!reduced && energy > (this.wave?.strength ?? 0)) {
        this.wave = { x: ix, y: iy, radius: .48 + 2.05 * (1 - (1 - spread) ** 1.8), strength: energy, color: impact.color };
      }
    }
  }
}

const GLASS_COLORS = {
  red: { dark: '#f13762', light: '#ec1729', highlight: '#ff8f72' },
  yellow: { dark: '#e9ae24', light: '#ffcc12', highlight: '#fff68a' },
  blue: { dark: '#4b68ff', light: '#245aff', highlight: '#62e4ff' },
  orange: { dark: '#fa612a', light: '#f27612', highlight: '#ffbb62' },
  green: { dark: '#22c581', light: '#0fb950', highlight: '#c5fa70' },
  purple: { dark: '#9a54ff', light: '#8a32ef', highlight: '#f98ded' },
};
const GLASS_SIZE = 160;
const GLASS_COLUMNS = 6;
const GLASS_BATCH = 12;

const glassVertex = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const glassFragment = `#version 300 es
precision highp float;
uniform float time;
uniform float tileSize;
uniform vec4 pigments[${GLASS_BATCH}];
uniform vec3 highlights[${GLASS_BATCH}];
uniform vec4 sceneBounds[${GLASS_BATCH}];
uniform sampler2D scene;
uniform int tileCount;
uniform vec4 wave;
uniform vec2 waveUnits;
uniform vec3 waveTint;
uniform vec2 sceneOutput;
uniform bool screenRipple;
uniform bool lightAppearance;
out vec4 pixel;

float glint(float distance, float width) {
  return exp(-distance * distance / (width * width));
}

vec2 turn(vec2 point, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return mat2(c, s, -s, c) * point;
}

vec3 sceneLight(vec2 uv, vec2 spectrum, float coreBlend, out float cover) {
  cover = 0.0;
  vec3 glow = vec3(0.0);
  if (wave.w > 0.0) {
    vec2 radial = (uv - wave.xy) * waveUnits;
    float distance = length(radial);
    vec2 direction = radial / max(distance, .001);
    vec2 tangent = vec2(-direction.y, direction.x);
    float angle = atan(radial.y, radial.x);
    float front = distance - wave.z + .036 * sin(angle * 3.0 + wave.z * 4.0);
    float crest = glint(front, screenRipple ? .33 : .23);
    float echo = screenRipple ? 0.0 : glint(front + .34, .18);
    float veil = glint(front - .10, screenRipple ? .57 : .48);
    float bend = wave.w * (.27 * crest - .18 * echo);
    vec2 split = direction + tangent * .44;
    uv += (direction * bend + tangent * (.055 * wave.w * (crest - echo))) / waveUnits;
    spectrum += split * wave.w * (.082 * crest + .032 * echo) / waveUnits;
    vec3 amber = mix(waveTint, vec3(1.0, .62, .32), .47);
    vec3 blue = mix(waveTint, vec3(.30, .67, 1.0), .59);
    glow = wave.w * (
      amber * (.075 * glint(front - .125, .062) + .032 * echo) +
      blue * (.115 * glint(front + .085, .077) + .035 * veil) +
      vec3(.77, .79, 1.0) * .065 * glint(front, .044)
    );
    if (screenRipple) glow *= .09;
    cover = smoothstep(.018, .25, wave.w * max(veil, echo));
  }
  vec3 center = texture(scene, uv).rgb;
  vec3 split = vec3(texture(scene, uv + spectrum).r, center.g, texture(scene, uv - spectrum).b);
  return mix(split, center, coreBlend) + glow;
}

void main() {
  if (sceneOutput.x > 0.0) {
    vec2 uv = gl_FragCoord.xy / sceneOutput;
    uv.y = 1.0 - uv.y;
    float alpha;
    vec3 light = sceneLight(uv, vec2(0.0), 0.0, alpha);
    vec2 edge = min(uv, 1.0 - uv);
    alpha *= smoothstep(0.0, .065, min(edge.x, edge.y));
    pixel = vec4(light, alpha);
    return;
  }
  vec2 tile = gl_FragCoord.xy / tileSize;
  int index = int(tile.x) + int(tile.y) * ${GLASS_COLUMNS};
  if (index >= tileCount) {
    pixel = vec4(0.0);
    return;
  }
  vec2 local = fract(tile) * 2.0 - 1.0;
  vec2 p = local * 1.025;
  float r = length(p);
  if (r > 1.008) {
    pixel = vec4(0.0);
    return;
  }

  vec3 pigment = pigments[index].rgb;
  vec3 tint = highlights[index];
  float t = time + pigments[index].a;
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 normal = normalize(vec3(p, max(z, .02)));
  vec2 facing = p / max(r, .01);
  vec2 tangent = vec2(-facing.y, facing.x);
  float azimuth = atan(p.y, p.x);
  float edge = smoothstep(.48, .99, r);
  float grazing = clamp((r - .62) / .385, 0.0, 1.0);
  float wrap = grazing * grazing;
  // Bend the view ray at the glass surface before sampling the light inside.
  vec3 ray = refract(vec3(0.0, 0.0, -1.0), normal, 1.0 / 1.47);
  vec2 depth = p + ray.xy / max(.25, -ray.z) * (.64 + .32 * z);
  float bend = .26 * sin(5.0 * azimuth + 4.8 * r - 1.6 * t)
    + .09 * cos(8.0 * azimuth - t);
  depth += edge * (tangent * bend + facing * (.18 * sin(4.0 * azimuth + t)));
  vec2 q = turn(depth, .84 * t + .69 * z + .56 * cos(3.5 * r - t) + .68 * edge + .72 * wrap);
  vec2 v = turn(depth, .84 * t - .9 - .44 * z + .37 * sin(5.0 * r - 1.4 * t) - .44 * edge + .58 * wrap);

  float a = q.y - .23 * sin(3.9 * q.x + 1.2 * t) - .075 * sin(10.0 * q.x - t);
  float b = v.y + .22 * sin(4.7 * v.x - 1.5 * t) + .10 * cos(8.4 * v.x + t);
  float first = (.37 * glint(a, .23) + .45 * glint(a - .048 * sin(q.x * 11.0), .054))
    * (.68 + .32 * sin(5.0 * q.x + 1.35 * t)) * glint(q.x + .06, .83);
  float second = (.32 * glint(b, .20) + .37 * glint(b + .064 * cos(8.5 * v.x), .045))
    * (.70 + .30 * cos(5.5 * v.x - 1.7 * t)) * glint(v.x - .09, .79);
  float threads = .22 * glint(a + .111 + .021 * sin(14.0 * q.x + t), .017)
    + .20 * glint(b - .10 - .018 * cos(13.0 * v.x - t), .016);
  float cloud = .14 + .08 * sin(9.0 * q.x + sin(6.0 * q.y + t))
    + .052 * cos(14.0 * v.y - 6.0 * v.x - t);
  float volume = (.38 + .62 * z) * (.7 + .3 * sin(t * 2.6 + r * 2.7));
  vec3 light = vec3(.037, .030, .052) + pigment * (.135 + .28 * z);
  light += (pigment * (first * 1.12 + cloud) + tint * (second + threads)) * volume;
  light += mix(tint, vec3(.96, .94, 1.0), .47) * sqrt(first * second) * .98 * volume;

  // A curved reflection and offset spectral rims make the glass readable on dark surfaces.
  float upper = max(0.0, dot(facing, normalize(vec2(-.62, .78))));
  float lower = max(0.0, dot(facing, normalize(vec2(.56, -.83))));
  float fresnel = pow(1.0 - z, 3.2);
  float reflected = glint(r - .887, .031) * pow(upper, 8.0) * .86
    + glint(r - .915, .034) * pow(lower, 6.0) * .33;
  float specular = glint(r - .896, .013) * pow(upper, 19.0);
  float rim = glint(r - .974, .017);
  light += vec3(.94, .97, 1.0) * (reflected + .48 * specular + rim * (.24 + .39 * pow(upper, 3.0)));
  light += tint * glint(r - .948, .024) * (.1 + .37 * pow(lower, 2.0));
  light += pigment * (.22 * fresnel + .13 * glint(r - .843, .039) * pow(lower, 3.0));
  light += vec3(.67, .75, 1.0) * glint(r - .925, .013) * pow(upper, 16.0) * .12;
  light += vec3(.24, .71, 1.0) * glint(r - .938, .017) * pow(upper, 7.0) * .18;
  light += vec3(1.0, .32, .64) * glint(r - .955, .017) * pow(lower, 8.0) * .15;
  // Split the bent light slightly at the rim to show dispersion on the moving caustic.
  float causticRadius = .86 + .052 * sin(3.0 * azimuth - 1.1 * t)
    + .026 * sin(7.0 * azimuth + 2.0 * t);
  float causticGain = .25 + .72 * pow(.5 + .5 * cos(2.0 * azimuth + t * 1.35), 4.0);
  float offset = .013 + .014 * (.5 + .5 * sin(4.0 * azimuth - t));
  float cool = glint(r - causticRadius + offset, .012);
  float warm = glint(r - causticRadius - offset, .014);
  float flare = glint(r - causticRadius, .040);
  light += causticGain * (
    .68 * cool * mix(tint, vec3(.38, .78, 1.0), .49)
    + .66 * warm * mix(tint, vec3(1.0, .62, .35), .51)
    + .30 * flare * tint
  );

  // Separate the glancing reflection into fine, curved spectral bands at the lip.
  float arcPhase = 2.0 * azimuth - .78 * t + .22 * sin(3.0 * azimuth + .6 * t);
  float blueArc = glint(r - .952 - .009 * sin(azimuth + t), .015)
    * (.13 + .87 * pow(.5 + .5 * cos(arcPhase), 3.0));
  float amberArc = glint(r - .982 - .006 * sin(azimuth + t), .013)
    * (.13 + .87 * pow(.5 + .5 * cos(arcPhase + .46), 3.0));
  vec3 blueRim = vec3(.18, .66, 1.0);
  vec3 amberRim = vec3(1.0, .60, .20);
  light += .46 * (blueArc * blueRim + amberArc * amberRim);

  float coverage = 1.0 - smoothstep(.979, 1.005, r);
  vec4 bounds = sceneBounds[index];
  vec3 transmitted = vec3(1.0);
  if (bounds.z > 0.0) {
    // Compress the outer rays and sweep them along the silhouette as the view becomes tangential.
    float shear = .17 * edge + wrap * (1.66 + .13 * sin(2.0 * azimuth - t * .7));
    vec2 direction = turn(facing, shear);
    vec2 aroundRim = vec2(-direction.y, direction.x);
    vec2 bent = direction * length(local) * (1.0 - .10 * r - .47 * wrap);
    vec2 scale = vec2(1.0, -1.0) * bounds.zw;
    vec2 uv = bounds.xy + bent * scale;
    vec2 spectrum = (direction * (.015 * edge + .046 * wrap)
      + aroundRim * (.019 * edge + .166 * wrap)) * scale;
    float waveCoverage;
    transmitted = sceneLight(uv, spectrum, .29 * wrap, waveCoverage);
  }

  if (lightAppearance) {
    vec3 dye = mix(pigment, tint, .065);
    dye = mix(dye, blueRim, clamp(.29 * cool * causticGain + .81 * blueArc, 0.0, .85));
    dye = mix(dye, amberRim, clamp(.26 * warm * causticGain + .80 * amberArc, 0.0, .85));
    float absorption = .16 + .23 * z + (.17 * first + .14 * second + .18 * threads) * volume
      + .095 * fresnel + .15 * rim + .14 * causticGain * flare + .21 * (blueArc + amberArc);
    float shine = .28 * reflected + .34 * specular + .085 * rim;
    if (bounds.z > 0.0) {
      vec3 filtered = transmitted * mix(vec3(1.0), dye, absorption);
      pixel = vec4(mix(filtered, vec3(1.0), shine), coverage);
    } else {
      // Matching transparent tint for small tokens without a sampled backdrop.
      float alpha = absorption + shine * (1.0 - absorption);
      pixel = vec4(mix(dye, vec3(1.0), shine / alpha), alpha * coverage);
    }
    return;
  }

  vec3 mapped = light / (1.0 + .30 * light);
  float opacity = .41 + .11 * z + .22 * reflected + .08 * specular + .25 * rim + .15 * causticGain * flare;
  vec3 glass = pow(clamp(mapped, 0.0, 1.0), vec3(.83));
  if (bounds.z > 0.0) {
    // Keep the live lines legible as they pass through the colored body of the orb.
    float detail = smoothstep(.19, .72, max(max(transmitted.r, transmitted.g), transmitted.b));
    float veil = mix(opacity, opacity * .52, detail);
    pixel = vec4(mix(transmitted, glass, veil), coverage);
    return;
  }
  pixel = vec4(glass, opacity * coverage);
}`;

function compileGlass(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function rgb(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
}

function localBox(element, frame) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left - frame.left, y: top - frame.top, width, height };
}

function lensesOverlap(a, b) {
  const x = a.x + a.width / 2 - b.x - b.width / 2;
  const y = a.y + a.height / 2 - b.y - b.height / 2;
  return Math.hypot(x, y) < (a.width + b.width) / 2;
}

function strokeCircle(ctx, box, color, width) {
  ctx.beginPath();
  ctx.arc(box.x + box.width / 2, box.y + box.height / 2, (box.width - width) / 2, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function chevron(ctx, x, y, size, angle, color, width) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-size / 2, -size / 2);
  ctx.lineTo(0, 0);
  ctx.lineTo(-size / 2, size / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function drawArenaScene(ctx, root, frame) {
  const guide = root.querySelector('.flight-guide');
  const guideBox = localBox(guide, frame);
  const guideStyle = getComputedStyle(guide);
  chevron(ctx, guideBox.x + guideBox.width * .76, guideBox.y + guideBox.height / 2,
    guideBox.height, 0, guideStyle.borderTopColor, parseFloat(guideStyle.borderTopWidth));

  const orbit = root.querySelector('.orbit-ring');
  const orbitBox = localBox(orbit, frame);
  const orbitStyle = getComputedStyle(orbit);
  const line = parseFloat(orbitStyle.borderTopWidth);
  const radius = (orbitBox.width - line) / 2;
  const cx = orbitBox.x + orbitBox.width / 2;
  const cy = orbitBox.y + orbitBox.height / 2;
  strokeCircle(ctx, orbitBox, orbitStyle.borderTopColor, line);
  for (const degrees of [-72, 48, 168]) {
    const angle = degrees * Math.PI / 180;
    chevron(ctx, cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius,
      9, angle + Math.PI / 2, orbitStyle.borderTopColor, line);
  }
}

class OpticalBackdrop {
  constructor(root, drawStatic, liveLayers = []) {
    this.root = root;
    this.drawStatic = drawStatic;
    this.liveLayers = liveLayers;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'glass-scene';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.baseContext = this.base.getContext('2d');
  }

  draw(appearance) {
    const frame = this.root.getBoundingClientRect();
    if (!frame.width || !frame.height || !this.ctx || !this.baseContext) return null;

    const density = Math.min(1.4, window.devicePixelRatio);
    const width = Math.round(frame.width * density);
    const height = Math.round(frame.height * density);
    this.sceneChanged = this.appearance !== appearance || !this.frame
      || frame.width !== this.frame.width || frame.height !== this.frame.height
      || width !== this.canvas.width || height !== this.canvas.height;
    if (this.sceneChanged) {
      this.appearance = appearance;
      this.canvas.width = this.base.width = width;
      this.canvas.height = this.base.height = height;
      this.scaleX = width / frame.width;
      this.scaleY = height / frame.height;
      this.baseContext.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);
      const style = getComputedStyle(this.root.parentElement);
      this.baseContext.fillStyle = style.backgroundColor;
      this.ringShadow = style.getPropertyValue('--receive-glow').trim();
      this.baseContext.fillRect(0, 0, frame.width, frame.height);
      this.drawStatic?.(this.baseContext, this.root, frame);
      this.layerBoxes = this.liveLayers.map((layer) => localBox(layer, frame));
      if (!this.liveLayers.length) this.ctx.drawImage(this.base, 0, 0);
    }

    if (this.liveLayers.length) {
      this.ctx.drawImage(this.base, 0, 0);
      for (const [index, layer] of this.liveLayers.entries()) {
        const box = this.layerBoxes[index];
        this.ctx.shadowColor = this.ringShadow;
        this.ctx.shadowBlur = layer.id === 'receive-ring' ? 4 * density : 0;
        this.ctx.drawImage(layer, box.x * this.scaleX, box.y * this.scaleY,
          box.width * this.scaleX, box.height * this.scaleY);
      }
      this.ctx.shadowBlur = 0;
    }
    if (!this.canvas.isConnected) {
      this.root.prepend(this.canvas);
      this.root.classList.add('scene-lensed');
    }
    this.frame = frame;
    return frame;
  }

  remove() {
    this.root.classList.remove('scene-lensed');
    this.canvas.remove();
  }
}

export function animateOrbLight(reducedMotion, effects) {
  const colors = Object.keys(GLASS_COLORS);
  const palette = Object.values(GLASS_COLORS).map(({ dark, light, highlight }) => ({
    dark: rgb(dark), light: rgb(light), highlight: rgb(highlight),
  }));
  const width = GLASS_SIZE * GLASS_COLUMNS;
  const height = Math.max(450, GLASS_SIZE * (GLASS_BATCH / GLASS_COLUMNS));
  const options = { antialias: false, depth: false, premultipliedAlpha: false, powerPreference: 'low-power' };
  let atlas;
  let gl;
  if (typeof OffscreenCanvas === 'function') {
    atlas = new OffscreenCanvas(width, height);
    gl = atlas.getContext('webgl2', options);
  }
  if (!gl) {
    atlas = document.createElement('canvas');
    atlas.width = width;
    atlas.height = height;
    gl = atlas.getContext('webgl2', options);
  }
  if (!gl) return;

  const vertex = compileGlass(gl, gl.VERTEX_SHADER, glassVertex);
  const fragment = compileGlass(gl, gl.FRAGMENT_SHADER, glassFragment);
  if (!vertex || !fragment) return;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

  gl.useProgram(program);
  const uniforms = Object.fromEntries(['time', 'tileSize', 'tileCount', 'scene', 'pigments[0]', 'highlights[0]', 'sceneBounds[0]',
    'wave', 'waveUnits', 'waveTint', 'sceneOutput', 'screenRipple', 'lightAppearance']
    .map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1f(uniforms.tileSize, GLASS_SIZE);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(uniforms.scene, 0);

  const lobby = new OpticalBackdrop(document.querySelector('.intro-art'), null, [document.getElementById('lobby-stars')]);
  const arena = new OpticalBackdrop(document.getElementById('arena'), drawArenaScene,
    [document.getElementById('launch-ring'), document.getElementById('receive-ring')]);
  const warped = document.createElement('canvas');
  warped.className = 'glass-warp';
  warped.setAttribute('aria-hidden', 'true');
  warped.hidden = true;
  const warpContext = warped.getContext('2d');
  const overlap = document.createElement('canvas');
  const overlapContext = overlap.getContext('2d');
  const pigmentData = new Float32Array(GLASS_BATCH * 4);
  const highlightData = new Float32Array(GLASS_BATCH * 3);
  const sceneData = new Float32Array(GLASS_BATCH * 4);
  const surfaces = new WeakMap();
  let lastFrame = -Infinity;
  let source = null;
  let textureWidth = 1;
  let textureHeight = 1;

  function uploadScene(canvas) {
    if (textureWidth !== canvas.width || textureHeight !== canvas.height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      textureWidth = canvas.width;
      textureHeight = canvas.height;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    }
    source = canvas;
  }

  function paintBatch(batch, frame, appearance) {
    sceneData.fill(0);
    for (const [slot, { index, box }] of batch.entries()) {
      pigmentData.set([...palette[index][appearance], index * 1.31], slot * 4);
      highlightData.set(palette[index].highlight, slot * 3);
      if (box) sceneData.set([
        (box.x + box.width / 2) / frame.width,
        (box.y + box.height / 2) / frame.height,
        box.width / (2 * frame.width),
        box.height / (2 * frame.height),
      ], slot * 4);
    }
    gl.uniform1i(uniforms.tileCount, batch.length);
    gl.uniform4fv(uniforms['pigments[0]'], pigmentData);
    gl.uniform3fv(uniforms['highlights[0]'], highlightData);
    gl.uniform4fv(uniforms['sceneBounds[0]'], sceneData);
    gl.viewport(0, 0, width, GLASS_SIZE * Math.ceil(batch.length / GLASS_COLUMNS));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const bitmap = atlas.transferToImageBitmap?.();
    for (const [slot, { ball, surface }] of batch.entries()) {
      const { context, canvas } = surface;
      const x = slot % GLASS_COLUMNS * GLASS_SIZE;
      const y = height - (Math.floor(slot / GLASS_COLUMNS) + 1) * GLASS_SIZE;
      context.clearRect(0, 0, GLASS_SIZE, GLASS_SIZE);
      context.drawImage(bitmap ?? atlas, x, y, GLASS_SIZE, GLASS_SIZE, 0, 0, GLASS_SIZE, GLASS_SIZE);
      if (!canvas.isConnected) {
        ball.append(canvas);
        ball.classList.add('has-light');
      }
    }
    bitmap?.close();
  }

  function paint(now) {
    if (gl.isContextLost()) {
      for (const ball of document.querySelectorAll('.orb.has-light')) {
        ball.classList.remove('has-light');
        surfaces.get(ball).canvas.remove();
      }
      lobby.remove();
      arena.remove();
      warped.remove();
      return;
    }
    requestAnimationFrame(paint);
    if (now - lastFrame < 32) return;
    lastFrame = now;
    const time = reducedMotion.matches ? 1.1 : now / 1000;
    const appearance = document.documentElement.dataset.appearance === 'light' ? 'light' : 'dark';
    const backdrop = arena.root.closest('[hidden]') ? lobby : arena;
    const frame = backdrop.draw(appearance);
    const balls = [];
    for (const ball of document.querySelectorAll('.orb[data-color]')) {
      if (ball.closest('[hidden]')) continue;
      const index = colors.indexOf(ball.dataset.color);
      if (index < 0) continue;
      let surface = surfaces.get(ball);
      if (!surface) {
        const canvas = document.createElement('canvas');
        canvas.className = 'orb-light';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.width = canvas.height = GLASS_SIZE;
        const context = canvas.getContext('2d');
        if (!context) continue;
        surface = { canvas, context };
        surfaces.set(ball, surface);
      }
      const box = frame && backdrop.root.contains(ball) ? localBox(ball, frame) : null;
      balls.push({ ball, surface, index, box });
    }
    if (!balls.length) return;

    if (frame && (source !== backdrop.canvas || backdrop.liveLayers.length || backdrop.sceneChanged)) {
      uploadScene(backdrop.canvas);
    }

    const wave = backdrop === arena && frame ? effects.wave : null;
    warped.hidden = !wave;
    gl.uniform1i(uniforms.lightAppearance, Number(appearance === 'light'));
    gl.uniform1i(uniforms.screenRipple, Number(Boolean(wave?.fullscreen)));
    if (wave) {
      gl.uniform4f(uniforms.wave, wave.x / frame.width, wave.y / frame.height, wave.radius, wave.strength);
      gl.uniform2f(uniforms.waveUnits, frame.width / effects.size, frame.height / effects.size);
      gl.uniform3fv(uniforms.waveTint, rgb(PALETTES[wave.color].flare));
      if (warpContext) {
        const scale = Math.min(1.4, width / frame.width, height / frame.height);
        const w = Math.round(scale * frame.width);
        const h = Math.round(scale * frame.height);
        if (warped.width !== w || warped.height !== h) {
          warped.width = w;
          warped.height = h;
        }
        gl.uniform2f(uniforms.sceneOutput, w, h);
        gl.viewport(0, 0, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const bitmap = atlas.transferToImageBitmap?.();
        warpContext.clearRect(0, 0, w, h);
        warpContext.drawImage(bitmap ?? atlas, 0, height - h, w, h, 0, 0, w, h);
        bitmap?.close();
        if (!warped.isConnected) arena.canvas.after(warped);
      }
    } else {
      gl.uniform4f(uniforms.wave, 0, 0, 0, 0);
    }
    gl.uniform2f(uniforms.sceneOutput, 0, 0);

    gl.uniform1f(uniforms.time, time);
    for (let start = 0; start < balls.length; start += GLASS_BATCH) {
      paintBatch(balls.slice(start, start + GLASS_BATCH), frame, appearance);
    }

    if (backdrop === lobby && overlapContext) {
      const lenses = balls.filter(({ box }) => box);
      for (const [index, front] of lenses.entries()) {
        const behind = lenses.slice(0, index).filter(({ box }) => lensesOverlap(front.box, box));
        if (!behind.length) continue;
        const { canvas, scaleX, scaleY } = lobby;
        if (overlap.width !== canvas.width || overlap.height !== canvas.height) {
          overlap.width = canvas.width;
          overlap.height = canvas.height;
        }
        // Refract the spheres already painted behind this one, in their screen order.
        overlapContext.drawImage(canvas, 0, 0);
        for (const { box, surface } of behind) {
          overlapContext.drawImage(surface.canvas, box.x * scaleX, box.y * scaleY,
            box.width * scaleX, box.height * scaleY);
        }
        uploadScene(overlap);
        paintBatch([front], frame, appearance);
      }
    }
  }
  requestAnimationFrame(paint);
}
