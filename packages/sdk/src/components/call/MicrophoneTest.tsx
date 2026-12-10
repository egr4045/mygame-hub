import { useEffect, useRef, useState } from 'react';
import { inputHelp, inputProblem } from '../../utils/mediaAccess.js';
import { btn } from '../../theme/primitives.js';

/** Reuse published audio. A private test owns its capture and never publishes or plays it. */
export function MicrophoneTest({
  micId,
  liveTrack,
  onPermission,
}: {
  micId: string;
  liveTrack: MediaStreamTrack | undefined;
  onPermission: () => void;
}): JSX.Element {
  const stop = useRef<(() => void) | null>(null);
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [message, setMessage] = useState('');
  useEffect(() => () => stop.current?.(), []);

  const start = async () => {
    if (stop.current) return;
    let active = true;
    let privateStream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const release = () => {
      active = false;
      clearInterval(timer);
      privateStream?.getTracks().forEach((t) => t.stop());
      if (context) void context.close().catch(() => {});
      stop.current = null;
    };
    stop.current = release;
    setTesting(true);
    setLevel(0);
    setMessage('Подготавливаем микрофон…');
    try {
      const Audio =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) throw new Error('Audio meter unavailable');
      context = new Audio();
      const running = context.resume().catch(() => {});
      if (!liveTrack) {
        privateStream = await navigator.mediaDevices.getUserMedia({
          audio: micId && micId !== 'default' ? { deviceId: { exact: micId } } : true,
        });
        if (!active) {
          privateStream.getTracks().forEach((t) => t.stop());
          return;
        }
        onPermission();
      }
      const track = liveTrack ?? privateStream!.getAudioTracks()[0]!;
      const name = track.label || 'Системный микрофон';
      await running;
      if (!active) return;
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      const source = context.createMediaStreamSource(new MediaStream([track]));
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let heard = false;
      const until = Date.now() + 10000;
      setMessage(`${name} · Скажите несколько слов`);
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length,
        );
        heard ||= rms > 0.008;
        setLevel(Math.min(1, rms * 8));
        if (Date.now() >= until || track.readyState === 'ended') {
          release();
          setTesting(false);
          setMessage(
            heard
              ? `${name} · Сигнал есть`
              : `${name} · Сигнала нет. Проверьте кнопку отключения или выберите другой вход.`,
          );
        }
      }, 100);
    } catch (error) {
      if (!active) return;
      release();
      setTesting(false);
      setMessage(inputHelp('mic', inputProblem(error)));
    }
  };
  return (
    <div style={{ display: 'grid', gap: 5, fontSize: 13 }}>
      <button
        type="button"
        style={btn('neutral')}
        onClick={() => {
          if (!testing) {
            void start();
            return;
          }
          stop.current?.();
          setTesting(false);
          setMessage('');
        }}
      >
        {testing ? 'Остановить проверку' : 'Проверить микрофон'}
      </button>
      {!liveTrack && !testing && !message && (
        <small>Проверка локальная. Ваш голос виден на индикаторе, микрофон звонка выключен.</small>
      )}
      {testing && (
        <meter
          aria-label="Уровень микрофона"
          min={0}
          max={1}
          value={level}
          style={{ width: '100%' }}
        />
      )}
      <span role="status">{message}</span>
    </div>
  );
}
