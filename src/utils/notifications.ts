/**
 * PWA & Desktop Notification Utilities for Эко-культура
 */

export interface NotificationSettings {
  enabled: boolean;
  soundEnabled: boolean;
  previewEnabled: boolean;
}

const SETTINGS_KEY = 'eco_notification_settings_v1';

export function getNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed.enabled ?? true,
        soundEnabled: parsed.soundEnabled ?? true,
        previewEnabled: parsed.previewEnabled ?? true,
      };
    }
  } catch {
    // fallback to defaults
  }
  return {
    enabled: true,
    soundEnabled: true,
    previewEnabled: true,
  };
}

export function saveNotificationSettings(settings: NotificationSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save notification settings:', e);
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const perm = await Notification.requestPermission();
    return perm;
  } catch (e) {
    console.error('Error requesting notification permission:', e);
    return Notification.permission;
  }
}

let audioCtx: AudioContext | null = null;

/**
 * High-fidelity notification chime using Web Audio API
 * Synthesizes a soft, pleasant modern 2-tone chime without external file dependencies.
 */
export function playNotificationSound(): void {
  const settings = getNotificationSettings();
  if (!settings.soundEnabled) return;

  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioContextClass();
    }

    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    const ctx = audioCtx;
    const now = ctx.currentTime;

    // First tone (587.33 Hz - D5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);

    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.25, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Second tone (880.00 Hz - A5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880.0, now + 0.1);

    gain2.gain.setValueAtTime(0.001, now + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.3, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.1);
    osc2.stop(now + 0.55);
  } catch (err) {
    console.warn('Audio chime playback failed:', err);
  }
}

export interface ShowNotificationOptions {
  title: string;
  body: string;
  icon?: string;
  tag?: string;
  onClick?: () => void;
}

export function showBrowserNotification(options: ShowNotificationOptions): void {
  const settings = getNotificationSettings();
  if (!settings.enabled) return;
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;

  const displayBody = settings.previewEnabled ? options.body : 'Новое сообщение в чате';

  try {
    const notif = new Notification(options.title, {
      body: displayBody,
      icon: options.icon || '/favicon.svg',
      badge: '/favicon.svg',
      tag: options.tag || 'eco-msg',
    });

    notif.onclick = () => {
      window.focus();
      if (options.onClick) options.onClick();
      notif.close();
    };
  } catch (err) {
    console.warn('Notification display failed:', err);
  }
}

/**
 * Triggers full test of sound and desktop notification
 */
export async function sendTestNotification(): Promise<boolean> {
  playNotificationSound();

  if (!isNotificationSupported()) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    const res = await requestNotificationPermission();
    if (res !== 'granted') return false;
  }

  showBrowserNotification({
    title: '🌿 Эко-культура',
    body: 'Тестовое оповещение: звук и всплывающие уведомления работают отлично!',
    tag: 'eco-test',
  });

  return true;
}
