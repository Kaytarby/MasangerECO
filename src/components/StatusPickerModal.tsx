import React, { useState } from 'react';
import { X, Check, Sparkles, Smile } from 'lucide-react';

export interface StatusPreset {
  emoji: string;
  text: string;
  category?: string;
}

export const STATUS_PRESETS: StatusPreset[] = [
  { emoji: '🌿', text: 'В теплице' },
  { emoji: '💼', text: 'На смене' },
  { emoji: '☕', text: 'На перерыве' },
  { emoji: '📞', text: 'На совещании' },
  { emoji: '🌴', text: 'В отпуске' },
  { emoji: '🚗', text: 'В дороге' },
  { emoji: '💻', text: 'На удалёнке' },
  { emoji: '⚡', text: 'Только срочное' },
];

export const POPULAR_EMOJIS = ['🌿', '💼', '☕', '📞', '🌴', '🚗', '💻', '⚡', '🌱', '🍅', '🥒', '☀️', '🚜', '💬', '🎯', '💤'];

interface StatusPickerModalProps {
  currentEmoji?: string | null;
  currentText?: string | null;
  onSave: (emoji: string | null, text: string | null) => Promise<void> | void;
  onClose: () => void;
}

export function StatusPickerModal({
  currentEmoji,
  currentText,
  onSave,
  onClose,
}: StatusPickerModalProps) {
  const [selectedEmoji, setSelectedEmoji] = useState(currentEmoji || '🌿');
  const [statusText, setStatusText] = useState(currentText || '');
  const [saving, setSaving] = useState(false);

  const handleSelectPreset = (preset: StatusPreset) => {
    setSelectedEmoji(preset.emoji);
    setStatusText(preset.text);
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await onSave(null, null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanText = statusText.trim();
      if (!cleanText) {
        await onSave(null, null);
      } else {
        await onSave(selectedEmoji || '💬', cleanText);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-[#008069] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={20} />
            <h2 className="font-semibold text-base">Установить статус</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/20 rounded-full transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {/* Custom Input */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">
              Пользовательский статус
            </label>
            <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2 focus-within:border-[#008069] focus-within:ring-2 focus-within:ring-[#008069]/20 transition">
              <span className="text-2xl cursor-default select-none shrink-0">{selectedEmoji}</span>
              <input
                type="text"
                placeholder="Что происходит? (например: Осмотр рассады)"
                value={statusText}
                maxLength={60}
                onChange={(e) => setStatusText(e.target.value)}
                className="flex-1 text-sm text-[#111b21] outline-none bg-transparent"
              />
              {statusText && (
                <button
                  type="button"
                  onClick={() => setStatusText('')}
                  className="text-gray-400 hover:text-gray-600 text-xs"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Emoji Selection Grid */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5 flex items-center gap-1">
              <Smile size={14} /> Выберите значок
            </label>
            <div className="flex flex-wrap gap-2">
              {POPULAR_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setSelectedEmoji(em)}
                  className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center transition ${
                    selectedEmoji === em
                      ? 'bg-[#00a884]/20 border-2 border-[#00a884] scale-110 shadow-xs'
                      : 'hover:bg-gray-100 border border-gray-100'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Presets */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">
              Популярные статусы
            </label>
            <div className="grid grid-cols-2 gap-2">
              {STATUS_PRESETS.map((p) => {
                const isActive = selectedEmoji === p.emoji && statusText === p.text;
                return (
                  <button
                    key={p.text}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    className={`flex items-center gap-2 p-2 rounded-xl text-xs font-medium text-left transition border ${
                      isActive
                        ? 'border-[#00a884] bg-emerald-50 text-emerald-900 font-semibold'
                        : 'border-gray-200 hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    <span className="text-lg shrink-0">{p.emoji}</span>
                    <span className="truncate">{p.text}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-gray-100 mt-2">
            {(currentEmoji || currentText) ? (
              <button
                type="button"
                onClick={handleClear}
                disabled={saving}
                className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50 px-3 py-2 rounded-lg font-medium transition"
              >
                Очистить статус
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-100 transition"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#008069] text-white shadow-sm flex items-center gap-1.5 disabled:opacity-50 transition"
              >
                <Check size={14} />
                {saving ? 'Сохранение...' : 'Применить'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
