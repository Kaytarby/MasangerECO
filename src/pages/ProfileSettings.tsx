import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { compressImage } from '../utils/compressImage';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  UserCircle,
  Camera,
  Sparkles,
  Smile,
  Check,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Download,
} from 'lucide-react';
import { STATUS_PRESETS, POPULAR_EMOJIS } from '../components/StatusPickerModal';
import {
  getNotificationSettings,
  saveNotificationSettings,
  getNotificationPermission,
  requestNotificationPermission,
  sendTestNotification,
  playNotificationSound,
  NotificationSettings,
} from '../utils/notifications';

export default function ProfileSettings() {
  const { user, token, updateUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [statusEmoji, setStatusEmoji] = useState(user?.status_emoji || '');
  const [statusText, setStatusText] = useState(user?.status_text || '');
  const [avatarObj, setAvatarObj] = useState<File | null>(null);
  const [previewURL, setPreviewURL] = useState(user?.avatar || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Notification settings state
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(getNotificationSettings());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    getNotificationPermission()
  );
  const [testSent, setTestSent] = useState(false);
  const [isRequestingPerm, setIsRequestingPerm] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      setName((prev) => prev || user.name || '');
      setBio((prev) => prev || user.bio || '');
      setStatusEmoji(user.status_emoji || '');
      setStatusText(user.status_text || '');
      if (!avatarObj && user.avatar) {
        setPreviewURL(user.avatar);
      }
    }
  }, [user, avatarObj]);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAvatarObj(file);
      const url = URL.createObjectURL(file);
      setPreviewURL(url);
    }
  };

  const handleToggleNotifEnabled = async () => {
    if (!notifSettings.enabled && permission !== 'granted') {
      setIsRequestingPerm(true);
      const res = await requestNotificationPermission();
      setPermission(res);
      setIsRequestingPerm(false);
      if (res !== 'granted') {
        const next = { ...notifSettings, enabled: false };
        setNotifSettings(next);
        saveNotificationSettings(next);
        return;
      }
    }
    const next = { ...notifSettings, enabled: !notifSettings.enabled };
    setNotifSettings(next);
    saveNotificationSettings(next);
  };

  const handleToggleSound = () => {
    const next = { ...notifSettings, soundEnabled: !notifSettings.soundEnabled };
    setNotifSettings(next);
    saveNotificationSettings(next);
    if (next.soundEnabled) {
      playNotificationSound();
    }
  };

  const handleTogglePreview = () => {
    const next = { ...notifSettings, previewEnabled: !notifSettings.previewEnabled };
    setNotifSettings(next);
    saveNotificationSettings(next);
  };

  const handleRequestPermission = async () => {
    setIsRequestingPerm(true);
    const res = await requestNotificationPermission();
    setPermission(res);
    setIsRequestingPerm(false);
    if (res === 'granted') {
      const next = { ...notifSettings, enabled: true };
      setNotifSettings(next);
      saveNotificationSettings(next);
    }
  };

  const handleSendTest = async () => {
    setTestSent(true);
    await sendTestNotification();
    setTimeout(() => setTestSent(false), 3000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('bio', bio);
      formData.append('status_emoji', statusEmoji || '');
      formData.append('status_text', statusText || '');

      if (avatarObj) {
        const compressed = await compressImage(avatarObj, {
          maxDimension: 512,
          maxBytes: 1024 * 1024,
        });
        formData.append('avatar', compressed);
      }

      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        updateUser(data.user);
        setSavedSuccess(true);
        setTimeout(() => navigate('/'), 600);
      } else {
        setError(data.error || 'Не удалось сохранить профиль');
      }
    } catch {
      setError('Ошибка сети при сохранении профиля');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full w-full flex bg-[#f0f2f5] justify-center items-center py-6 px-2 sm:px-4">
      <div className="w-full max-w-lg min-h-full sm:min-h-0 sm:border sm:border-[#d1d7db] bg-[#f0f2f5] flex flex-col shadow-xl rounded-2xl overflow-hidden text-[#414141] font-sans">
        {/* Header */}
        <div className="h-20 bg-linear-to-r from-emerald-800 to-[#008069] flex items-end p-5 shrink-0 shadow-xs">
          <div className="flex items-center gap-4 text-white">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="p-1 hover:bg-white/10 rounded-full transition"
              title="Назад к чатам"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-lg font-bold leading-tight">Профиль и Настройки</h1>
              <p className="text-xs text-emerald-100">Статус, личные данные и уведомления</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto flex flex-col w-full p-4 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-xs p-3 rounded-xl text-center">
              {error}
            </div>
          )}
          {savedSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs p-3 rounded-xl text-center font-medium">
              ✓ Профиль успешно сохранен!
            </div>
          )}

          {/* Avatar */}
          <div className="flex flex-col items-center py-5 bg-white rounded-2xl shadow-xs border border-gray-100">
            <div
              className="relative group cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
            >
              {previewURL ? (
                <img
                  src={previewURL}
                  alt="Аватар"
                  className="w-32 h-32 rounded-full object-cover shadow-sm border-2 border-emerald-500"
                />
              ) : (
                <div className="w-32 h-32 bg-[#e9edef] rounded-full flex items-center justify-center text-[#54656f]">
                  <UserCircle size={76} className="text-[#a6b0b5]" />
                </div>
              )}
              {statusEmoji && (
                <div className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-white shadow-md border-2 border-emerald-500 flex items-center justify-center text-base">
                  {statusEmoji}
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 rounded-full flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera size={26} className="text-white mb-1" />
                <span className="text-white text-[10px] text-center px-2 uppercase font-bold">
                  Изменить
                </span>
              </div>
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*"
                onChange={handleFileChange}
              />
            </div>
          </div>

          {/* Status Section */}
          <div className="bg-white p-4.5 rounded-2xl shadow-xs border border-gray-100">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#008069] flex items-center gap-1.5">
                <Sparkles size={14} /> Текущий статус
              </label>
              {(statusEmoji || statusText) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusEmoji('');
                    setStatusText('');
                  }}
                  className="text-xs text-red-500 hover:text-red-700 font-medium"
                >
                  Очистить
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 bg-[#f8fafc] mb-3">
              <span className="text-xl select-none">{statusEmoji || '💬'}</span>
              <input
                type="text"
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                placeholder="Укажите статус (например: В теплице №2)"
                maxLength={60}
                className="flex-1 text-sm text-[#111b21] bg-transparent outline-none"
              />
            </div>

            {/* Emoji quick picks */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {POPULAR_EMOJIS.slice(0, 10).map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setStatusEmoji(em)}
                  className={`w-7 h-7 rounded-md text-sm flex items-center justify-center transition ${
                    statusEmoji === em
                      ? 'bg-emerald-100 border border-emerald-500 scale-110'
                      : 'hover:bg-gray-100 border border-transparent'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>

            {/* Presets */}
            <div className="grid grid-cols-2 gap-1.5">
              {STATUS_PRESETS.slice(0, 4).map((p) => (
                <button
                  key={p.text}
                  type="button"
                  onClick={() => {
                    setStatusEmoji(p.emoji);
                    setStatusText(p.text);
                  }}
                  className="flex items-center gap-1.5 p-1.5 rounded-lg text-xs bg-gray-50 hover:bg-emerald-50 hover:text-emerald-900 border border-gray-100 text-left transition"
                >
                  <span>{p.emoji}</span>
                  <span className="truncate">{p.text}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Name & Bio */}
          <div className="bg-white p-4.5 rounded-2xl shadow-xs border border-gray-100 space-y-3">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-[#008069] block mb-1">
                Ваше имя
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full text-[#111b21] bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:border-[#008069] outline-none transition-colors text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-[#008069] block mb-1">
                О себе
              </label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={2}
                placeholder="Должность, отдел или филиал..."
                className="w-full text-[#111b21] bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:border-[#008069] outline-none transition-colors resize-none text-sm"
              />
            </div>
          </div>

          {/* Notification & Sound Settings Panel (DIRECT INLINE TOGGLES) */}
          <div className="bg-white p-4.5 rounded-2xl shadow-xs border border-gray-100 space-y-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#008069] flex items-center gap-1.5">
                <Bell size={15} /> Уведомления и Звуки
              </label>
              {permission === 'granted' ? (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full flex items-center gap-1 border border-emerald-200">
                  <CheckCircle2 size={12} /> Активны
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestPermission}
                  disabled={isRequestingPerm}
                  className="text-[11px] font-bold text-white bg-[#00a884] hover:bg-[#008069] px-2.5 py-0.5 rounded-full transition shadow-2xs"
                >
                  {isRequestingPerm ? 'Запрос...' : 'Разрешить в браузере'}
                </button>
              )}
            </div>

            {/* Toggle 1: Push / Desktop Notifications */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  {notifSettings.enabled ? <Bell size={17} /> : <BellOff size={17} />}
                </div>
                <div>
                  <div className="font-semibold text-xs text-[#111b21]">Всплывающие уведомления</div>
                  <div className="text-[11px] text-gray-500">Системные баннеры при сообщениях</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifSettings.enabled}
                  onChange={handleToggleNotifEnabled}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>

            {/* Toggle 2: Sound Chimes */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  {notifSettings.soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
                </div>
                <div>
                  <div className="font-semibold text-xs text-[#111b21]">Звуковые сигналы</div>
                  <div className="text-[11px] text-gray-500">Мягкий сигнал входящего сообщения</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifSettings.soundEnabled}
                  onChange={handleToggleSound}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>

            {/* Toggle 3: Message Text Preview */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  {notifSettings.previewEnabled ? <Eye size={17} /> : <EyeOff size={17} />}
                </div>
                <div>
                  <div className="font-semibold text-xs text-[#111b21]">Предпросмотр текста</div>
                  <div className="text-[11px] text-gray-500">
                    {notifSettings.previewEnabled ? 'Отображать текст' : 'Скрывать для приватности'}
                  </div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifSettings.previewEnabled}
                  onChange={handleTogglePreview}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#00a884]"></div>
              </label>
            </div>

            {/* Test button */}
            <button
              type="button"
              onClick={handleSendTest}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-xs hover:bg-emerald-100 transition shadow-2xs"
            >
              <Sparkles size={14} className="text-emerald-600" />
              <span>{testSent ? '✓ Сигнал отправлен!' : 'Проверить звук и уведомление'}</span>
            </button>
          </div>

          {/* Save Profile Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#00a884] text-white font-semibold py-3 justify-center flex items-center gap-2 rounded-xl text-sm hover:bg-[#008069] shadow-md disabled:opacity-70 transition"
            >
              <Check size={18} />
              {loading ? 'Сохранение...' : 'Сохранить изменения'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
