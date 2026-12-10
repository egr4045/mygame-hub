import { useCallback, useEffect, useRef, useState } from 'react';
import type { getCallRoom } from '@mygame/sdk';

export const questions = [
  { title: 'В каком фильме время во сне течёт медленнее?', choices: ['Начало', 'Интерстеллар', 'Матрица', 'Довод'], correct: 0 },
  { title: 'Какой робот собирает мусор на опустевшей Земле?', choices: ['R2-D2', 'ВАЛЛ·И', 'Бэймакс', 'Оптимус'], correct: 1 },
  { title: 'На чём Марти Макфлай путешествует во времени?', choices: ['Поезд', 'Мотоцикл', 'DeLorean', 'Космолёт'], correct: 2 },
];

export interface Message { id: string; name: string; text: string; at: number; mine: boolean }
export interface Scene { round: number; order: string[] }
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => byte.toString(16).padStart(2, '0')).join('');
const lobby = (): Scene => ({ round: -1, order: [] });
const demoMessages = (): Message[] => [
  { id: 'one', name: 'Мира', text: 'Все в сборе? Я готова 🍿', at: Date.now() - 65000, mine: false },
  { id: 'two', name: 'Лев', text: 'Да! Запускай кино.', at: Date.now() - 60000, mine: false },
];
function validScene(s: Partial<Scene>): s is Scene {
  return Number.isInteger(s.round) && s.round! >= -1 && s.round! < questions.length &&
    Array.isArray(s.order) && s.order.length <= 256 && s.order.every(id => typeof id === 'string');
}

// Text streams carry the sender identity with the layout and round on the existing call.
// New and reconnected clients request the current scene after installing their listener.
export function useStudioSession({ code, host, name, room, beforeMove }: {
  code: string | null;
  host: boolean;
  name: string;
  room: ReturnType<typeof getCallRoom>;
  beforeMove: () => void;
}) {
  const topic = 'mygame.studio.' + code;
  const [scene, setScene] = useState<Scene>(lobby);
  const sceneRef = useRef(scene);
  const revision = useRef(host ? Date.now() : 0);
  const [messages, setMessages] = useState<Message[]>(() => code ? [] : demoMessages());
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(false);
  const changingRef = useRef(false);
  const apply = useCallback((next: Scene) => {
    const previous = sceneRef.current;
    if (previous.round === next.round && previous.order.length === next.order.length &&
      previous.order.every((id, index) => id === next.order[index])) return;
    beforeMove();
    const scene = { round: next.round, order: [...new Set(next.order)] };
    sceneRef.current = scene;
    setScene(scene);
  }, [beforeMove]);
  const publish = useCallback(async (data: object, to?: string) => {
    if (!room) return code === null;
    try {
      await room.localParticipant.sendText(JSON.stringify(data), {
        topic, ...(to ? { destinationIdentities: [to] } : {}),
      });
      setError('');
      return true;
    } catch {
      setError('Не удалось передать данные в комнату. Проверьте соединение и повторите.');
      return false;
    }
  }, [code, room, topic]);
  useEffect(() => {
    if (!room || !code) return;
    const hostAccount = code.split('~')[0];
    const sendScene = (to?: string) => publish({ type: 'scene', revision: revision.current, ...sceneRef.current }, to);
    const sync = () => { void (host ? sendScene() : publish({ type: 'sync' })); };
    let listening = true;
    room.registerTextStreamHandler(topic, async (reader, { identity }) => {
      if (!identity || !reader.info.size || reader.info.size > 15000) return;
      try {
        const data = JSON.parse(await reader.readAll());
        if (!listening) return;
        if (data.type === 'sync' && host) void sendScene(identity);
        const receivedRevision = data.revision;
        if (data.type === 'scene' && !host && identity.split('#')[0] === hostAccount &&
          Number.isSafeInteger(receivedRevision) && receivedRevision > revision.current && validScene(data)) {
          revision.current = receivedRevision;
          apply(data);
        }
        if (data.type === 'chat' && typeof data.text === 'string' && data.text.trim() && data.text.length <= 500) {
          const sender = room.remoteParticipants.get(identity);
          const message = { id: reader.info.id, name: sender?.name || 'Игрок', text: data.text, at: Date.now(), mine: false };
          setMessages(old => [...old.slice(-99), message]);
        }
      } catch { /* Other game data is ignored. */ }
    });
    room.on('reconnected', sync);
    sync();
    return () => {
      listening = false;
      room.unregisterTextStreamHandler(topic);
      room.off('reconnected', sync);
    };
  }, [apply, code, host, publish, room, topic]);
  const change = async (next: Scene) => {
    if (!host || changingRef.current) return;
    changingRef.current = true;
    setChanging(true);
    try {
      const version = Math.max(Date.now(), revision.current + 1);
      if (await publish({ type: 'scene', revision: version, ...next })) {
        revision.current = version;
        apply(next);
      }
    } finally {
      changingRef.current = false;
      setChanging(false);
    }
  };
  const send = async (text: string) => {
    const clean = text.trim();
    if (!clean || clean.length > 500 || !(await publish({ type: 'chat', text: clean }))) return false;
    const message = { id: randomId(), name, text: clean, at: Date.now(), mine: true };
    setMessages(old => [...old.slice(-99), message]);
    return true;
  };
  return { scene, change, changing, send, messages, error };
}
