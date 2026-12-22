// "Sing" mode. Lead voices are usually identical in the left and right channels,
// so subtracting one from the other removes most of the voice. Bass sits in the
// middle too, so the low end is added back. Results depend on the recording.
const BASS_LIMIT_HZ = 180;

export interface MonoWatch {
  mono: boolean;
  /** Checks in a row where the two sides were the same. */
  same: number;
}

export const startMonoWatch = (): MonoWatch => ({ mono: false, same: 0 });

/** `sides` is the loudness of left minus right, `middle` of the two together. */
export function watchMono(watch: MonoWatch, sides: number, middle: number): MonoWatch {
  if (middle < 0.005) return watch; // silence says nothing
  if (sides > middle * 0.05) return { mono: false, same: 0 };
  const same = watch.same + 1;
  return { mono: watch.mono || same >= 8, same };
}

export function createVocalReducer(ctx: BaseAudioContext) {
  const input = ctx.createGain();
  // Mono songs are spread to both sides first.
  input.channelCount = 2;
  input.channelCountMode = "explicit";
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0;
  input.connect(dry).connect(output);

  const split = ctx.createChannelSplitter(2);
  const merge = ctx.createChannelMerger(2);
  input.connect(split);

  const gain = (value: number) => {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  };
  const filter = (type: BiquadFilterType) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = BASS_LIMIT_HZ;
    return node;
  };

  // What differs between the two sides (left minus right), above the bass.
  const difference = gain(1);
  split.connect(difference, 0);
  const inverted = gain(-1);
  split.connect(inverted, 1);
  inverted.connect(difference);
  const highs = filter("highpass");
  difference.connect(highs);
  highs.connect(merge, 0, 0);
  highs.connect(merge, 0, 1);

  // The low end of the full mix.
  const mono = gain(0.5);
  split.connect(mono, 0);
  split.connect(mono, 1);
  const lows = filter("lowpass");
  mono.connect(lows);
  lows.connect(merge, 0, 0);
  lows.connect(merge, 0, 1);

  merge.connect(wet).connect(output);

  // A mono recording has nothing different between its sides: taking the
  // "difference" would leave only bass, so such songs are played as they are.
  const meter = (source: AudioNode) => {
    const node = ctx.createAnalyser();
    node.fftSize = 2048;
    source.connect(node);
    const data = new Float32Array(node.fftSize);
    return () => {
      node.getFloatTimeDomainData(data);
      return Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
    };
  };
  const sides = meter(difference);
  const middle = meter(mono);

  let enabled = false;
  let watch = startMonoWatch();
  const apply = () => {
    const on = enabled && !watch.mono;
    dry.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.02);
    wet.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
  };

  return {
    input,
    output,
    setEnabled(on: boolean) {
      enabled = on;
      apply();
    },
    newSong() {
      watch = startMonoWatch();
      apply();
    },
    /** Listens to the song. True the moment it turns out to be mono. */
    check() {
      const was = watch.mono;
      watch = watchMono(watch, sides(), middle());
      if (watch.mono !== was) apply();
      return watch.mono && !was && enabled;
    },
  };
}
