export type CallInput = 'mic' | 'cam';
export type InputProblem = 'denied' | 'nodevice' | 'busy' | 'unsupported' | 'failed';

export function isMobileSafari(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  const appleMobile = /iPad|iPhone|iPod/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1);
  return appleMobile && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);
}

export function inputProblem(error: unknown): InputProblem {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia || globalThis.isSecureContext === false)
    return 'unsupported';
  switch ((error as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'nodevice';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'busy';
    default:
      return 'failed';
  }
}

export function inputHelp(kind: CallInput, problem: InputProblem): string {
  const mic = kind === 'mic';
  const name = mic ? 'микрофон' : 'камеру';
  switch (problem) {
    case 'denied': {
      if (isMobileSafari()) {
        return `В Safari откройте меню страницы → Настройки веб-сайта → ${mic ? 'Микрофон' : 'Камера'} → Разрешить. Затем попробуйте снова.`;
      }
      return `Разрешите сайту использовать ${name} в настройках браузера. Проверьте также доступ браузера в настройках устройства.`;
    }
    case 'nodevice':
      return `Подключите ${name} или выберите другое устройство.`;
    case 'busy':
      return `Закройте приложение, которое может использовать ${name}, или выберите другое устройство.`;
    case 'unsupported':
      return globalThis.isSecureContext === false
        ? 'Откройте страницу по HTTPS, чтобы дать доступ к устройству.'
        : 'Откройте ссылку в браузере с поддержкой звонков, например в Safari или Chrome.';
    default:
      return `Не удалось включить ${name}. Проверьте подключение устройства и попробуйте снова.`;
  }
}
