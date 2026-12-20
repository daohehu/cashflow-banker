// Original in-browser cues. Each note is [MIDI pitch, start, duration, strength, waveform].
const BOARD_CUE_SCORES = {
  entry: [
    [50, 0, .29, .8, 'triangle'],
    [74, 0, .16, 1, 'sine'],
    [81, .085, .17, .9, 'sine'],
    [86, .17, .29, 1, 'sine'],
    [90, .24, .32, .7, 'sine']
  ],
  payday: [
    [76, 0, .16, .9, 'triangle'],
    [81, .072, .16, .8, 'sine'],
    [88, .15, .23, .9, 'sine']
  ],
  milestone: [
    [72, 0, .14, 1, 'sine'],
    [77, .08, .16, .85, 'sine'],
    [81, .16, .27, 1, 'sine']
  ],
  victory: [
    [55, 0, .23, .8, 'triangle'],
    [79, 0, .13, 1, 'sine'],
    [83, .105, .15, .9, 'sine'],
    [86, .21, .22, 1, 'triangle'],
    [55, .33, .34, .85, 'triangle'],
    [79, .33, .4, .65, 'sine'],
    [83, .33, .42, .65, 'sine'],
    [91, .33, .47, 1, 'sine']
  ],
  risk: [
    [64, 0, .14, .72, 'triangle'],
    [57, .1, .21, 1, 'triangle'],
    [45, .1, .26, .85, 'sine']
  ]
};

const boardDiceNoise = new WeakMap();

function playBoardDice(context, destination, start, diceCount) {
  let noise = boardDiceNoise.get(context);
  if (!noise) {
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * .06), context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    boardDiceNoise.set(context, noise);
  }
  const hits = [.0, .044, .09, .148, .218, .301];
  const count = Math.max(1, Math.min(3, Math.round(diceCount) || 2));
  for (const [index, offset] of hits.entries()) {
    const time = start + offset;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = .96 + Math.random() * .35;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1000 + Math.random() * 900 + count * 180;
    filter.Q.value = .8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime((.38 - index * .044) * (.68 + count * .16), time + .002);
    gain.gain.exponentialRampToValueAtTime(.0001, time + .045);
    source.connect(filter).connect(gain).connect(destination);
    source.start(time);
    source.stop(time + .05);
  }
  return .36;
}

async function playBoardCue(kind, diceCount = 2) {
  const score = BOARD_CUE_SCORES[kind];
  if (!experience.effects || experience.volume <= 0 ||
      (kind === 'dice' ? bankerBusy : !Array.isArray(score))) return;
  try {
    unlockAudio();
    const context = gameAudio;
    if (!context) return;
    if (context.state === 'suspended') {
      await Promise.race([context.resume(), new Promise(resolve => setTimeout(resolve, 160))]);
    }
    if (context.state !== 'running' || !experience.effects || experience.volume <= 0 ||
        (kind === 'dice' && bankerBusy)) return;

    const output = context.createGain();
    output.gain.value = Math.min(1, experience.volume) * .75;
    output.connect(context.destination);
    const start = context.currentTime + .012;
    let duration = 0;
    if (kind === 'dice') {
      duration = playBoardDice(context, output, start, diceCount);
    } else {
      for (const [pitch, offset, length, strength, waveform] of score) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const time = start + offset;
        oscillator.type = waveform;
        oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(.22 * strength, time + .007);
        gain.gain.exponentialRampToValueAtTime(.0001, time + length);
        oscillator.connect(gain).connect(output);
        oscillator.start(time);
        oscillator.stop(time + length);
        duration = Math.max(duration, offset + length);
      }
    }
    await new Promise(resolve => setTimeout(resolve, Math.ceil((duration + .025) * 1000)));
    output.disconnect();
  } catch {
    // Sound never blocks the game or its announcements.
  }
}
