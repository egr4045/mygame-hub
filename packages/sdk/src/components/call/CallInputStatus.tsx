import { useEffect, useRef } from 'react';
import { useLocalParticipant } from '@livekit/components-react';
import {
  createAudioAnalyser,
  TrackEvent,
  type LocalAudioTrack,
  type LocalParticipant,
} from 'livekit-client';
import { CameraWait } from './CameraWait.js';
import { useCallStore } from '../../state/callStore.js';
import { btn } from '../../theme/primitives.js';

function MicrophoneLevel({
  track,
  participant,
}: {
  track: LocalAudioTrack;
  participant: LocalParticipant;
}): JSX.Element {
  const meter = useRef<HTMLMeterElement>(null);
  useEffect(() => {
    let analyser: ReturnType<typeof createAudioAnalyser> | undefined;
    const release = () => {
      void analyser?.cleanup().catch(() => {});
      analyser = undefined;
    };
    const attach = () => {
      release();
      if (document.hidden || track.mediaStreamTrack.readyState !== 'live') return;
      try {
        analyser = createAudioAnalyser(track, { fftSize: 256, minDecibels: -85, maxDecibels: -30 });
      } catch {
        // The participant's reported audio level also works without a local AudioContext.
      }
    };
    attach();
    track.on(TrackEvent.Restarted, attach);
    document.addEventListener('visibilitychange', attach);
    const timer = setInterval(() => {
      if (meter.current && !document.hidden) {
        meter.current.value = Math.max(analyser?.calculateVolume() ?? 0, participant.audioLevel);
      }
    }, 120);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', attach);
      track.off(TrackEvent.Restarted, attach);
      release();
    };
  }, [track, participant]);
  return (
    <meter
      ref={meter}
      aria-label="Сигнал активного микрофона"
      min={0}
      max={1}
      value={0}
      style={{ width: 55, marginInlineStart: 8, verticalAlign: 'middle' }}
    />
  );
}

export function CallInputStatus({ embedded = false }: { embedded?: boolean }): JSX.Element | null {
  const { isMicrophoneEnabled, microphoneTrack, localParticipant } = useLocalParticipant();
  const inputs = useCallStore((s) => s.inputs);
  const setMic = useCallStore((s) => s.setMic);
  const setCam = useCallStore((s) => s.setCam);
  const microphone = useCallStore((s) => s.microphoneLabel);
  const notice = useCallStore((s) => s.microphoneNotice);
  const lost = useCallStore((s) => s.microphoneLost);
  const audio = microphoneTrack?.audioTrack as LocalAudioTrack | undefined;
  if (
    embedded &&
    !microphone &&
    !notice &&
    !Object.values(inputs).some((input) => input.pending || input.error)
  )
    return null;
  return (
    <div
      style={{
        maxHeight: '25dvh',
        overflowY: 'auto',
        padding: '4px 12px',
        textAlign: 'center',
        fontSize: 13,
      }}
    >
      <div>
        {microphone && isMicrophoneEnabled
          ? `Микрофон · ${microphone}`
          : lost
            ? 'Микрофон недоступен'
            : 'Микрофон выключен'}
        {microphone && isMicrophoneEnabled && audio && (
          <MicrophoneLevel track={audio} participant={localParticipant} />
        )}
      </div>
      {notice && (
        <div role="status">
          {notice}
          {lost && (
            <>
              {' '}
              <button
                type="button"
                style={btn('neutral')}
                disabled={inputs.mic.pending}
                onClick={() =>
                  void useCallStore
                    .getState()
                    .useSystemMicrophone()
                    .catch(() => {})
                }
              >
                Включить системный микрофон
              </button>
            </>
          )}
        </div>
      )}
      {(['mic', 'cam'] as const).map((kind) => {
        const input = inputs[kind];
        const title = kind === 'mic' ? 'Микрофон' : 'Камера';
        if (kind === 'cam' && input.pending) return <CameraWait key={kind} />;
        if (kind === 'mic' && lost) return null;
        return input.pending ? (
          <div key={kind} role="status">
            {title} · Ожидаем устройство или разрешение браузера…
          </div>
        ) : (
          input.error && (
            <div key={kind} role="alert">
              {title} · {input.error}{' '}
              <button
                type="button"
                style={btn('neutral')}
                onClick={() => void (kind === 'mic' ? setMic(true) : setCam(true)).catch(() => {})}
              >
                Попробовать снова
              </button>
            </div>
          )
        );
      })}
    </div>
  );
}
