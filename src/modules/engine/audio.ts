// Голос бота (SPEC §6.4): один AudioContext на бота; в MediaStreamDestination идут тихий шум (−60 dB, чтобы в меню
// плитки был Mute, ADR-0004) и речь. Речь = fetch → decodeAudioData → AudioBufferSourceNode; волна — из AnalyserNode.
export interface Voice {
  /** Трек бота: шум + речь. */
  stream: MediaStream;
  /** Играет реплику; резолвится, когда она кончилась или оборвана. Новая реплика обрывает прежнюю. */
  speak(url: string): Promise<void>;
  /** Обрыв «на полуслове» (Mute, speak.stop). */
  stop(): void;
  speaking(): boolean;
  /** Освобождает AudioContext (шум, речь); после leave бота. */
  close(): void;
  /** Громкость сейчас, 0…1 (RMS по AnalyserNode). */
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
  let finish: (() => void) | undefined; // резолвит speak текущей реплики
  let seq = 0; // отбрасывает ответ fetch, если реплику успели оборвать
  const stop = (): void => {
    seq++;
    const s = current;
    current = undefined;
    if (s) { s.onended = null; try { s.stop(); } catch { /* уже кончился */ } s.disconnect(); }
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
      if (ac.state === 'suspended') await ac.resume().catch(() => undefined); // headless без жеста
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
