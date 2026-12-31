import { LEADERBOARD_LIMIT, MIXES, Relay, readLeaderboard, readResult, saveLeaderboard, saveResult } from './game.mjs?v=touch-controls';
import { MIX_RIPPLE_MS, SpellEffects, animateOrbLight, animateHeartRestoration } from './spell-effects.mjs';
import { unlockLaunchAudio, playLaunchAudio, playRestoreAudio } from './launch-audio.mjs';
import { MESSAGES } from './locale.mjs?v=touch-controls';

const $ = (id) => document.getElementById(id);
const storage = (() => {
  try { return localStorage; } catch { return null; }
})();
const languageKey = 'color-relay.language';
const displayModeKey = 'color-relay.display-mode';
let preferredDisplayMode;
try {
  const savedMode = storage?.getItem(displayModeKey);
  if (savedMode === 'touch' || savedMode === 'keyboard') preferredDisplayMode = savedMode;
} catch {}
let language = 'zh-CN';
try { if (storage?.getItem(languageKey) === 'en') language = 'en'; } catch {}
let copy = MESSAGES[language];
let lastResult = readResult(storage);
let leaderboardStorage = storage;
let recentRounds = readLeaderboard(leaderboardStorage);
let lobbyView;
const lobby = $('lobby');
const gameScreen = $('game');
const startButton = $('start');
const displayModeButton = $('display-mode');
const landscapePrompt = $('landscape-prompt');
const touchLaunch = $('touch-launch');
const touchRotate = $('touch-rotate');
const roundResult = $('round-result');
const instructions = $('instructions');
const roundSummary = $('round-summary');
const olderRecords = $('older-records');
const olderRecordsToggle = $('older-records-toggle');
const game = new Relay(Math.random, handleGameEvent);
const queue = $('queue');
const orbit = $('orbit');
const flights = $('flights');
const fallenBalls = $('fallen-balls');
const ballDrops = [];
const feedback = $('feedback');
const timeText = $('time-text');
const timerLabel = $('timer-label');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const touchPrimary = matchMedia('(pointer: coarse)');
const portrait = matchMedia('(orientation: portrait)');
const effects = new SpellEffects($('spell-effects'), $('sand-trail'), $('mix-ripple'),
  $('launch-ring'), $('receive-ring'), $('orbit-ring'), reducedMotion);
let frame = 0;
let feedbackUntil = 0;
let feedbackMessage;
let timerState = 'waiting';
let entryActions;
let restoringHeart;
let fuseWipeStarted = null;
let fuseWhite = 0;
let touchLayout = false;
let pausedAt = null;
let pausedDuration = 0;
let pendingSummary;

const FULL_TURN = Math.PI * 2;
const INHERITED_SLOT = 2;
const FUSE_WIPE_MS = 620;
const LOBBY_VISIBLE_ROUNDS = 4;
const ENTRY_ORBITS = {
  red: { heading: -43, tilt: 59, diagonal: true },
  blue: { heading: 38, tilt: -63 },
  yellow: { heading: -14, tilt: 68 },
};

function gameTime() {
  return (pausedAt ?? performance.now()) - pausedDuration;
}

function element(className, textContent = '') {
  const node = document.createElement('span');
  node.className = className;
  node.textContent = textContent;
  return node;
}

function orb(color, className = '') {
  const ball = element(`orb ${className}`.trim());
  ball.dataset.color = color;
  return ball;
}

function token(value, selected = false, label = false) {
  const icon = element('token-icon');
  if (selected) icon.dataset.selected = '';
  if (value === 'heart') icon.append(element('heart'));
  else if (value) icon.append(orb(value));
  else icon.append(element('empty'));
  if (!label) return icon;
  const item = element('token');
  item.append(icon, element('token-label', value === 'heart' ? copy.heart : copy.colors[value] ?? '—'));
  return item;
}

function targetColor() {
  return lastResult.slots?.[lastResult.chosen] ?? null;
}

function renderRoundRecords(list, rounds, offset = 0) {
  list.replaceChildren(...rounds.map((round, index) => {
    const position = offset + index;
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = position === 0 ? copy.currentRound : position;
    const score = document.createElement('td');
    score.textContent = round.score;
    const combo = document.createElement('td');
    combo.textContent = round.maxCombo;
    row.append(label, score, combo);
    return row;
  }));
}

function renderLeaderboard() {
  $('leaderboard').hidden = !recentRounds.length;
  const olderRounds = recentRounds.slice(LOBBY_VISIBLE_ROUNDS);
  olderRecordsToggle.hidden = !olderRounds.length;
  renderRoundRecords($('leaderboard-list'), recentRounds.slice(0, LOBBY_VISIBLE_ROUNDS));
  renderRoundRecords($('older-records-list'), olderRounds, LOBBY_VISIBLE_ROUNDS);
}

function setOlderRecordsExpanded(expanded) {
  olderRecords.hidden = !expanded;
  olderRecordsToggle.setAttribute('aria-expanded', String(expanded));
  olderRecordsToggle.dataset.text = expanded ? 'hideOlderRecords' : 'showOlderRecords';
  olderRecordsToggle.textContent = copy.staticText[olderRecordsToggle.dataset.text];
  if (expanded) olderRecords.scrollTop = 0;
}

function syncRoundSummary() {
  if (!landscapePrompt.hidden) {
    if (roundSummary.open) roundSummary.close();
    return;
  }
  if (!pendingSummary || instructions.open || roundSummary.open) return;
  $('summary-combo').textContent = pendingSummary.maxCombo;
  $('summary-score').textContent = pendingSummary.score;
  roundSummary.showModal();
}

function closeRoundSummary() {
  if (!roundSummary.open) return;
  pendingSummary = null;
  roundSummary.close();
  showLobby(true);
}

function showLobby(ended = false) {
  cancelAnimationFrame(frame);
  cancelHeartRestoration();
  effects.reset();
  fallenBalls.replaceChildren();
  ballDrops.length = 0;
  game.phase = 'lobby';
  gameScreen.hidden = true;
  lobby.hidden = false;
  lobbyView = { ended };
  document.documentElement.dataset.color = targetColor() ?? 'white';
  setOlderRecordsExpanded(false);
  renderLobby();
  if (ended) startButton.focus({ preventScroll: true });
}

function renderLobby() {
  const { ended } = lobbyView;
  const color = targetColor();
  const [title, accent] = ended ? copy.roundTitle : copy.lobbyTitle;
  $('lobby-kicker').textContent = ended ? copy.roundKicker : copy.lobbyKicker;
  $('lobby-title').replaceChildren(
    document.createTextNode(title), element('', accent),
  );
  if (ended) {
    $('result-combo').textContent = game.maxCombo;
    $('result-score').textContent = game.score;
  }
  roundResult.hidden = !ended;
  $('last-palette').replaceChildren(...(lastResult.slots ?? [null, null, null])
    .map((value, index) => token(value, index === lastResult.chosen, true)));
  $('next-palette').replaceChildren(token('heart', false, true), token('heart', false, true),
    token(color ?? 'heart', Boolean(color), true));
  renderLeaderboard();
}

function renderHealth() {
  const hearts = $('hearts');
  for (const [index, value] of game.lives.entries()) {
    if (index === INHERITED_SLOT && restoringHeart) continue;
    const inherited = index === INHERITED_SLOT && Boolean(game.inherited);
    const icon = token(value === 'heart' || inherited ? value : null, inherited);
    if (hearts.children[index]) hearts.children[index].replaceWith(icon);
    else hearts.append(icon);
  }
  const remaining = game.lives.filter((value) => value === 'heart').length;
  hearts.setAttribute('aria-label', copy.hearts(remaining, copy.colors[game.inherited]));
  $('target').hidden = !game.inherited;
  if (!game.inherited) return;

  const formula = $('target-formula');
  const [first, second] = MIXES[game.inherited];
  const description = copy.formula(copy.colors[first], copy.colors[second], copy.colors[game.inherited]);
  if (formula.getAttribute('aria-label') === description) return;
  formula.setAttribute('aria-label', description);
  formula.replaceChildren(token(first, false, true), element('formula-sign', '+'),
    token(second, false, true), element('formula-sign', '='), token(game.inherited, false, true));
}

function cancelHeartRestoration() {
  restoringHeart?.abort();
  restoringHeart = null;
}

async function restoreHeart({ flight, color }) {
  const playback = playRestoreAudio(flight.audioClip).catch(() => undefined);
  if (reducedMotion.matches) {
    startFuseWipe();
    return;
  }

  const slot = $('hearts').children[INHERITED_SLOT];
  const restoration = new AbortController();
  restoringHeart = restoration;
  try {
    const timing = await playback;
    if (!restoration.signal.aborted) {
      await animateHeartRestoration(slot, element('heart'), color, timing, restoration.signal, startFuseWipe);
    }
  } finally {
    if (restoringHeart === restoration) {
      startFuseWipe();
      restoringHeart = null;
      renderHealth();
    }
  }
}

function startFuseWipe() {
  fuseWipeStarted ??= gameTime();
}

function updateFuseWipe(now) {
  if (fuseWipeStarted === null || fuseWhite === 1) return;
  const progress = Math.min(1, Math.max(0, (now - fuseWipeStarted) / FUSE_WIPE_MS));
  const white = reducedMotion.matches ? 1 : smoothstep(progress);
  if (white === fuseWhite) return;
  fuseWhite = white;
  timeText.dataset.fuseWipe = white === 1 ? 'complete' : 'active';
  timeText.style.setProperty('--fuse-white', `${white * 100}%`);
}

function dropMixedBall({ slot, color }) {
  const heart = $('hearts').children[slot].getBoundingClientRect();
  const ball = element('fallen-ball');
  ball.dataset.color = color;
  ball.style.left = `${100 * (heart.left + heart.width / 2) / window.innerWidth}%`;
  fallenBalls.append(ball);
  if (reducedMotion.matches) return;

  const floor = ball.getBoundingClientRect();
  const distance = floor.top + floor.height / 2 - (heart.top + heart.height / 2);
  if (distance <= 0) return;

  const gravity = 2400;
  const bounceHeight = Math.min(12, distance * .018);
  const fall = 1000 * Math.sqrt(2 * distance / gravity);
  const bounce = 1000 * Math.sqrt(2 * bounceHeight / gravity);
  const duration = fall + 2 * bounce;
  const accelerate = 'cubic-bezier(.333, 0, .667, .333)';
  const brake = 'cubic-bezier(.333, .667, .667, 1)';
  const animation = ball.animate([
    { transform: `translateY(${-distance}px)`, offset: 0, easing: accelerate },
    { transform: 'translateY(0)', offset: fall / duration, easing: brake },
    { transform: `translateY(${-bounceHeight}px)`, offset: (fall + bounce) / duration, easing: accelerate },
    { transform: 'translateY(0)', offset: 1 },
  ], { duration });
  ballDrops.push(animation.finished.then(() => new Promise((resolve) => setTimeout(resolve, 160))));
}

function renderStats() {
  $('live-combo').textContent = game.combo;
  $('live-score').textContent = game.score;
}

function setTimer(state) {
  timerState = state;
  timerLabel.textContent = (touchLayout && copy.touchTimer[state]) || copy.timer[state];
}

function renderFeedback() {
  feedback.textContent = feedbackMessage
    ? copy.feedback[feedbackMessage.type](copy.colors[feedbackMessage.color]) : '';
}

function captureEntryOrbs() {
  if (reducedMotion.matches) return null;
  const art = lobby.querySelector('.intro-art');
  const artBounds = art.getBoundingClientRect();
  const center = { x: artBounds.left + artBounds.width * .61, y: artBounds.top + artBounds.height / 2 };
  const opacity = Number(getComputedStyle(art).opacity);
  const orbs = [...art.querySelectorAll(':scope > .orb')].map((ball) => {
    const bounds = ball.getBoundingClientRect();
    const visual = element('orb entry-orb');
    const style = getComputedStyle(ball);
    for (const property of ['--light', '--color', '--deep', '--halo']) {
      visual.style.setProperty(property, style.getPropertyValue(property));
    }
    visual.style.width = `${bounds.width}px`;
    const source = ball.querySelector('.orb-light');
    if (source) {
      const canvas = source.cloneNode();
      canvas.getContext('2d').drawImage(source, 0, 0);
      visual.append(canvas);
      visual.classList.add('has-light');
    }
    return { color: ball.dataset.color, bounds, visual, opacity };
  });
  return { center, orbs };
}

const lerp = (from, to, t) => from + (to - from) * t;
const smoothstep = (t) => t ** 2 * (3 - 2 * t);
const wrapAngle = (angle) => ((angle % FULL_TURN) + FULL_TURN) % FULL_TURN;

function entryAngle(start, end, diagonal) {
  if (!diagonal) {
    const difference = end - start;
    const alignment = Math.atan2(Math.sin(difference), Math.cos(difference));
    return (t) => start + FULL_TURN * t + alignment * smoothstep(t);
  }

  // Pass through both ends of the red orbit's tilted long axis on the way in.
  const phase = wrapAngle(start);
  const direction = phase <= Math.PI ? 1 : -1;
  const upperRight = Math.PI + direction * Math.PI;
  const destination = upperRight + direction * wrapAngle(direction * (end - upperRight));
  return (t) => {
    if (t < .22) return lerp(phase, Math.PI, t / .22);
    if (t < .69) return lerp(Math.PI, upperRight, (t - .22) / .47);
    return lerp(upperRight, destination, (t - .69) / .31);
  };
}

function entryKeyframes(from, to, fromCenter, toCenter, opacity, plane) {
  const startX = from.left + from.width / 2 - fromCenter.x;
  const startY = from.top + from.height / 2 - fromCenter.y;
  const endX = to.left + to.width / 2 - toCenter.x;
  const endY = to.top + to.height / 2 - toCenter.y;
  const heading = plane.heading * Math.PI / 180;
  const tilt = plane.tilt * Math.PI / 180;
  const cosHeading = Math.cos(heading);
  const sinHeading = Math.sin(heading);
  const startMajor = startX * cosHeading + startY * sinHeading;
  const startMinor = (startY * cosHeading - startX * sinHeading) / Math.cos(tilt);
  const startRadius = Math.hypot(startMajor, startMinor);
  const endRadius = Math.hypot(endX, endY);
  const angleAt = entryAngle(Math.atan2(startMinor, startMajor), Math.atan2(endY, endX) - heading, plane.diagonal);
  return Array.from({ length: 49 }, (_, index) => {
    const t = index / 48;
    const radius = lerp(startRadius, endRadius, smoothstep(Math.min(1, t / .4)));
    const angle = angleAt(t);
    const inclination = tilt * (1 - smoothstep(Math.max(0, (t - .73) / .27)));
    const major = Math.cos(angle) * radius;
    const minor = Math.sin(angle) * radius;
    const projectedMinor = minor * Math.cos(inclination);
    const x = lerp(fromCenter.x, toCenter.x, t) + major * cosHeading - projectedMinor * sinHeading - from.width / 2;
    const y = lerp(fromCenter.y, toCenter.y, t) + major * sinHeading + projectedMinor * cosHeading - from.height / 2;
    const depth = minor * Math.sin(inclination) * smoothstep(Math.min(1, t / .18));
    const scale = lerp(1, to.width / from.width, t);
    return {
      transform: `translate3d(${x}px, ${y}px, ${depth}px) scale(${scale})`,
      opacity: lerp(opacity, 1, t),
    };
  });
}

function animateEntry({ center, orbs }) {
  const layer = document.createElement('div');
  layer.className = 'entry-orbs';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(...orbs.map(({ visual }) => visual));
  document.body.append(layer);
  const travelTime = 980;
  const handoff = { delay: travelTime, duration: 110, fill: 'both' };
  const animations = [
    lobby.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, easing: 'ease-out', fill: 'both' }),
    gameScreen.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 125, duration: 690, easing: 'ease-in-out', fill: 'both' }),
  ];
  const ring = $('orbit-ring').getBoundingClientRect();
  const trackCenter = { x: ring.left + ring.width / 2, y: ring.top + ring.height / 2 };
  layer.style.perspectiveOrigin = `${trackCenter.x}px ${trackCenter.y}px`;
  for (const { color, bounds, visual, opacity } of orbs) {
    const target = orbit.querySelector(`[data-color="${color}"]`);
    animations.push(
      visual.animate(entryKeyframes(bounds, target.getBoundingClientRect(), center, trackCenter, opacity, ENTRY_ORBITS[color]), {
        duration: travelTime, easing: 'cubic-bezier(.42, .05, .22, 1)', fill: 'both',
      }),
      visual.animate([{ opacity: 1 }, { opacity: 0 }], { ...handoff, fill: 'forwards' }),
      target.animate([{ opacity: 0 }, { opacity: 1 }], handoff),
    );
  }

  function finish() {
    if (!entryActions) return;
    const actions = entryActions;
    entryActions = null;
    window.removeEventListener('resize', finish);
    window.removeEventListener('scroll', finish);
    lobby.hidden = true;
    roundResult.hidden = true;
    lobby.inert = false;
    lobby.classList.remove('is-leaving');
    lobby.style.removeProperty('top');
    gameScreen.inert = false;
    layer.remove();
    for (const animation of animations) animation.cancel();
    gameScreen.focus({ preventScroll: true });
    const now = gameTime();
    feedbackUntil = now + 1400;
    for (const action of actions) action(now);
  }

  window.addEventListener('resize', finish);
  window.addEventListener('scroll', finish, { passive: true });
  void Promise.all(animations.map(({ finished }) => finished)).then(finish, finish);
}

function begin(now) {
  if (game.phase !== 'lobby' || !landscapePrompt.hidden) return;
  const entry = captureEntryOrbs();
  if (entry) {
    entryActions = [];
    lobby.style.top = `${lobby.offsetTop}px`;
    lobby.classList.add('is-leaving');
    lobby.inert = true;
    gameScreen.inert = true;
  } else {
    lobby.hidden = true;
    roundResult.hidden = true;
  }
  gameScreen.hidden = false;
  game.start(now, targetColor());
  frame = requestAnimationFrame(renderFrame);
  if (entry) animateEntry(entry);
  else gameScreen.focus({ preventScroll: true });
}

function pressA(now) {
  if (entryActions) entryActions.push(pressA);
  else if (game.phase === 'lobby') begin(now);
  else game.fire(now);
}

function rotate(now) {
  if (entryActions) entryActions.push(rotate);
  else game.rotate(now, !reducedMotion.matches);
}

function orbitPosition(index, angle) {
  const radians = Math.PI + (index + angle) * Math.PI * 2 / 3;
  const x = Math.cos(radians);
  return { x, y: Math.sin(radians), scale: .55 + .45 * Math.max(0, -x) ** 3 };
}

function updateOrbit(now) {
  const angle = game.orbitAngleAt(now);
  const receiving = game.receiverIndexAt(now);
  let receiver;
  for (const [index, ball] of [...orbit.children].entries()) {
    const { x, y, scale } = orbitPosition(index, angle);
    ball.style.setProperty('--x', `calc(var(--radius) * ${x.toFixed(5)})`);
    ball.style.setProperty('--y', `calc(var(--radius) * ${y.toFixed(5)})`);
    ball.style.setProperty('--scale', scale.toFixed(4));
    ball.style.zIndex = Math.round((1 - x) * 10);
    if (index === receiving) receiver = { x, y, scale };
  }
  return receiver;
}

function flash(event) {
  feedbackMessage = event;
  renderFeedback();
  const now = gameTime();
  feedbackUntil = now + 900;
  if (!event.flight) return;

  const caught = event.type === 'catch';
  effects.impact = {
    ...orbitPosition(event.receiverIndex, game.orbitAngleAt(event.now)),
    type: event.type,
    color: event.color ?? event.receiver,
    start: now,
  };
  if (caught && !reducedMotion.matches) {
    const ball = orbit.children[event.receiverIndex];
    ball.classList.remove('fusing');
    void ball.offsetWidth;
    ball.classList.add('fusing');
  }
}

function handleGameEvent(event) {
  switch (event.type) {
    case 'start':
      touchLaunch.disabled = touchRotate.disabled = false;
      fuseWipeStarted = null;
      fuseWhite = 0;
      timeText.removeAttribute('data-fuse-wipe');
      timeText.style.removeProperty('--fuse-white');
      queue.replaceChildren(...game.queue.map((color, index) => {
        const ball = orb(color, 'queue-ball');
        ball.dataset.slot = index;
        return ball;
      }));
      orbit.replaceChildren(...game.orbit.map((color) => orb(color, 'orbit-ball')));
      flights.replaceChildren();
      effects.reset();
      effects.resize();
      updateOrbit(event.now);
      renderHealth();
      renderStats();
      setTimer('waiting');
      feedbackMessage = game.inherited ? null : { type: 'aim' };
      renderFeedback();
      feedbackUntil = event.now + 1400;
      break;
    case 'fire': {
      event.flight.audioClip = playLaunchAudio();
      setTimer('running');
      queue.lastElementChild.remove();
      [...queue.children].forEach((ball, index) => { ball.dataset.slot = index + 1; });
      const next = orb(game.queue[0], 'queue-ball new');
      next.dataset.slot = 0;
      queue.prepend(next);
      const projectile = orb(event.flight.color, 'projectile');
      event.flight.node = projectile;
      flights.append(projectile);
      if (effects.impact?.type === 'mix') {
        effects.impact = null;
        effects.render(gameTime(), game.flights);
      }
      break;
    }
    case 'catch':
    case 'mix':
    case 'restore':
    case 'timeout':
      event.flight?.node.remove();
      if (event.slot === INHERITED_SLOT && restoringHeart) {
        startFuseWipe();
        cancelHeartRestoration();
      }
      if (event.type === 'mix') dropMixedBall(event);
      if (event.type === 'restore') void restoreHeart(event);
      if (event.type !== 'catch') renderHealth();
      if (event.type === 'mix' || event.type === 'restore') setTimer('paused');
      renderStats();
      flash(event);
      break;
    case 'end': {
      touchLaunch.disabled = touchRotate.disabled = true;
      lastResult = event.result;
      const previousRounds = readLeaderboard(leaderboardStorage, recentRounds);
      for (const badge of document.querySelectorAll('[data-record-stat]')) {
        const stat = badge.dataset.recordStat;
        badge.hidden = previousRounds.some((round) => round[stat] >= event.round[stat]);
      }
      recentRounds = previousRounds.length >= LEADERBOARD_LIMIT
        ? [event.round]
        : [event.round, ...previousRounds];
      try { saveLeaderboard(leaderboardStorage, recentRounds); } catch { leaderboardStorage = null; }
      setTimer('ended');
      try { saveResult(storage, lastResult); } catch { /* Keep the result in memory. */ }
      flights.replaceChildren();
      const rippleLeft = effects.impact?.type === 'mix'
        ? effects.impact.start + MIX_RIPPLE_MS - gameTime()
        : 0;
      const impactDelay = new Promise((resolve) => setTimeout(resolve, Math.max(480, rippleLeft)));
      void Promise.all([impactDelay, ...ballDrops]).then(() => {
        pendingSummary = event.round;
        syncRoundSummary();
      });
      break;
    }
  }
}

function renderFrame() {
  frame = requestAnimationFrame(renderFrame);
  if (pausedAt !== null) return;
  const now = gameTime();
  game.advance(now);
  let remaining = 0;
  if (game.phase === 'playing') {
    remaining = game.deadline === null ? game.interval : Math.max(0, game.deadline - now);
  }
  timeText.firstChild.nodeValue = (remaining / 1000).toFixed(2);
  updateFuseWipe(now);
  const receiver = updateOrbit(now);
  effects.render(now, game.flights, receiver, remaining / game.interval, fuseWhite);
  if (feedbackMessage && now >= feedbackUntil && game.phase === 'playing') {
    feedbackMessage = null;
    renderFeedback();
  }
}

function syncPause() {
  const blocked = instructions.open || !landscapePrompt.hidden;
  if (blocked) {
    pausedAt ??= performance.now();
  } else if (pausedAt !== null) {
    pausedDuration += performance.now() - pausedAt;
    pausedAt = null;
  }
}

function renderDisplayModeLabel() {
  const next = touchLayout ? 'keyboard' : 'touch';
  displayModeButton.textContent = copy.displayMode[next];
  displayModeButton.setAttribute('aria-label', copy.displayModeAction[next]);
  setTimer(timerState);
}

function syncDisplayMode() {
  touchLayout = (preferredDisplayMode ?? (touchPrimary.matches ? 'touch' : 'keyboard')) === 'touch';
  document.documentElement.dataset.controls = touchLayout ? 'touch' : 'keyboard';
  landscapePrompt.hidden = !touchLayout || !portrait.matches;
  touchLaunch.hidden = touchRotate.hidden = !touchLayout;
  displayModeButton.hidden = false;
  renderDisplayModeLabel();
  syncPause();
  syncRoundSummary();
  if (!gameScreen.hidden && landscapePrompt.hidden) effects.resize();
}

function bindTouchAction(button, action) {
  function activate() {
    if (touchLayout && pausedAt === null && game.phase === 'playing') action(gameTime());
  }

  let handledTouch = false;
  button.addEventListener('pointerdown', (event) => {
    handledTouch = event.pointerType === 'touch';
    if (handledTouch) activate();
  });
  button.addEventListener('click', (event) => {
    // Touch presses already fired on pointerdown, including a second finger.
    if (event.detail === 0 || !handledTouch) activate();
    handledTouch = false;
  });
}

window.addEventListener('click', unlockLaunchAudio, { capture: true });
window.addEventListener('keydown', unlockLaunchAudio, { capture: true });
startButton.addEventListener('click', () => begin(gameTime()));
for (const media of [touchPrimary, portrait]) media.addEventListener('change', syncDisplayMode);
displayModeButton.addEventListener('click', () => {
  preferredDisplayMode = touchLayout ? 'keyboard' : 'touch';
  try { storage?.setItem(displayModeKey, preferredDisplayMode); } catch {}
  syncDisplayMode();
});
bindTouchAction(touchLaunch, pressA);
bindTouchAction(touchRotate, rotate);
$('open-instructions').addEventListener('click', () => {
  if (game.phase === 'ended' || instructions.open) return;
  instructions.showModal();
  syncPause();
});
instructions.addEventListener('close', () => {
  syncPause();
  syncRoundSummary();
});
$('close-summary').addEventListener('click', closeRoundSummary);
olderRecordsToggle.addEventListener('click', () => setOlderRecordsExpanded(olderRecords.hidden));
roundSummary.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeRoundSummary();
});
orbit.addEventListener('animationend', (event) => {
  if (event.animationName === 'spell-jelly') event.target.classList.remove('fusing');
});
window.addEventListener('keydown', (event) => {
  if (pausedAt !== null || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (roundSummary.open && (event.code === 'KeyA' || event.code === 'KeyL')) {
    event.preventDefault();
    closeRoundSummary();
  } else if (event.code === 'KeyA') {
    event.preventDefault();
    pressA(gameTime());
  } else if (event.code === 'KeyL' && game.phase === 'playing') {
    event.preventDefault();
    rotate(gameTime());
  }
});

const appearanceButton = $('appearance');
const languageButton = $('language');

function renderAppearanceLabel() {
  $('appearance-label').textContent = document.documentElement.dataset.appearance === 'light' ? copy.dark : copy.light;
}

function setAppearance(isLight) {
  document.documentElement.dataset.appearance = isLight ? 'light' : 'dark';
  renderAppearanceLabel();
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).backgroundColor;
  effects.refreshTheme();
}

function renderLanguage() {
  document.documentElement.lang = language;
  document.title = copy.pageTitle;
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = copy.staticText[node.dataset.text];
  }
  for (const node of document.querySelectorAll('[data-label]')) {
    node.setAttribute('aria-label', copy.staticText[node.dataset.label]);
  }
  const [next, label, ariaLabel] = copy.languageButton;
  languageButton.lang = next;
  languageButton.textContent = label;
  languageButton.setAttribute('aria-label', ariaLabel);
  renderDisplayModeLabel();
  renderAppearanceLabel();
  if (!lobby.hidden && lobbyView) renderLobby();
  if (!gameScreen.hidden) {
    renderHealth();
    renderFeedback();
  }
}

appearanceButton.addEventListener('click', () => {
  const isLight = document.documentElement.dataset.appearance !== 'light';
  setAppearance(isLight);
  try { storage?.setItem('color-relay.appearance', isLight ? 'light' : 'dark'); } catch {}
});
languageButton.addEventListener('click', () => {
  language = languageButton.lang;
  copy = MESSAGES[language];
  try { storage?.setItem(languageKey, language); } catch {}
  renderLanguage();
});
languageButton.disabled = false;
renderLanguage();
setAppearance(document.documentElement.dataset.appearance === 'light');
showLobby();
syncDisplayMode();
animateOrbLight(reducedMotion, effects);
