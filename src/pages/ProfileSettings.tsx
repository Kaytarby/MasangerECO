import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { compressImage } from '../utils/compressImage';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, UserCircle, Camera, Sparkles, Smile, Check, Bell, Smartphone } from 'lucide-react';
import { STATUS_PRESETS, POPULAR_EMOJIS } from '../components/StatusPickerModal';
import { NotificationSettingsModal } from '../components/NotificationSettingsModal';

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
  const [showNotificationModal, setShowNotificationModal] = useState(false);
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAvatarObj(file);
      const url = URL.createObjectURL(file);
      setPreviewURL(url);
    }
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
        navigate('/');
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
    <div className="min-h-full w-full flex bg-[#f0f2f5] justify-center items-center py-6">
      <div className="w-full max-w-md min-h-full sm:min-h-0 sm:border sm:border-[#d1d7db] bg-[#f0f2f5] flex flex-col shadow-xl rounded-2xl overflow-hidden text-[#414141] font-sans">
        {/* Header */}
        <div className="h-24 bg-[#008069] flex items-end p-5 shrink-0">
          <div className="flex items-center gap-6 text-white">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:opacity-80 transition-opacity"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <h1 className="text-lg font-medium">Профиль и статус</h1>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto flex flex-col w-full">
          {error && (
            <div className="bg-red-50 text-red-600 text-sm px-6 py-3 text-center">{error}</div>
          )}

          {/* Avatar */}
          <div className="flex flex-col items-center py-6 bg-white mb-3 shadow-xs">
            <div
              className="relative group cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
            >
              {previewURL ? (
                <img src={previewURL} alt="Аватар" className="w-36 h-36 rounded-full object-cover shadow-sm" />
              ) : (
                <div className="w-36 h-36 bg-[#e9edef] rounded-full flex items-center justify-center text-[#54656f]">
                  <UserCircle size={80} className="text-[#a6b0b5]" />
                </div>
              )}
              {statusEmoji && (
                <div className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-white shadow-md border-2 border-emerald-500 flex items-center justify-center text-lg">
                  {statusEmoji}
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 rounded-full flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera size={28} className="text-white mb-1" />
                <span className="text-white text-[10px] text-center px-4 uppercase font-bold">
                  Изменить фото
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
          <div className="bg-white p-5 shadow-xs mb-3">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-[#008069] font-medium flex items-center gap-1.5">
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
                placeholder="Укажите статус (например: В теплице)"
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

          {/* Name */}
          <div className="bg-white p-5 shadow-xs mb-3">
            <label className="text-xs text-[#008069] block mb-2 font-medium">Ваше имя</label>
            <div className="flex flex-col">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full text-[#111b21] bg-transparent border-b border-gray-300 focus:border-[#008069] outline-none py-1 transition-colors text-sm"
              />
              <p className="text-xs text-[#667781] mt-2">
                Это имя отображается в корпоративном мессенджере.
              </p>
            </div>
          </div>

          {/* Bio */}
          <div className="bg-white p-5 shadow-xs mb-3">
            <label className="text-xs text-[#008069] block mb-2 font-medium">О себе</label>
            <div className="flex flex-col">
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={2}
                placeholder="Должность, теплица или отдел..."
                className="w-full text-[#111b21] bg-transparent border-b border-gray-300 focus:border-[#008069] outline-none py-1 transition-colors resize-none text-sm"
              />
            </div>
          </div>

          {/* Notifications & PWA */}
          <div className="bg-white p-5 shadow-xs mb-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs text-[#008069] block font-medium flex items-center gap-1.5 mb-1">
                  <Bell size={14} /> Уведомления и PWA
                </label>
                <p className="text-xs text-[#667781]">
                  Настройте звуки, предпросмотр сообщений и установку приложения.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNotificationModal(true)}
                className="px-3.5 py-1.5 bg-emerald-50 text-[#008069] hover:bg-emerald-100 rounded-xl text-xs font-semibold transition shrink-0 ml-3 shadow-2xs"
              >
                Настроить
              </button>
            </div>
          </div>

          {/* Save button */}
          <div className="p-5">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#00a884] text-white font-medium py-3 justify-center flex items-center gap-2 rounded-xl text-sm hover:bg-[#008069] shadow-sm disabled:opacity-70 transition"
            >
              <Check size={18} />
              {loading ? 'Сохранение...' : 'Сохранить изменения'}
            </button>
          </div>
        </form>

        {showNotificationModal && (
          <NotificationSettingsModal onClose={() => setShowNotificationModal(false)} />
        )}
      </div>
    </div>
  );
}
