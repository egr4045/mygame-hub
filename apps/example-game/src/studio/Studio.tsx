import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCallRoom, mygame, PermissionsModal, useCallStore, usePermissionsModal, type MygameAccount } from '@mygame/sdk';
import { questions, randomId, useStudioSession, type Message } from './useStudioSession.js';
import reel from './art/reel.png';
import mellow from './art/mellow.png';
import orbit from './art/orbit.png';
import sprout from './art/sprout.png';
import './studio.css';

const GAME = 'example-game';
const TITLE = 'Киноклуб';
const ROOM_CODE = /^[\w-]{1,39}~[a-f0-9]{20}$/;
export function studioRoomFromUrl(params: URLSearchParams): string | null {
  const code = params.get('studioRoom') ?? params.get('join');
  return code && ROOM_CODE.test(code) ? code : null;
}
const HOST_ROOM = 'mygame.studio.host';
const portraits = [reel, mellow, orbit, sprout];
const cast = [
  { id: 'you', name: 'Вы', art: reel },
  { id: 'mira', name: 'Мира', art: mellow },
  { id: 'lev', name: 'Лев', art: orbit },
  { id: 'anya', name: 'Аня', art: sprout },
];

export function studioHref(options: { code?: string; camera?: boolean; signIn?: boolean } = {}) {
  const url = new URL(window.location.pathname, window.location.origin);
  const existing = new URLSearchParams(window.location.search);
  url.searchParams.set('studio', '1');
  if (options.signIn) url.searchParams.set('signIn', '1');
  const code = options.code ?? (options.signIn ? studioRoomFromUrl(existing) : null);
  if (code) url.searchParams.set('studioRoom', code);
  if (options.camera || (options.signIn && existing.has('camera'))) url.searchParams.set('camera', '1');
  return url.href;
}

function Camera({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) return mygame.call.attachVideo(id, ref.current);
  }, [id]);
  return <div className="studio-camera" ref={ref} aria-hidden="true" />;
}

function QuizQuestion({ round, question, cameraOnly }: {
  round: number;
  question: (typeof questions)[number];
  cameraOnly: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <div className="studio-question" aria-labelledby="studio-question-title">
      <p className="studio-caption">Вопрос {round + 1} из {questions.length}</p>
      <h2 id="studio-question-title">{question.title}</h2>
      <div className="studio-answers">
        {question.choices.map((choice, index) => (
          <button key={choice} type="button" className="studio-button"
            data-result={selected === index ? (index === question.correct ? 'correct' : 'wrong') : undefined}
            disabled={cameraOnly || selected !== null} onClick={() => setSelected(index)}>
            {choice}
          </button>
        ))}
      </div>
      {selected !== null && <p className="studio-answer-result" role="status">{selected === question.correct ? 'Верно!' : `Правильный ответ — ${question.choices[question.correct]}.`}</p>}
    </div>
  );
}

// Keep the same elements and camera attachments while the layout changes.
function useTileMotion() {
  const stage = useRef<HTMLDivElement>(null);
  const previous = useRef(new Map<string, DOMRect>());
  const active = useRef(new Map<HTMLElement, Animation>());
  const capture = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const tile of stage.current?.querySelectorAll<HTMLElement>('[data-player]') ?? []) {
      previous.current.set(tile.dataset.player!, tile.getBoundingClientRect());
    }
  }, []);

  useLayoutEffect(() => {
    if (!previous.current.size) return;
    for (const tile of stage.current?.querySelectorAll<HTMLElement>('[data-player]') ?? []) {
      const start = previous.current.get(tile.dataset.player!);
      if (!start) continue;
      active.current.get(tile)?.cancel();
      const end = tile.getBoundingClientRect();
      if (!end.width || !end.height) continue;
      const x = start.left - end.left;
      const y = start.top - end.top;
      const sx = start.width / end.width;
      const sy = start.height / end.height;
      if (Math.abs(x) + Math.abs(y) < 1 && sx === 1 && sy === 1) continue;
      const motion = tile.animate(
        [{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})` }, { transform: 'none' }],
        { duration: 540, easing: 'cubic-bezier(.22, .82, .24, 1)' },
      );
      active.current.set(tile, motion);
      motion.onfinish = () => active.current.delete(tile);
    }
    previous.current.clear();
  });

  useEffect(() => {
    const animations = active.current;
    return () => { animations.forEach(animation => animation.cancel()); animations.clear(); };
  }, []);
  return { stage, capture };
}

function RoomChat({ messages, send, disabled }: {
  messages: Message[];
  send: (text: string) => Promise<boolean>;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(() => !window.matchMedia('(max-width: 730px)').matches);
  const log = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  useLayoutEffect(() => {
    if (body.current) body.current.inert = !open;
    const el = log.current;
    if (el && open && (atBottom.current || messages.at(-1)?.mine)) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  return (
    <aside className="studio-chat">
      <button className="studio-chat-heading" type="button" aria-expanded={open} aria-controls="studio-chat-body" onClick={() => setOpen(value => !value)}>
        Чат комнаты <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <div className="studio-chat-body" id="studio-chat-body" ref={body} data-open={open}>
        <div className="studio-chat-inner">
          <div className="studio-log" role="log" aria-label="Сообщения комнаты" ref={log} onScroll={event => {
            const el = event.currentTarget;
            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          }}>
            {!messages.length && <p className="studio-muted">Здесь появятся сообщения участников.</p>}
            {messages.map(message => (
              <article className="studio-message" key={message.id} data-mine={message.mine}>
                <header><strong>{message.name}</strong><time>{new Date(message.at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</time></header>
                <p>{message.text}</p>
              </article>
            ))}
          </div>
          <form className="studio-form" onSubmit={async event => {
            event.preventDefault();
            if (sending || disabled || !draft.trim()) return;
            setSending(true);
            try {
              if (await send(draft)) setDraft(value => value === draft ? '' : value);
            } finally {
              setSending(false);
            }
          }}>
            <input aria-label="Сообщение" placeholder="Написать в чат" maxLength={500} value={draft} onChange={event => setDraft(event.target.value)} />
            <button type="submit" className="studio-button" disabled={disabled || sending || !draft.trim()} aria-label="Отправить сообщение">↑</button>
          </form>
        </div>
      </div>
    </aside>
  );
}

function Room({ code, host, cameraOnly, name, connect, leave }: {
  code: string | null;
  host: boolean;
  cameraOnly: boolean;
  name: string;
  connect: () => void;
  leave: () => void;
}) {
  const { stage, capture } = useTileMotion();
  const ownsCall = useCallStore(s => s.callKey === `game:${GAME}:${code}`);
  const status = useCallStore(s => s.status);
  const callError = useCallStore(s => s.error);
  const microphone = useCallStore(s => s.microphoneLabel);
  const inputs = useCallStore(s => s.inputs);
  const participants = useCallStore(s => s.participants);
  const room = ownsCall && status === 'connected' ? getCallRoom() : null;
  const { scene, change, changing, send, messages, error } = useStudioSession({ code, host, name, room, beforeMove: capture });
  const [feedback, setFeedback] = useState('');
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [invite, setInvite] = useState('');
  const localDevice = ownsCall ? participants.find(p => p.isLocal) : undefined;
  const live = Boolean(room);
  const disabled = Boolean(code && (!live || reconnecting));

  useLayoutEffect(() => {
    if (room) mygame.call.setEmbedded(true);
  }, [room]);

  useEffect(() => {
    if (!room) return;
    const sound = () => setSoundBlocked(!room.canPlaybackAudio);
    const connection = () => setReconnecting(room.state === 'reconnecting' || room.state === 'signalReconnecting');
    sound();
    connection();
    room.on('audioPlaybackChanged', sound);
    room.on('connectionStateChanged', connection);
    return () => {
      room.off('audioPlaybackChanged', sound);
      room.off('connectionStateChanged', connection);
      setReconnecting(false);
    };
  }, [room]);

  useEffect(() => {
    if (!cameraOnly || !room) return;
    for (const device of room.remoteParticipants.values()) device.setVolume(0);
  }, [cameraOnly, participants, room]);

  const toggleMedia = async (kind: 'cam' | 'mic') => {
    if (inputs[kind].pending) return;
    setFeedback('');
    try {
      if (kind === 'cam') await mygame.call.setCam(!localDevice?.camOn);
      else await mygame.call.setMic(!localDevice?.micOn);
    } catch {
      // The store exposes the device-specific recovery text alongside the controls.
    }
  };

  const groups = new Map<string, typeof participants>();
  if (ownsCall) {
    for (const device of participants) {
      const devices = groups.get(device.accountId);
      if (devices) devices.push(device);
      else groups.set(device.accountId, [device]);
    }
  }
  const people = code ? [...groups.entries()].map(([id, devices], index) => ({
    id,
    name: devices[0]!.name,
    art: portraits[index % portraits.length]!,
    speaking: devices.some(device => device.speaking),
    micOn: devices.some(device => device.micOn),
    devices: devices.length,
  })) : cast.map(person => ({ ...person, speaking: false, micOn: false, devices: 0 }));
  const baseOrder = people.map(person => person.id);
  const order = [...scene.order.filter(id => baseOrder.includes(id)), ...baseOrder.filter(id => !scene.order.includes(id))];
  const players = order.map(id => people.find(person => person.id === id)!);
  const question = questions[scene.round];

  return (
    <div className="studio-layout">
      <section className="studio-stage" data-round={!!question} ref={stage} aria-label="Видеосцена">
        <header className="studio-stage-top">
          <div>
            <div className="studio-caption"><i /> {cameraOnly ? 'Камера с телефона' : code ? (live ? 'Видеокомната' : 'Подключение') : 'Репетиция'}</div>
            <h1>{question ? 'Идёт квиз' : 'Зал ожидания'}</h1>
          </div>
          <button type="button" className="studio-button" onClick={leave}>Выйти</button>
        </header>
        {question && <QuizQuestion key={scene.round} question={question} round={scene.round} cameraOnly={cameraOnly} />}
        {code && !live && (
          <div className="studio-connection" role="status">
            {ownsCall && status === 'connecting' ? 'Подключаемся к видеокомнате…' : (
              <><p>Связь с комнатой потеряна.</p><button className="studio-button" type="button" onClick={connect}>Подключиться снова</button></>
            )}
          </div>
        )}
        <div className="studio-players">
          {players.map((person, index) => (
            <article key={person.id} className="studio-player" data-player={person.id} data-speaking={person.speaking}>
              <div className="studio-portrait">
                <img src={person.art} alt="" draggable={false} />
                {live && <Camera id={person.id} />}
              </div>
              <footer className="studio-player-info">
                <strong title={person.name}>{person.name}</strong>
                {person.devices > 1 && <span title="Подключены несколько устройств">{person.devices} устр.</span>}
                {person.micOn && <i title="Микрофон включён" />}
                {host && !question && index > 0 && (
                  <button className="studio-promote" type="button" disabled={disabled || changing} aria-label={`Переместить выше: ${person.name}`} onClick={() => {
                    const next = [...order];
                    [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
                    void change({ ...scene, order: next });
                  }}>↑</button>
                )}
              </footer>
            </article>
          ))}
        </div>
        <footer className="studio-controls">
          {live && (
            <div className="studio-media">
              {!cameraOnly && <button className="studio-button" type="button" aria-pressed={!!localDevice?.micOn} disabled={disabled || inputs.mic.pending} onClick={() => void toggleMedia('mic')}>{localDevice?.micOn ? microphone || 'Микрофон включён' : 'Включить микрофон'}</button>}
              <button className="studio-button" type="button" aria-pressed={!!localDevice?.camOn} disabled={disabled || inputs.cam.pending} onClick={() => void toggleMedia('cam')}>Камера</button>
              <button className="studio-button" type="button" onClick={() => usePermissionsModal.getState().show()}>Устройства</button>
              {soundBlocked && !cameraOnly && <button className="studio-button" type="button" onClick={() => void room?.startAudio().catch(() => setFeedback('Браузер заблокировал звук.'))}>Включить звук</button>}
            </div>
          )}
          {host && (
            <div className="studio-actions">
              {code && live && !question && <><button type="button" className="studio-button" onClick={() => setInvite(studioHref({ code }))}>Пригласить</button>
                <button type="button" className="studio-button" onClick={() => setInvite(studioHref({ code, camera: true }))}>Камера с телефона</button></>}
              <button className="studio-button studio-primary" type="button" disabled={disabled || changing} onClick={() => {
                const round = scene.round + 1 < questions.length ? scene.round + 1 : -1;
                void change({ order, round });
              }}>{!question ? 'Начать квиз' : scene.round + 1 < questions.length ? 'Следующий вопрос' : 'Вернуться в зал'}</button>
              {question && scene.round + 1 < questions.length && <button className="studio-button" type="button" disabled={disabled || changing} onClick={() => void change({ order, round: -1 })}>В зал</button>}
            </div>
          )}
        </footer>
        {invite && (
          <div className="studio-invite">
            <input aria-label="Ссылка на комнату" readOnly value={invite} onFocus={event => event.currentTarget.select()} />
            <button type="button" className="studio-button" onClick={() => void navigator.clipboard?.writeText(invite).then(() => setFeedback('Ссылка скопирована.'), () => setFeedback('Выделите ссылку и скопируйте её.'))}>Копировать</button>
            <button type="button" className="studio-button" onClick={() => setInvite('')}>Закрыть</button>
          </div>
        )}
        {live && (['mic', 'cam'] as const).map(kind => inputs[kind].pending ? <p key={kind} role="status" className="studio-feedback">{kind === 'mic' ? 'Микрофон' : 'Камера'} · Ожидаем устройство или разрешение браузера…</p> : inputs[kind].error &&
          <p key={kind} className="studio-feedback" role="alert">{inputs[kind].error}{' '}
            <button type="button" className="studio-button" onClick={() => void toggleMedia(kind)}>Попробовать снова</button></p>)}
        {(reconnecting || feedback || callError || error) && code && (
          <p className="studio-feedback" role="status">{reconnecting ? 'Восстанавливаем соединение…' : feedback || error || (live ? callError : 'Проверьте соединение и попробуйте войти снова.')}</p>
        )}
      </section>
      {!cameraOnly && <RoomChat messages={messages} send={send} disabled={disabled} />}
      {live && <PermissionsModal live />}
    </div>
  );
}

export function Studio({ account, signIn }: { account: MygameAccount | null; signIn: string }) {
  const search = new URLSearchParams(window.location.search);
  const code = studioRoomFromUrl(search);
  const cameraOnly = search.has('camera') && !!code;
  const [view, setView] = useState<{ code: string | null; host: boolean } | null>(null);
  const connect = (target: string) => {
    void mygame.call.joinGameRoom(GAME, target, { mic: false, cam: cameraOnly, label: TITLE, persist: false });
  };
  const enter = (create: boolean) => {
    if (!account) return;
    const target = create ? `${account.accountId}~${randomId()}` : code;
    if (!target) return;
    let host = create;
    try {
      if (create) sessionStorage.setItem(HOST_ROOM, target);
      else host = !cameraOnly && target.startsWith(`${account.accountId}~`) && sessionStorage.getItem(HOST_ROOM) === target;
    } catch { /* Joining works when storage is disabled. */ }
    window.history.replaceState({}, '', studioHref({ code: target, camera: cameraOnly }));
    setView({ code: target, host });
    connect(target);
  };
  const leave = () => {
    if (view?.code && mygame.call.getState().callKey === `game:${GAME}:${view.code}`) mygame.call.leave();
    usePermissionsModal.getState().hide();
    window.history.replaceState({}, '', studioHref());
    setView(null);
  };

  return (
    <main className="studio-shell">
      <header className="studio-header">
        <a className="studio-brand" href={studioHref()}>Киноклуб</a>
        <a href={window.location.pathname}>Демо SDK</a>
      </header>
      {view ? <Room code={view.code} host={view.host} name={account?.displayName ?? 'Вы'} cameraOnly={cameraOnly} connect={() => { if (view.code) connect(view.code); }} leave={leave} /> : (
        <section className="studio-welcome">
          <div>
            <h1>{cameraOnly ? 'Камера с телефона' : code ? 'Войти в Киноклуб' : 'Соберите друзей на киноквиз'}</h1>
            <p>{cameraOnly ? 'Войдите под тем же аккаунтом, что на компьютере. При входе разрешите камеру. Звук останется на компьютере.' : code ? 'Камера и микрофон выключены при входе. Их можно включить в комнате.' : 'Встретьтесь в видеокомнате и начните квиз. Камеры переедут к аватарам игроков.'}</p>
            <div className="studio-actions">
              {account ? <button className="studio-button studio-primary" type="button" onClick={() => enter(!code)}>{cameraOnly ? 'Войти и включить камеру' : code ? 'Войти в комнату' : 'Открыть видеокомнату'}</button>
                : <a className="studio-button studio-primary" href={signIn}>Войти в аккаунт</a>}
              {!code && <button className="studio-button" type="button" onClick={() => setView({ code: null, host: true })}>Репетиция без входа</button>}
            </div>
          </div>
          <img src={reel} alt="" />
        </section>
      )}
    </main>
  );
}
