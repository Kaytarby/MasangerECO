import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Leaf, ShieldCheck, FileText, X, Check, Lock } from 'lucide-react';

export default function Register() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [agreedConsent, setAgreedConsent] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!agreedConsent) {
      setError('Необходимо дать согласие на обработку персональных данных');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password, name }),
      });
      const data = await res.json();
      if (res.ok) {
        login(data.token, data.user);
        navigate('/');
      } else {
        setError(data.error || 'Ошибка при регистрации');
      }
    } catch {
      setError('Ошибка сети. Проверьте подключение');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full bg-linear-to-b from-[#f0fdf4] to-[#f0f2f5] flex items-center justify-center p-4 font-sans text-[#414141]">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 border border-[#d1d7db]/80">
        <div className="flex justify-center mb-4 text-[#00a884]">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#00a884] shadow-xs">
            <Leaf size={36} />
          </div>
        </div>
        <h2 className="text-2xl font-bold text-center text-[#111b21] mb-1">
          Регистрация в «Эко-культура»
        </h2>
        <p className="text-center text-xs text-gray-500 mb-6">
          Корпоративный мессенджер для сотрудников и партнеров
        </p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 p-3 rounded-xl mb-5 text-center text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#54656f] mb-1">
              Имя и Фамилия
            </label>
            <input
              type="text"
              required
              value={name}
              placeholder="Иван Иванов"
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-gray-50/50 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-[#008069] focus:ring-2 focus:ring-[#008069]/20 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#54656f] mb-1">
              Номер телефона
            </label>
            <input
              type="tel"
              required
              value={phone}
              placeholder="+7 (900) 000-00-00"
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-gray-50/50 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-[#008069] focus:ring-2 focus:ring-[#008069]/20 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#54656f] mb-1">
              Пароль
            </label>
            <input
              type="password"
              required
              value={password}
              placeholder="••••••••"
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-gray-50/50 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-[#008069] focus:ring-2 focus:ring-[#008069]/20 transition"
            />
          </div>

          {/* Personal Data Consent Checkbox (152-ФЗ) */}
          <div className="pt-2">
            <label className="flex items-start gap-3 cursor-pointer select-none group">
              <input
                type="checkbox"
                checked={agreedConsent}
                onChange={(e) => setAgreedConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-emerald-600 accent-emerald-600 rounded focus:ring-emerald-500 cursor-pointer shrink-0"
              />
              <span className="text-xs text-gray-600 leading-snug">
                Я даю согласие на{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowConsentModal(true);
                  }}
                  className="text-[#008069] font-medium hover:underline inline-flex items-center gap-0.5"
                >
                  обработку персональных данных
                </button>{' '}
                (152-ФЗ) и принимаю условия Пользовательского соглашения.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading || !agreedConsent}
            className="w-full bg-[#00a884] text-white font-semibold py-3 px-4 rounded-xl hover:bg-[#008069] transition shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-2 mt-2"
          >
            {loading ? (
              <span>Создание аккаунта...</span>
            ) : (
              <>
                <ShieldCheck size={18} />
                <span>Зарегистрироваться</span>
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[#667781]">
          Уже есть учетная запись?{' '}
          <Link to="/login" className="text-[#00a884] font-semibold hover:underline">
            Войти в систему
          </Link>
        </p>
      </div>

      {/* 152-ФЗ / GDPR Full Consent Document Modal */}
      {showConsentModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="bg-linear-to-r from-emerald-900 to-[#00a884] text-white p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                  <FileText size={22} className="text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-base leading-tight">
                    Согласие на обработку персональных данных
                  </h3>
                  <p className="text-emerald-100 text-xs">
                    В соответствии с Федеральным законом № 152-ФЗ
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowConsentModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-gray-700 leading-relaxed">
              <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 text-emerald-900 font-medium flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Настоящим Пользователь подтверждает свое согласие на обработку персональных данных
                  в корпоративном мессенджере «Эко-культура».
                </span>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[#111b21] mb-1">1. Оператор обработки данных</h4>
                <p>
                  Оператором обработки персональных данных является Агропромышленный холдинг «ЭКО-культура».
                  Обработка осуществляется с использованием автоматизированных средств на защищенных
                  серверах в соответствии с законодательством Российской Федерации.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[#111b21] mb-1">2. Перечень обрабатываемых данных</h4>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Фамилия, Имя, Отчество (при наличии);</li>
                  <li>Номер мобильного телефона (используется для авторизации и идентификации);</li>
                  <li>Фотография профиля (аватар), биография и статус занятости;</li>
                  <li>Технические данные подключения (IP-адрес, тип браузера, время сессий).</li>
                </ul>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[#111b21] mb-1">3. Цели сбора и обработки</h4>
                <p>
                  Персональные данные собираются и обрабатываются исключительно в целях обеспечения
                  внутренней коммуникации сотрудников и партнеров, обмена сообщениями, аудио- и
                  видеосвязью, а также обеспечения информационной безопасности сервиса.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[#111b21] mb-1">4. Конфиденциальность и E2EE</h4>
                <p>
                  Содержимое сообщений и звонков защищается современными криптографическими протоколами
                  (SubtleCrypto PBKDF2 + AES-GCM 256-bit). Пароли хранятся исключительно в виде
                  односторонних криптографических хэшей (bcrypt). Передача данных третьим лицам без
                  согласия пользователя исключена.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[#111b21] mb-1">5. Срок действия и отзыв согласия</h4>
                <p>
                  Согласие действует с момента регистрации до момента удаления учетной записи.
                  Пользователь вправе в любой момент отозвать свое согласие, обратившись к
                  администратору системы или удалив свой профиль в настройках.
                </p>
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-gray-500">
                Редакция от 2026 г. • АПХ «ЭКО-культура»
              </span>
              <button
                type="button"
                onClick={() => {
                  setAgreedConsent(true);
                  setShowConsentModal(false);
                }}
                className="px-4 py-2 bg-[#00a884] hover:bg-[#008069] text-white rounded-xl text-xs font-semibold transition flex items-center gap-1.5 shadow-xs"
              >
                <Check size={16} />
                <span>Принять условия</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
