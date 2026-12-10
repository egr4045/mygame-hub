import { useEffect, useState } from 'react';
import { useCallStore } from '../../state/callStore.js';
import { btn } from '../../theme/primitives.js';
import { inputHelp, isMobileSafari } from '../../utils/mediaAccess.js';

/** Keep the same deadline when the ringing view hands the capture to the connected call. */
export function CameraWait(): JSX.Element | null {
  const since = useCallStore((s) => s.inputs.cam.pendingSince);
  const skip = useCallStore((s) => s.skipCamera);
  const [delayed, setDelayed] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    setDelayed(false);
    setHelp(false);
    if (since === null) return;
    const timer = setTimeout(() => setDelayed(true), Math.max(0, since + 5000 - Date.now()));
    return () => clearTimeout(timer);
  }, [since]);
  if (since === null) return null;
  return (
    <div style={{ fontSize: 13 }}>
      <div role="status">Ожидаем камеру или разрешение браузера…</div>
      {delayed && (
        <>
          <button type="button" style={btn('neutral')} onClick={skip}>
            Продолжить без камеры
          </button>{' '}
          <button type="button" style={btn('ghost')} aria-expanded={help} onClick={() => setHelp(!help)}>
            {isMobileSafari() ? 'Как разрешить в Safari' : 'Как разрешить камеру'}
          </button>
          {help && (
            <div>
              Если видите запрос на камеру, нажмите «Разрешить». {inputHelp('cam', 'denied')}
            </div>
          )}
        </>
      )}
    </div>
  );
}
