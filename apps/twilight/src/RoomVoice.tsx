import { useState } from 'react';
import { mygame, useCallStore } from '@mygame/sdk';
import { roomLink } from './network';

const game = 'twilight';
const gameName = 'Сумеречная борьба';

export function RoomVoice({ code, waiting }: { code: string; waiting: boolean }) {
  const status = useCallStore(s => s.status);
  const conversation = useCallStore(s => s.kind === 'conv');
  const atTable = useCallStore(s => s.callKey === `game:${game}:${code}` ||
    (s.boundGame?.game === game && s.boundGame.room === code));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const invite = waiting && conversation && status === 'connected';
  async function connect() {
    setBusy(true);
    setNotice('');
    try {
      if (invite) {
        if (!atTable && !await mygame.call.bindToRoom({ game, room: code, label: gameName }))
          throw new Error('Не удалось связать звонок со столом.');
        mygame.call.inviteToGame({ game, room: code, gameName, url: roomLink(code) });
        setNotice('Приглашение отправлено в звонок.');
      } else if (!await mygame.call.joinGameRoom(game, code, { label: gameName })) {
        throw new Error('Не удалось подключиться к голосовому чату.');
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось подключить звонок.');
    } finally {
      setBusy(false);
    }
  }
  const inCall = atTable && status === 'connected';
  return (
    <div className="roomVoice">
      {inCall && <span>Голосовой чат подключён</span>}
      {(!inCall || invite) && <button className="plain" disabled={busy || status === 'connecting'} onClick={() => void connect()}>
        {invite ? 'Пригласить из звонка' : 'Войти в голосовой чат'}
      </button>}
      {notice && <span role="status">{notice}</span>}
    </div>
  );
}
