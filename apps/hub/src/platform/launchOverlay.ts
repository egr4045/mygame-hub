import { coverUrl } from './gameArt.js';
import type { GameInfo } from './games.js';

export function showLaunchOverlay(game: GameInfo, room: string | undefined, retry: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'hub-launch';
  dialog.id = 'mygame-launch-overlay';
  dialog.setAttribute('aria-labelledby', 'hub-launch-name');
  dialog.style.setProperty('--game-accent', game.accent);

  const content = document.createElement('div');
  content.className = 'hub-launch-content';
  const icon = document.createElement('div');
  icon.className = 'hub-launch-icon';
  const cover = coverUrl(game.id, true);
  if (cover) icon.style.backgroundImage = `url("${cover}")`;
  else icon.textContent = game.emoji;
  icon.setAttribute('aria-hidden', 'true');
  const destination = document.createElement('p');
  destination.className = 'hub-launch-destination';
  destination.textContent = room ? (room.length <= 12 ? `Лобби · ${room}` : 'Игровое лобби') : 'Запуск игры';
  const name = document.createElement('h1');
  name.id = 'hub-launch-name';
  name.textContent = game.name;
  const status = document.createElement('p');
  status.className = 'hub-launch-status';
  status.setAttribute('role', 'status');
  status.textContent = 'Запускаем игру…';
  const track = document.createElement('div');
  track.className = 'hub-launch-track';
  track.setAttribute('aria-hidden', 'true');
  const actions = document.createElement('div');
  actions.className = 'hub-launch-actions';
  const cancel = document.createElement('button');
  cancel.className = 'hub-btn';
  cancel.textContent = 'Отмена';
  actions.append(cancel);
  content.append(icon, destination, name, track, status, actions);
  dialog.append(content);

  // Measure before opening the modal, while the originating tile is still visible.
  const source = Array.from(document.querySelectorAll<HTMLElement>('[data-launch-art]'))
    .filter(el => el.dataset.launchArt === game.id)
    .map(el => el.getBoundingClientRect())
    .find(rect => rect.width && rect.bottom > 0 && rect.top < window.innerHeight);
  document.body.append(dialog);
  dialog.showModal();
  const controller = new AbortController();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const target = icon.getBoundingClientRect();
  const start = source
    ? `translate(${source.left + source.width / 2 - target.left - target.width / 2}px, ${source.top + source.height / 2 - target.top - target.height / 2}px) scale(${Math.min(1, source.width / target.width)})`
    : 'translateY(12px) scale(.92)';
  const flight = !reduce && icon.animate
    ? icon.animate([{ transform: start }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.22,.78,.26,1)' })
    : null;
  const entered = flight?.finished.catch(() => {}) ?? Promise.resolve();

  const leave = () => controller.abort();
  const restore = (event: PageTransitionEvent) => { if (event.persisted) close(); };
  const close = () => {
    controller.abort();
    flight?.cancel();
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('pageshow', restore);
    dialog.close();
    dialog.remove();
  };
  window.addEventListener('pagehide', leave, { once: true });
  window.addEventListener('pageshow', restore);
  cancel.onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };

  return {
    signal: controller.signal,
    entered,
    update(message: string, phase: string) {
      status.textContent = message;
      dialog.dataset.phase = phase;
    },
    fail(message: string) {
      dialog.dataset.phase = 'error';
      status.textContent = message;
      cancel.textContent = 'Закрыть';
      const again = document.createElement('button');
      again.className = 'hub-btn hub-btn-primary';
      again.textContent = 'Повторить';
      again.onclick = () => { close(); retry(); };
      actions.prepend(again);
      again.focus();
    },
  };
}
