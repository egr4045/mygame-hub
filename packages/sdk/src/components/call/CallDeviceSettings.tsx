import { useEffect, useState } from 'react';
import { RoomEvent, Track, type Room } from 'livekit-client';
import { mg } from '../../theme/tokens.js';
import { DEVICE_KEYS, readCallDevice, writeCallDevice } from '../../utils/callDevices.js';
import { MicrophoneTest } from './MicrophoneTest.js';
import { useCallStore } from '../../state/callStore.js';

type SwitchDevice = (kind: MediaDeviceKind, id: string) => Promise<boolean>;

const DeviceSelect = ({
  label,
  devices,
  storageKey,
  disabledHint,
  kind,
  switchDevice,
  onChange,
  activeId,
}: {
  label: string;
  devices: MediaDeviceInfo[];
  storageKey: string;
  disabledHint?: string | undefined;
  kind: MediaDeviceKind;
  switchDevice?: SwitchDevice | undefined;
  onChange?: (id: string) => void;
  activeId?: string | undefined;
}): JSX.Element => {
  const [value, setValue] = useState(() => readCallDevice(storageKey) ?? '');
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState(false);
  const usable = devices.filter((d) => d.deviceId);
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 145 }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          color: mg.textMuted,
        }}
      >
        {label}
      </span>
      <select
        aria-label={label}
        value={usable.some((d) => d.deviceId === (activeId ?? value)) ? (activeId ?? value) : ''}
        disabled={usable.length === 0 || switching}
        onChange={async (e) => {
          const next = e.target.value;
          setError(false);
          setSwitching(true);
          try {
            if (switchDevice && !(await switchDevice(kind, next))) {
              setError(true);
              return;
            }
            writeCallDevice(storageKey, next);
            setValue(next);
            onChange?.(next);
          } catch {
            setError(true);
          } finally {
            setSwitching(false);
          }
        }}
        style={{
          background: mg.surfaceDeep,
          color: mg.text,
          border: `1px solid ${mg.border}`,
          borderRadius: mg.rSm,
          padding: '8px 10px',
          fontSize: 13,
          fontFamily: mg.font,
          outline: 'none',
        }}
      >
        <option value="">По умолчанию (системное)</option>
        {usable.map((d, i) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || `${label} ${i + 1}`}
          </option>
        ))}
      </select>
      {usable.length === 0 && disabledHint && (
        <span style={{ fontSize: 11, color: mg.textMuted }}>{disabledHint}</span>
      )}
      {error && (
        <span role="alert" style={{ fontSize: 12, color: mg.danger }}>
          Не удалось переключить устройство.
        </span>
      )}
    </label>
  );
};

export function CallDeviceSettings({ room }: { room: Room | null }): JSX.Element {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [revision, refresh] = useState(0);
  const micLabel = useCallStore((s) => s.microphoneLabel);
  const inputs = useCallStore((s) => s.inputs);
  const refreshDevices = () => refresh((n) => n + 1);
  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((items) => {
        if (active) setDevices(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [revision, inputs]);
  useEffect(() => {
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    room?.on(RoomEvent.ActiveDeviceChanged, refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
      room?.off(RoomEvent.ActiveDeviceChanged, refreshDevices);
    };
  }, [room]);
  const switchDevice: SwitchDevice | undefined = room
    ? (kind, id) =>
        room.switchActiveDevice(kind, kind === 'audiooutput' ? id : id || 'default', Boolean(id))
    : undefined;
  const liveTrack = room?.localParticipant.isMicrophoneEnabled
    ? room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack
    : undefined;
  const micId = room?.getActiveDevice('audioinput') ?? readCallDevice(DEVICE_KEYS.mic) ?? '';
  return (
    <div style={{ display: 'grid', gap: 10, color: mg.text }}>
      <DeviceSelect
        label="Микрофон"
        kind="audioinput"
        storageKey={DEVICE_KEYS.mic}
        activeId={liveTrack?.getSettings().deviceId ?? micId}
        devices={devices.filter((d) => d.kind === 'audioinput')}
        disabledHint="Чтобы увидеть названия микрофонов, запустите проверку."
        switchDevice={switchDevice}
        onChange={refreshDevices}
      />
      <div style={{ fontSize: 13 }}>
        {liveTrack
          ? `Вас слышно через ${liveTrack.label || micLabel || 'системный микрофон'}`
          : 'Начните с системного входа. Если говорите в гарнитуру, выберите её по имени и проверьте сигнал.'}
      </div>
      {liveTrack && (
        <small>
          При переключении голос сразу пойдёт с выбранного входа. Для приватной проверки выключите
          микрофон звонка.
        </small>
      )}
      <MicrophoneTest
        key={`${micId}:${liveTrack?.id ?? ''}`}
        micId={micId}
        liveTrack={liveTrack}
        onPermission={refreshDevices}
      />
      <DeviceSelect
        label="Камера"
        kind="videoinput"
        storageKey={DEVICE_KEYS.cam}
        activeId={room?.getActiveDevice('videoinput')}
        devices={devices.filter((d) => d.kind === 'videoinput')}
        switchDevice={switchDevice}
        disabledHint="Названия появятся после доступа к камере."
      />
      <DeviceSelect
        label="Динамик"
        kind="audiooutput"
        storageKey={DEVICE_KEYS.speaker}
        activeId={room?.getActiveDevice('audiooutput')}
        devices={devices.filter((d) => d.kind === 'audiooutput')}
        switchDevice={switchDevice}
        disabledHint="Выход звука выбирается на самом устройстве."
      />
    </div>
  );
}
