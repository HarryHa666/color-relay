export const COLORS = Object.freeze({
  red: '红色', yellow: '黄色', blue: '蓝色',
  orange: '橙色', green: '绿色', purple: '紫色',
});
export const PRIMARIES = ['red', 'yellow', 'blue'];
export const MIXES = {
  orange: ['red', 'yellow'],
  green: ['yellow', 'blue'],
  purple: ['red', 'blue'],
};
export const INTERVAL = 3000;
const FIRST_ACCELERATION_COMBO = 21;
const RESTART_ACCELERATION_COMBO = 10;
const SECOND_COMBO_THRESHOLD = 40;
const FIRST_INTERVAL_FLOOR = 1500;
const RESTART_INTERVAL_FLOOR = INTERVAL - 1400;
const MIN_INTERVAL = 1200;
const FIRST_INTERVAL_STEP = 75;
const SECOND_INTERVAL_STEP = 30;
export const FLIGHT = 300;
export const LEADERBOARD_LIMIT = 20;
const LEADERBOARD_KEY = 'color-relay.leaderboard.v2';
const LEGACY_LEADERBOARD_KEY = 'color-relay.leaderboard.v1';
const ORBIT_TURN_MS = 135;
const isMix = (color) => Object.hasOwn(MIXES, color);

function sample(items, random) {
  return items[Math.floor(random() * items.length)];
}

export function mix(a, b) {
  if (a === b) return null;
  return Object.keys(MIXES).find((color) => MIXES[color].includes(a) && MIXES[color].includes(b));
}

export function readResult(storage) {
  try {
    const result = JSON.parse(storage.getItem('color-relay.result.v1'));
    if (result?.slots?.length === 3 && result.slots.every((color) => color === null || isMix(color))) {
      return {
        slots: result.slots,
        chosen: isMix(result.slots[result.chosen]) ? result.chosen : -1,
      };
    }
  } catch {
    // The default applies to a first visit or unavailable storage.
  }
  return { slots: null, chosen: -1 };
}

export function saveResult(storage, result) {
  storage.setItem('color-relay.result.v1', JSON.stringify(result));
}

export function readLeaderboard(storage, fallback = []) {
  try {
    const history = JSON.parse(storage?.getItem(LEADERBOARD_KEY)
      ?? storage?.getItem(LEGACY_LEADERBOARD_KEY) ?? 'null');
    if (Array.isArray(history)) {
      return history.filter((round) => round && Number.isSafeInteger(round.score) && round.score >= 0
        && Number.isSafeInteger(round.maxCombo) && round.maxCombo >= 0)
        .slice(0, LEADERBOARD_LIMIT)
        .map(({ score, maxCombo }) => ({ score, maxCombo }));
    }
  } catch {
    // Keep this page's history if local storage is unavailable.
  }
  return fallback;
}

export function saveLeaderboard(storage, history) {
  storage?.setItem(LEADERBOARD_KEY, JSON.stringify(history));
}

export class Relay {
  constructor(random = Math.random, onEvent = () => {}) {
    this.random = random;
    this.onEvent = onEvent;
    this.phase = 'lobby';
  }

  draw() {
    return sample(PRIMARIES, this.random);
  }

  start(now, inherited = null) {
    this.phase = 'playing';
    this.queue = [this.draw(), this.draw(), this.draw()];
    this.orbit = [...PRIMARIES];
    this.rotation = 0;
    this.rotationFrom = 0;
    this.rotationAt = now;
    this.inherited = isMix(inherited) ? inherited : null;
    this.lives = ['heart', 'heart', this.inherited ?? 'heart'];
    this.interval = INTERVAL;
    this.deadline = null;
    this.flights = [];
    this.combo = 0;
    this.maxCombo = 0;
    this.comboInterrupted = false;
    this.score = 0;
    this.onEvent({ type: 'start', now });
  }

  fire(now) {
    this.advance(now);
    if (this.phase !== 'playing') return;
    const flight = { color: this.queue.pop(), start: now, arrival: now + FLIGHT };
    this.queue.unshift(this.draw());
    this.flights.push(flight);
    this.deadline = now + this.interval;
    this.onEvent({ type: 'fire', now, flight });
  }

  rotate(now, animate = true) {
    this.advance(now);
    if (this.phase !== 'playing') return;
    this.rotationFrom = animate ? this.orbitAngleAt(now) : this.rotation + 1;
    this.rotationAt = now;
    this.rotation += 1;
    this.onEvent({ type: 'rotate', now });
  }

  orbitAngleAt(now) {
    const progress = Math.max(0, Math.min(1, (now - this.rotationAt) / ORBIT_TURN_MS));
    return this.rotationFrom + (this.rotation - this.rotationFrom) * (1 - (1 - progress) ** 2);
  }

  receiverIndexAt(now) {
    const slot = Math.round(this.orbitAngleAt(now)) % this.orbit.length;
    return (this.orbit.length - slot) % this.orbit.length;
  }

  advance(now) {
    while (this.phase === 'playing') {
      const flight = this.flights[0];
      const next = Math.min(flight?.arrival ?? Infinity, this.deadline ?? Infinity);
      if (next > now) return;

      if (flight?.arrival === next) {
        this.flights.shift();
        this.receive(flight, next);
      } else {
        this.deadline += this.interval;
        this.lose(null, { type: 'timeout', now: next });
      }
    }
  }

  receive(flight, now) {
    const receiverIndex = this.receiverIndexAt(now);
    const receiver = this.orbit[receiverIndex];
    const color = mix(flight.color, receiver);
    const event = { now, flight, receiver, receiverIndex, color };
    if (color === null) {
      this.score += 1;
      this.recordCombo();
      this.onEvent({ ...event, type: 'catch' });
      return;
    }

    this.deadline = null;
    if (color === this.inherited) {
      this.lives[2] = 'heart';
      this.inherited = null;
      this.recordCombo();
      this.onEvent({ ...event, type: 'restore' });
    } else {
      this.lose(color, { ...event, type: 'mix' });
    }
  }

  recordCombo() {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const startCombo = this.comboInterrupted ? RESTART_ACCELERATION_COMBO : FIRST_ACCELERATION_COMBO;
    if (this.combo < startCombo) return;

    const firstStageFloor = this.comboInterrupted ? RESTART_INTERVAL_FLOOR : FIRST_INTERVAL_FLOOR;
    const firstStage = this.comboInterrupted
      ? this.maxCombo <= SECOND_COMBO_THRESHOLD && this.interval > firstStageFloor
      : this.combo <= SECOND_COMBO_THRESHOLD;
    const floor = firstStage ? firstStageFloor : MIN_INTERVAL;
    const step = firstStage ? FIRST_INTERVAL_STEP : SECOND_INTERVAL_STEP;
    const reduction = Math.min(step, this.interval - floor);
    if (reduction <= 0) return;

    this.interval -= reduction;
    if (this.deadline !== null) this.deadline -= reduction;
  }

  lose(color, event) {
    if (this.combo > 0) this.comboInterrupted = true;
    this.combo = 0;
    const slot = this.lives.lastIndexOf('heart');
    this.lives[slot] = color;
    this.onEvent({ ...event, slot });
    if (this.lives.includes('heart')) return;
    this.phase = 'ended';
    this.flights = [];
    const candidates = [0, 1, 2].filter((index) => isMix(this.lives[index]));
    this.onEvent({
      type: 'end',
      now: event.now,
      result: { slots: [...this.lives], chosen: sample(candidates, this.random) ?? -1 },
      round: { score: this.score, maxCombo: this.maxCombo },
    });
  }
}
