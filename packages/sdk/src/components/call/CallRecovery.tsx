import { useCallback, useEffect, useState } from 'react';
import { RoomEvent, Track, type Room } from 'livekit-client';
import { useCallStore } from '../../state/callStore.js';
import { btn } from '../../theme/primitives.js';

/** Playback may need a fresh gesture even while signaling reports a connected room. */
export function CallRecovery({ room }: { room: Room }): JSX.Element | null {
  const [audioBlocked, setAudioBlocked] = useState(!room.canPlaybackAudio);
  const [videoBlocked, setVideoBlocked] = useState(!room.canPlaybackVideo);
  const [stalled, setStalled] = useState({ mic: false, cam: false });
  const inputs = useCallStore((s) => s.inputs);
  const micLost = useCallStore((s) => s.microphoneLost);
  const resumePlayback = useCallback(() => {
    void room.startAudio().catch(() => {});
    void room.startVideo().catch(() => {});
  }, [room]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const playbackChanged = () => {
      setAudioBlocked(!room.canPlaybackAudio);
      setVideoBlocked(!room.canPlaybackVideo);
    };
    const inspect = () => {
      if (document.visibilityState !== 'visible') return;
      const local = room.localParticipant;
      const interrupted = (source: Track.Source) => {
        const track = local.getTrackPublication(source)?.track?.mediaStreamTrack;
        return !track || track.muted || track.readyState === 'ended';
      };
      const mic = local.isMicrophoneEnabled && interrupted(Track.Source.Microphone);
      const cam = local.isCameraEnabled && interrupted(Track.Source.Camera);
      setStalled({ mic, cam });
      if (mic || cam) timer = setTimeout(inspect, 1500);
    };
    const onReturn = () => {
      clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;
      resumePlayback();
      // Allow the SDK to reacquire the existing local tracks on mobile first.
      timer = setTimeout(inspect, 2000);
    };
    playbackChanged();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onReturn);
    room.on(RoomEvent.Reconnected, onReturn);
    room.on(RoomEvent.AudioPlaybackStatusChanged, playbackChanged);
    room.on(RoomEvent.VideoPlaybackStatusChanged, playbackChanged);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('pageshow', onReturn);
      room.off(RoomEvent.Reconnected, onReturn);
      room.off(RoomEvent.AudioPlaybackStatusChanged, playbackChanged);
      room.off(RoomEvent.VideoPlaybackStatusChanged, playbackChanged);
    };
  }, [room, resumePlayback]);
  const mic = stalled.mic && room.localParticipant.isMicrophoneEnabled && !micLost;
  const cam = stalled.cam && room.localParticipant.isCameraEnabled;
  if (!audioBlocked && !videoBlocked && !mic && !cam) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 6, padding: 6 }}>
      {(audioBlocked || videoBlocked) && (
        <button type="button" style={btn('neutral')} onClick={resumePlayback}>
          {audioBlocked ? 'Вернуть звук' : 'Вернуть видео'}
        </button>
      )}
      {mic && (
        <button
          type="button"
          style={btn('neutral')}
          disabled={inputs.mic.pending}
          onClick={() =>
            void useCallStore
              .getState()
              .setMic(true)
              .catch(() => {})
          }
        >
          Восстановить микрофон
        </button>
      )}
      {cam && (
        <button
          type="button"
          style={btn('neutral')}
          disabled={inputs.cam.pending}
          onClick={() =>
            void useCallStore
              .getState()
              .setCam(true)
              .catch(() => {})
          }
        >
          Восстановить камеру
        </button>
      )}
    </div>
  );
}
