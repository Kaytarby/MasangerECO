import React, { useState, useEffect } from 'react';
import { ShieldCheck, Lock, Copy, Check, Key, RefreshCw, X } from 'lucide-react';
import {
  deriveSafetyNumber,
  getStoredChatKey,
  setStoredChatKey,
  isChatE2EEEnabled,
  setChatE2EEEnabled,
} from '../utils/crypto';

interface E2EEVerificationModalProps {
  chatId: number;
  chatName: string;
  onClose: () => void;
  onSettingsChange?: (enabled: boolean) => void;
}

export function E2EEVerificationModal({
  chatId,
  chatName,
  onClose,
  onSettingsChange,
}: E2EEVerificationModalProps) {
  const [enabled, setEnabled] = useState(isChatE2EEEnabled(chatId));
  const [key, setKey] = useState(getStoredChatKey(chatId));
  const [safetyNumber, setSafetyNumber] = useState('');
  const [copied, setCopied] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState(false);

  useEffect(() => {
    let active = true;
    deriveSafetyNumber(chatId, key).then((sn) => {
      if (active) setSafetyNumber(sn);
    });
    return () => {
      active = false;
    };
  }, [chatId, key]);

  const handleToggle = (next: boolean) => {
    setEnabled(next);
    setChatE2EEEnabled(chatId, next);
    onSettingsChange?.(next);
  };

  const handleSaveKey = (newKey: string) => {
    setKey(newKey);
    setStoredChatKey(chatId, newKey);
  };

  const handleCopy = () => {
    if (!safetyNumber) return;
    navigator.clipboard.writeText(safetyNumber.replace(/\s+/g, '')).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateRandomKey = () => {
    const randomHex = Array.from(window.crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const newKey = `eco-sec-${randomHex}`;
    handleSaveKey(newKey);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-[#008069] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck size={22} />
            <div>
              <h2 className="font-semibold text-base leading-tight">Сквозное шифрование</h2>
              <p className="text-[11px] text-emerald-100 truncate">{chatName}</p>
            </div>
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
        <div className="p-5 flex flex-col gap-4 text-[#111b21]">
          {/* E2EE Toggle */}
          <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-xl border border-emerald-200">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Lock size={18} />
              </div>
              <div>
                <div className="text-sm font-semibold text-emerald-950">Шифрование сообщений</div>
                <div className="text-xs text-emerald-700">AES-GCM 256-bit Web Crypto</div>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => handleToggle(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#00a884]"></div>
            </label>
          </div>

          {/* Description */}
          <p className="text-xs text-gray-600 leading-relaxed">
            При включенном E2EE текст сообщений шифруется прямо в вашем браузере перед отправкой.
            Сервер и база данных видят только зашифрованный шифротекст.
          </p>

          {/* Safety Number */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Код безопасности (Safety Number)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-xs text-[#008069] hover:underline flex items-center gap-1 font-medium"
              >
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                {copied ? 'Скопировано!' : 'Копировать'}
              </button>
            </div>
            <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl font-mono text-sm tracking-wider text-center select-all font-semibold text-gray-800">
              {safetyNumber || 'Вычисление...'}
            </div>
            <p className="text-[11px] text-gray-400 mt-1">
              Сравните этот 30-значный код с собеседником для подтверждения подлинности ключа.
            </p>
          </div>

          {/* Advanced Key Settings */}
          <div className="border-t border-gray-100 pt-3">
            <button
              type="button"
              onClick={() => setShowKeyInput(!showKeyInput)}
              className="text-xs text-gray-600 hover:text-gray-900 flex items-center gap-1.5 font-medium"
            >
              <Key size={14} />
              {showKeyInput ? 'Скрыть параметры ключа' : 'Настроить собственный ключ шифрования'}
            </button>

            {showKeyInput && (
              <div className="mt-2.5 flex flex-col gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                <label className="text-[11px] font-medium text-gray-600">
                  Секретная фраза / Ключ (должен совпадать у участников):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={key}
                    onChange={(e) => handleSaveKey(e.target.value)}
                    className="flex-1 text-xs border border-gray-300 rounded px-2.5 py-1.5 font-mono bg-white outline-none focus:border-[#008069]"
                    placeholder="Введите секретную фразу"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateRandomKey}
                    title="Сгенерировать случайный ключ"
                    className="p-1.5 bg-gray-200 hover:bg-gray-300 rounded text-gray-700 transition"
                  >
                    <RefreshCw size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#008069] text-white shadow-sm transition"
            >
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
