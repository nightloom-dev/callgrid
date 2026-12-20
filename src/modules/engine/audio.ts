// Bot voice (SPEC §6.4): one AudioContext per bot; MediaStreamDestination gets quiet noise (−60 dB, so the tile menu
// shows Mute, ADR-0004) and speech. Speech = fetch → decodeAudioData → AudioBufferSourceNode; waveform from AnalyserNode.
export interface Voice {
  /** Bot track: noise + speech. */
  stream: MediaStream;
  /** Plays a line; resolves when it ends or is cut off. A new line cuts off the previous one. */
  speak(url: string): Promise<void>;
  /** Cut off mid-word (Mute, speak.stop). */
  stop(): void;
  speaking(): boolean;
  /** Releases the AudioContext (noise, speech); after the bot leaves. */
  close(): void;
  /** Current loudness, 0…1 (RMS from AnalyserNode). */
  level(): number;
}

export function createVoice(ac: AudioContext = new AudioContext()): Voice {
  const dest = ac.createMediaStreamDestination();
  const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const hum = ac.createBufferSource();
  const gain = ac.createGain();
  hum.buffer = noise; hum.loop = true; gain.gain.value = 0.001;
  hum.connect(gain).connect(dest);
  hum.start();

  const analyser = ac.createAnalyser();
  analyser.fftSize = 256;
  analyser.connect(dest);
  const samples = new Float32Array(analyser.fftSize);

  let current: AudioBufferSourceNode | undefined;
  let finish: (() => void) | undefined; // resolves speak of the current line
  let seq = 0; // drops the fetch response if the line was already cut off
  const stop = (): void => {
    seq++;
    const s = current;
    current = undefined;
    if (s) { s.onended = null; try { s.stop(); } catch { /* already ended */ } s.disconnect(); }
    finish?.();
  };

  return {
    stream: dest.stream,
    stop,
    close: () => { stop(); hum.stop(); void ac.close().catch(() => undefined); },
    speaking: () => current !== undefined,
    level: () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    async speak(url) {
      stop();
      const mine = seq;
      if (ac.state === 'suspended') await ac.resume().catch(() => undefined); // headless without a user gesture
      const buf = await ac.decodeAudioData(await (await fetch(url)).arrayBuffer());
      if (mine !== seq) return;
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(analyser);
      current = src;
      await new Promise<void>((done) => {
        finish = done;
        src.onended = () => { if (current === src) current = undefined; src.disconnect(); done(); };
        src.start();
      });
    },
  };
}
