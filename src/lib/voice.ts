export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export interface DictationHandlers {
  lang?: string;
  onInterim?: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError?: (reason: string) => void;
  onEnd?: () => void;
}

export function startDictation(handlers: DictationHandlers): { stop: () => void } {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) {
    handlers.onError?.('Voice dictation unavailable in this browser.');
    handlers.onEnd?.();
    return { stop: () => undefined };
  }

  try {
    const recognition = new Ctor();
    recognition.lang = handlers.lang ?? 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript ?? '';
        if (result?.isFinal) {
          finalChunk += piece;
        } else {
          interim += piece;
        }
      }
      if (interim) handlers.onInterim?.(interim.trim());
      if (finalChunk.trim()) handlers.onFinal(finalChunk.trim());
    };

    recognition.onerror = (event) => {
      handlers.onError?.(event.error ? `Mic error: ${event.error}` : 'Mic capture interrupted');
    };

    recognition.onend = () => {
      handlers.onEnd?.();
    };

    recognition.start();
    return {
      stop: () => {
        try {
          recognition.stop();
        } catch {
          // Safe no-op if already ended
        }
      },
    };
  } catch (err) {
    handlers.onError?.(err instanceof Error ? err.message : 'Unable to start microphone');
    handlers.onEnd?.();
    return { stop: () => undefined };
  }
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakText(text: string): void {
  if (!isSpeechSynthesisSupported() || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors on restricted platforms
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Safe no-op
  }
}

let focusAudio: AudioContext | undefined;

export async function armFocusChime(): Promise<void> {
  const Audio = window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return;
  focusAudio ??= new Audio();
  await focusAudio.resume();
}

export function playFocusChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = focusAudio;
    if (ctx?.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.11;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });

  } catch {
    // Audio locked or unsupported
  }
}

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !window.isSecureContext || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !window.isSecureContext || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function sendFocusNotification(title: string, body: string): Promise<void> {
  if (getNotificationPermission() !== 'granted') return;
  const options = { body, icon: '/icon.svg', silent: true };
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration?.active) await registration.showNotification(title, options);
  else new Notification(title, options);
}

export function isStandaloneWebClip(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}
