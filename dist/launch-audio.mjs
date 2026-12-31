const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
const clipFiles = ['launch-01.wav', 'launch-02.wav', 'launch-03.wav', 'launch-04.wav'];
const downloads = AudioContextClass && Promise.all(clipFiles.map(async (file) => {
  const response = await fetch(new URL(file, import.meta.url));
  if (!response.ok) throw new Error(`Could not load ${file}`);
  return response.arrayBuffer();
})).catch(() => null);

let context;
let decoded;
let ready;
let output;
let nextIntroClip = 0;
let lastStart = -Infinity;
const reversedClips = [];

export function unlockLaunchAudio() {
  if (!AudioContextClass || context?.state === 'running') return;
  try {
    if (!context) {
      context = new AudioContextClass();
      output = context.createGain();
      output.gain.value = 0.58;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 8;
      output.connect(limiter);
      limiter.connect(context.destination);
      decoded = downloads.then((clips) => clips && Promise.all(clips.map(
        (clip) => context.decodeAudioData(clip),
      ))).catch(() => null);
    }
    ready = Promise.all([decoded, context.resume()]).then(([clips]) => clips).catch(() => null);
  } catch {
    // Audio availability must not affect gameplay.
  }
}

export function playLaunchAudio() {
  const index = nextIntroClip < clipFiles.length
    ? nextIntroClip++
    : Math.floor(Math.random() * clipFiles.length);
  void playClip(index);
  return index;
}

export async function playRestoreAudio(index) {
  if (context?.state !== 'running') return;
  return playClip(index, true);
}

async function playClip(index, reverse = false) {
  const clips = await ready;
  const clip = clips?.[index];
  if (!clip || context.state !== 'running') return;

  if (reverse && !reversedClips[index]) {
    const reversed = context.createBuffer(clip.numberOfChannels, clip.length, clip.sampleRate);
    for (let channel = 0; channel < clip.numberOfChannels; channel++) {
      const samples = reversed.getChannelData(channel);
      samples.set(clip.getChannelData(channel));
      samples.reverse();
    }
    reversedClips[index] = reversed;
  }

  const source = context.createBufferSource();
  source.buffer = reverse ? reversedClips[index] : clip;
  source.playbackRate.value = 1.2;
  source.connect(output);
  // Keep onsets in order even if several shots waited for the initial decode.
  const now = context.currentTime;
  const start = Math.max(now, lastStart + 0.04);
  source.start(start);
  lastStart = start;
  return { delay: (start - now) * 1000, duration: clip.duration * 1000 / source.playbackRate.value };
}
