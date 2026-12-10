import { useRoomContext } from '@livekit/components-react';
import { palette } from './callStyles.js';
import { CallDeviceSettings } from './CallDeviceSettings.js';
import { btn } from '../../theme/primitives.js';
import { mg } from '../../theme/tokens.js';

/** Popover with mic / camera / speaker pickers. Rendered above the ⚙️ control-bar button. Selecting a
 *  device switches it live via LiveKit's `switchActiveDevice` (mic/cam re-capture, speaker sets
 *  sinkId on the room's audio elements). */
export const DeviceMenu = ({ onClose }: { onClose: () => void }): JSX.Element => {
  const room = useRoomContext();
  return (
    <>
      {/* click-catcher to dismiss */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1 }} />
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: 60,
          right: 6,
          zIndex: 2,
          width: 'min(305px, calc(100vw - 32px))',
          boxSizing: 'border-box',
          maxHeight: 'min(280px, 60dvh)',
          overflowY: 'auto',
          background: palette.tileBgAlt,
          border: `1px solid ${palette.border}`,
          borderRadius: mg.rMd,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxShadow: mg.shadowPopover,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть устройства"
          style={{ ...btn('neutral'), alignSelf: 'end' }}
        >
          Закрыть
        </button>
        <CallDeviceSettings room={room} />
      </div>
    </>
  );
};
