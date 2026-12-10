import React, { useState, useEffect } from 'react';
import {
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Download,
  X,
  Sparkles,
  Smartphone,
} from 'lucide-react';
import {
  getNotificationSettings,
  saveNotificationSettings,
  getNotificationPermission,
  requestNotificationPermission,
  sendTestNotification,
  isNotificationSupported,
  NotificationSettings,
} from '../utils/notifications';

interface NotificationSettingsModalProps {
  onClose: () => void;
  deferredPrompt?: any;
  onInstallApp?: () => void;
}

export function NotificationSettingsModal({
  onClose,
  deferredPrompt,
  onInstallApp,
}: NotificationSettingsModalProps) {
  const [settings, setSettings] = useState<NotificationSettings>(getNotificationSettings());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    getNotificationPermission()
  );
  const [testSent, setTestSent] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const handleToggleEnabled = async () => {
    if (!settings.enabled && permission !== 'granted') {
      const res = await requestNotificationPermission();
      setPermission(res);
      if (res !== 'granted') {
        const next = { ...settings, enabled: false };
        setSettings(next);
        saveNotificationSettings(next);
        return;
      }
    }
    const next = { ...settings, enabled: !settings.enabled };
    setSettings(next);
    saveNotificationSettings(next);
  };

  const handleToggleSound = () => {
    const next = { ...settings, soundEnabled: !settings.soundEnabled };
    setSettings(next);
    saveNotificationSettings(next);
  };

  const handleTogglePreview = () => {
    const next = { ...settings, previewEnabled: !settings.previewEnabled };
    setSettings(next);
    saveNotificationSettings(next);
  };

  const handleRequestPermission = async () => {
    setIsRequesting(true);
    const res = await requestNotificationPermission();
    setPermission(res);
    setIsRequesting(false);
    if (res === 'granted') {
      const next = { ...settings, enabled: true };
      setSettings(next);
      saveNotificationSettings(next);
    }
  };

  const handleSendTest = async () => {
    setTestSent(true);
    await sendTestNotification();
    setTimeout(() => setTestSent(false), 3000);
  };

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="bg-linear-to-r from-emerald-800 to-[#00a884] text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-xs">
              <Bell size={22} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-lg leading-tight">Уведомления и PWA</h3>
              <p className="text-emerald-100 text-xs">Настройка звуков, оповещений и приложения</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-5 text-[#111b21]">
          {/* Permission Status Alert */}
          {permission === 'granted' ? (
            <div className="flex items-center gap-3 p-3.5 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-900 text-sm">
              <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
              <div>
                <span className="font-semibold">Разрешение браузера активно.</span>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Вы будете получать мгновенные всплывающие оповещения.
                </p>
              </div>
            </div>
          ) : permission === 'denied' ? (
            <div className="flex items-start gap-3 p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-sm">
              <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Уведомления заблокированы в браузере.</span>
                <p className="text-xs text-amber-700 mt-0.5">
                  Чтобы включить оповещения, откройте настройки сайта в адресной строке и разрешите «Уведомления».
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2 text-gray-700">
                <Bell size={18} className="text-gray-500 shrink-0" />
                <span>Разрешение еще не предоставлено</span>
              </div>
              <button
                type="button"
                onClick={handleRequestPermission}
                disabled={isRequesting}
                className="px-3 py-1.5 bg-[#00a884] text-white rounded-lg text-xs font-semibold hover:bg-[#008069] transition shadow-xs"
              >
                {isRequesting ? 'Запрос...' : 'Разрешить'}
              </button>
            </div>
          )}

          {/* Toggles */}
          <div className="space-y-3">
            {/* Push Notifications Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-xl border border-gray-100 bg-gray-50/70 hover:bg-gray-50 transition">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  {settings.enabled ? <Bell size={18} /> : <BellOff size={18} />}
                </div>
                <div>
                  <div className="font-medium text-sm">Всплывающие уведомления</div>
                  <div className="text-xs text-gray-500">Показывать баннеры при новых сообщениях</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={handleToggleEnabled}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>

            {/* Sound Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-xl border border-gray-100 bg-gray-50/70 hover:bg-gray-50 transition">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  {settings.soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                </div>
                <div>
                  <div className="font-medium text-sm">Звуковые сигналы</div>
                  <div className="text-xs text-gray-500">Воспроизводить мягкий сигнал входящего сообщения</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={handleToggleSound}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>

            {/* Preview Privacy Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-xl border border-gray-100 bg-gray-50/70 hover:bg-gray-50 transition">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  {settings.previewEnabled ? <Eye size={18} /> : <EyeOff size={18} />}
                </div>
                <div>
                  <div className="font-medium text-sm">Предпросмотр сообщений</div>
                  <div className="text-xs text-gray-500">
                    {settings.previewEnabled
                      ? 'Отображать текст сообщения в уведомлении'
                      : 'Скрывать текст («Новое сообщение») для конфиденциальности'}
                  </div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.previewEnabled}
                  onChange={handleTogglePreview}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>
          </div>

          {/* Test Notification Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleSendTest}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium text-sm hover:bg-emerald-100 transition shadow-2xs"
            >
              <Sparkles size={16} className="text-emerald-600" />
              <span>{testSent ? '✓ Тестовый сигнал отправлен!' : 'Проверить звук и уведомления'}</span>
            </button>
          </div>

          {/* PWA Section */}
          <div className="p-4 rounded-xl bg-linear-to-br from-emerald-50 to-teal-50 border border-emerald-200/80">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white shadow-xs border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <Smartphone size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold text-sm text-emerald-950">Приложение PWA</h4>
                <p className="text-xs text-emerald-800 mt-0.5">
                  {isStandalone
                    ? 'Приложение установлено и работает в автономном режиме.'
                    : 'Установите мессенджер «Эко-культура» на домашний экран вашего смартфона или компьютера.'}
                </p>
                {!isStandalone && (deferredPrompt || onInstallApp) && (
                  <button
                    type="button"
                    onClick={onInstallApp}
                    className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#00a884] text-white rounded-lg text-xs font-semibold hover:bg-[#008069] transition shadow-xs"
                  >
                    <Download size={14} />
                    <span>Установить на устройство</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-sm font-medium transition"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
