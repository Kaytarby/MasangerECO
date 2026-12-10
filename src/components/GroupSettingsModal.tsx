import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Camera,
  Trash2,
  LogOut,
  UserPlus,
  Shield,
  Edit2,
  Check,
  X,
  Search,
  UserMinus,
  Sparkles,
  Info,
  Calendar,
  Phone,
  Video,
  UserCircle,
  RefreshCw,
} from 'lucide-react';
import { compressImage } from '../utils/compressImage';

export interface GroupParticipant {
  id: number;
  name: string;
  phone: string;
  avatar: string | null;
  status_emoji: string | null;
  status_text: string | null;
  role: 'admin' | 'member';
}

export interface GroupDetails {
  id: number;
  type: 'direct' | 'group';
  name: string | null;
  avatar: string | null;
  description?: string | null;
  owner_id?: number | null;
  created_at: string;
  participants: GroupParticipant[];
}

interface GroupSettingsModalProps {
  chatId: number;
  currentUserId: number;
  token: string | null;
  onClose: () => void;
  onGroupUpdated: (chat: GroupDetails) => void;
  onGroupDeleted: (chatId: number) => void;
  onGroupLeft: (chatId: number) => void;
}

export function GroupSettingsModal({
  chatId,
  currentUserId,
  token,
  onClose,
  onGroupUpdated,
  onGroupDeleted,
  onGroupLeft,
}: GroupSettingsModalProps) {
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState<GroupDetails | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Editing state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [descInput, setDescInput] = useState('');
  const [savingField, setSavingField] = useState(false);

  // Add members state
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [selectedToAdd, setSelectedToAdd] = useState<number[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [addingUsers, setAddingUsers] = useState(false);

  // Participant search
  const [participantSearch, setParticipantSearch] = useState('');

  // Confirmation modals
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [participantToRemove, setParticipantToRemove] = useState<GroupParticipant | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await fetch(`/api/chats/${chatId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        setNameInput(data.chat.name || '');
        setDescInput(data.chat.description || '');
      } else {
        setError(data.error || 'Не удалось загрузить данные чата');
      }
    } catch {
      setError('Ошибка сети при загрузке информации о чате');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [chatId]);

  const fetchAvailableUsers = async () => {
    try {
      const res = await fetch('/api/users', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.users)) {
        setAllUsers(data.users);
      }
    } catch (e) {
      console.error('Failed to fetch users:', e);
    }
  };

  const handleOpenAddMembers = () => {
    setShowAddMembers(true);
    setSelectedToAdd([]);
    fetchAvailableUsers();
  };

  const handleSaveName = async () => {
    if (!nameInput.trim() || !details) return;
    try {
      setSavingField(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ name: nameInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        setIsEditingName(false);
        onGroupUpdated(data.chat);
        setSuccessMsg('Название группы обновлено');
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        setError(data.error || 'Не удалось обновить название');
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setSavingField(false);
    }
  };

  const handleSaveDescription = async () => {
    if (!details) return;
    try {
      setSavingField(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ description: descInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        setIsEditingDesc(false);
        onGroupUpdated(data.chat);
        setSuccessMsg('Описание группы сохранено');
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        setError(data.error || 'Не удалось обновить описание');
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setSavingField(false);
    }
  };

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setSavingField(true);
      const compressed = await compressImage(file, {
        maxDimension: 800,
        maxBytes: 1024 * 1024,
        quality: 0.85,
      });
      const formData = new FormData();
      formData.append('avatar', compressed);

      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'PUT',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        onGroupUpdated(data.chat);
        setSuccessMsg('Аватар группы обновлен');
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        setError(data.error || 'Не удалось сохранить аватар');
      }
    } catch {
      setError('Ошибка при сжатии или загрузке фото');
    } finally {
      setSavingField(false);
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      setSavingField(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ avatar: '' }),
      });
      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        onGroupUpdated(data.chat);
        setSuccessMsg('Аватар группы удален');
        setTimeout(() => setSuccessMsg(''), 3000);
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setSavingField(false);
    }
  };

  const handleAddParticipantsSubmit = async () => {
    if (selectedToAdd.length === 0) return;
    try {
      setAddingUsers(true);
      const res = await fetch(`/api/chats/${chatId}/participants`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ participantIds: selectedToAdd }),
      });
      const data = await res.json();
      if (res.ok && data.chat) {
        setDetails(data.chat);
        setShowAddMembers(false);
        setSelectedToAdd([]);
        onGroupUpdated(data.chat);
        setSuccessMsg(`Добавлено участников: ${selectedToAdd.length}`);
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        setError(data.error || 'Не удалось добавить участников');
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setAddingUsers(false);
    }
  };

  const handleRemoveParticipant = async (targetUserId: number) => {
    try {
      setActionLoading(true);
      const res = await fetch(`/api/chats/${chatId}/participants/${targetUserId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setParticipantToRemove(null);
        if (targetUserId === currentUserId) {
          onGroupLeft(chatId);
          onClose();
        } else {
          await fetchDetails();
          setSuccessMsg('Участник удален из группы');
          setTimeout(() => setSuccessMsg(''), 3000);
        }
      } else {
        const data = await res.json();
        setError(data.error || 'Не удалось исключить участника');
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteGroup = async () => {
    try {
      setActionLoading(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setConfirmDelete(false);
        onGroupDeleted(chatId);
        onClose();
      } else {
        const data = await res.json();
        setError(data.error || 'Не удалось удалить группу');
      }
    } catch {
      setError('Ошибка сети');
    } finally {
      setActionLoading(false);
    }
  };

  if (!details && loading) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-sm w-full text-center shadow-xl border border-gray-100">
          <div className="w-10 h-10 border-4 border-[#00a884] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-700 text-sm font-semibold">Загрузка информации...</p>
        </div>
      </div>
    );
  }

  if (!details && !loading) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-6 max-w-sm w-full text-center shadow-xl border border-gray-100">
          <div className="w-12 h-12 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-3">
            <Info size={24} />
          </div>
          <h3 className="font-bold text-base text-gray-900 mb-1">Не удалось открыть данные</h3>
          <p className="text-xs text-gray-500 mb-5">{error || 'Проверьте соединение с сервером'}</p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={fetchDetails}
              className="px-4 py-2 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-semibold hover:bg-emerald-100 transition flex items-center gap-1.5"
            >
              <RefreshCw size={14} /> Повторить
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded-xl text-xs font-semibold hover:bg-gray-300 transition"
            >
              Закрыть
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isDirect = details?.type === 'direct';
  const isOwner = details?.owner_id === currentUserId;
  const currentParticipant = details?.participants?.find((p) => p.id === currentUserId);
  const isAdmin = isOwner || currentParticipant?.role === 'admin';

  const peer = isDirect
    ? details?.participants?.find((p) => p.id !== currentUserId) || details?.participants?.[0]
    : null;

  const existingParticipantIds = new Set(details?.participants?.map((p) => p.id) || []);
  const availableUsersToAdd = allUsers.filter(
    (u) =>
      !existingParticipantIds.has(u.id) &&
      u.name.toLowerCase().includes(userSearch.toLowerCase())
  );

  const filteredParticipants = (details?.participants || []).filter(
    (p) =>
      p.name.toLowerCase().includes(participantSearch.toLowerCase()) ||
      p.phone.includes(participantSearch)
  );

  const formatCreationDate = (d?: string) => {
    if (!d) return '';
    try {
      return new Date(d).toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in duration-200">
        {/* Header */}
        <div className="bg-linear-to-r from-emerald-900 via-emerald-800 to-[#00a884] text-white p-5 flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              {isDirect ? <UserCircle size={24} className="text-white" /> : <Users size={22} className="text-white" />}
            </div>
            <div>
              <h3 className="font-bold text-lg leading-tight">
                {isDirect ? 'Профиль собеседника' : 'Данные группы'}
              </h3>
              <p className="text-emerald-100 text-xs">
                {isDirect
                  ? 'Личный контакт в «Эко-культура»'
                  : `${details?.participants?.length || 0} участников`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mx-5 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')} className="p-1 hover:text-red-900">
              <X size={14} />
            </button>
          </div>
        )}
        {successMsg && (
          <div className="mx-5 mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center justify-between">
            <span>{successMsg}</span>
            <button onClick={() => setSuccessMsg('')} className="p-1 hover:text-emerald-950">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-6 flex-1 text-[#111b21]">
          {/* Direct Chat Profile View */}
          {isDirect && peer ? (
            <div className="space-y-5">
              <div className="flex flex-col items-center text-center">
                <div className="relative mb-3">
                  {peer.avatar ? (
                    <img
                      src={peer.avatar}
                      alt={peer.name}
                      className="w-28 h-28 rounded-full object-cover border-4 border-emerald-100 shadow-md"
                    />
                  ) : (
                    <div className="w-28 h-28 rounded-full bg-emerald-700 text-white flex items-center justify-center text-4xl font-bold border-4 border-emerald-100 shadow-md">
                      {peer.name[0].toUpperCase()}
                    </div>
                  )}
                  {peer.status_emoji && (
                    <div className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-white shadow-md border-2 border-emerald-500 flex items-center justify-center text-base">
                      {peer.status_emoji}
                    </div>
                  )}
                </div>
                <h2 className="text-xl font-bold text-[#111b21]">{peer.name}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{peer.phone}</p>
                {peer.status_text && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                    <span>{peer.status_emoji || '🌿'}</span>
                    <span>{peer.status_text}</span>
                  </div>
                )}
              </div>

              {details?.created_at && (
                <div className="flex items-center justify-center gap-1.5 text-xs text-gray-400">
                  <Calendar size={13} />
                  <span>Диалог начат {formatCreationDate(details.created_at)}</span>
                </div>
              )}
            </div>
          ) : (
            /* Group Chat Settings & Management View */
            <>
              {/* Group Avatar & Name Section */}
              <div className="flex flex-col items-center text-center">
                <div className="relative group mb-3">
                  {details?.avatar ? (
                    <img
                      src={details.avatar}
                      alt={details.name || 'Группа'}
                      className="w-24 h-24 rounded-full object-cover border-4 border-emerald-100 shadow-md"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-full bg-emerald-700 text-white flex items-center justify-center text-3xl font-bold border-4 border-emerald-100 shadow-md">
                      {(details?.name || 'Г')[0].toUpperCase()}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="absolute bottom-0 right-0 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={savingField}
                        title="Изменить фото группы"
                        className="w-8 h-8 rounded-full bg-[#00a884] hover:bg-[#008069] text-white flex items-center justify-center shadow-lg transition"
                      >
                        <Camera size={16} />
                      </button>
                      {details?.avatar && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          disabled={savingField}
                          title="Удалить фото"
                          className="w-8 h-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarSelect}
                    className="hidden"
                  />
                </div>

                {/* Group Name */}
                {isEditingName ? (
                  <div className="flex items-center gap-2 w-full max-w-sm mt-1">
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Название группы"
                      className="flex-1 px-3 py-1.5 border border-emerald-500 rounded-xl text-base font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      autoFocus
                    />
                    <button
                      onClick={handleSaveName}
                      disabled={savingField || !nameInput.trim()}
                      className="p-2 bg-[#00a884] text-white rounded-xl hover:bg-[#008069] disabled:opacity-50 transition"
                      title="Сохранить"
                    >
                      <Check size={18} />
                    </button>
                    <button
                      onClick={() => {
                        setIsEditingName(false);
                        setNameInput(details?.name || '');
                      }}
                      className="p-2 bg-gray-200 text-gray-700 rounded-xl hover:bg-gray-300 transition"
                      title="Отмена"
                    >
                      <X size={18} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2">
                    <h2 className="text-xl font-bold text-[#111b21]">{details?.name || 'Группа'}</h2>
                    {isAdmin && (
                      <button
                        onClick={() => setIsEditingName(true)}
                        className="p-1 text-gray-400 hover:text-emerald-700 rounded-lg hover:bg-gray-100 transition"
                        title="Редактировать название"
                      >
                        <Edit2 size={16} />
                      </button>
                    )}
                  </div>
                )}

                {details?.created_at && (
                  <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-1">
                    <Calendar size={13} />
                    <span>Создана {formatCreationDate(details.created_at)}</span>
                  </div>
                )}
              </div>

              {/* Group Description */}
              <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-1">
                    <Info size={14} />
                    <span>Описание группы</span>
                  </span>
                  {isAdmin && !isEditingDesc && (
                    <button
                      onClick={() => setIsEditingDesc(true)}
                      className="text-xs text-[#008069] font-medium hover:underline flex items-center gap-1"
                    >
                      <Edit2 size={12} />
                      <span>{details?.description ? 'Изменить' : 'Добавить'}</span>
                    </button>
                  )}
                </div>

                {isEditingDesc ? (
                  <div className="space-y-2 mt-2">
                    <textarea
                      rows={3}
                      value={descInput}
                      onChange={(e) => setDescInput(e.target.value)}
                      placeholder="Добавьте описание или правила группы..."
                      className="w-full p-2.5 border border-emerald-500 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-white"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => {
                          setIsEditingDesc(false);
                          setDescInput(details?.description || '');
                        }}
                        className="px-3 py-1 bg-gray-200 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-300 transition"
                      >
                        Отмена
                      </button>
                      <button
                        onClick={handleSaveDescription}
                        disabled={savingField}
                        className="px-3 py-1 bg-[#00a884] text-white rounded-lg text-xs font-semibold hover:bg-[#008069] disabled:opacity-50 transition"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">
                    {details?.description || (
                      <span className="text-gray-400 italic">Описание пока не указано</span>
                    )}
                  </p>
                )}
              </div>

              {/* Participants Section */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                      Участники ({details?.participants?.length || 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenAddMembers}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-[#008069] hover:bg-emerald-100 rounded-xl text-xs font-semibold transition shadow-2xs"
                  >
                    <UserPlus size={15} />
                    <span>Добавить</span>
                  </button>
                </div>

                {/* Search within participants */}
                {(details?.participants?.length || 0) > 4 && (
                  <div className="mb-3 relative">
                    <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Поиск по участникам..."
                      value={participantSearch}
                      onChange={(e) => setParticipantSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                {/* Participants list */}
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {filteredParticipants.map((p) => {
                    const isThisUser = p.id === currentUserId;
                    const pIsAdmin = p.role === 'admin' || p.id === details?.owner_id;

                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 hover:bg-gray-50 border border-gray-100 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            {p.avatar ? (
                              <img
                                src={p.avatar}
                                alt={p.name}
                                className="w-10 h-10 rounded-full object-cover"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm">
                                {p.name[0].toUpperCase()}
                              </div>
                            )}
                            {p.status_emoji && (
                              <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-[10px]">
                                {p.status_emoji}
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-sm text-[#111b21] truncate">
                                {p.name}
                              </span>
                              {isThisUser && (
                                <span className="text-[10px] text-gray-400 font-normal">(Вы)</span>
                              )}
                              {pIsAdmin && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full shrink-0">
                                  <Shield size={10} />
                                  {p.id === details?.owner_id ? 'Создатель' : 'Админ'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                              {p.status_text ? (
                                <span className="text-emerald-700 font-medium truncate">
                                  {p.status_emoji} {p.status_text}
                                </span>
                              ) : (
                                <span>{p.phone}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Admin Actions on Participant */}
                        {isAdmin && !isThisUser && (
                          <button
                            type="button"
                            onClick={() => setParticipantToRemove(p)}
                            className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition shrink-0 ml-2"
                            title="Удалить из группы"
                          >
                            <UserMinus size={18} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Danger zone actions */}
              <div className="pt-4 border-t border-gray-100 space-y-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-red-200 text-red-600 bg-red-50/50 hover:bg-red-50 font-medium text-sm transition"
                >
                  <LogOut size={16} />
                  <span>Покинуть группу</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium text-sm transition shadow-xs"
                  >
                    <Trash2 size={16} />
                    <span>Удалить группу полностью</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-sm font-medium transition"
          >
            Закрыть
          </button>
        </div>
      </div>

      {/* Sub-modal: Add Members */}
      {showAddMembers && (
        <div className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-[#00a884] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-base">
                <UserPlus size={20} />
                <span>Добавить участников в группу</span>
              </div>
              <button
                onClick={() => setShowAddMembers(false)}
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 bg-gray-50 border-b border-gray-200">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Поиск контактов..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1 max-h-72">
              {availableUsersToAdd.length === 0 ? (
                <div className="text-center py-6 text-gray-400 text-sm">
                  {userSearch
                    ? 'Среди доступных контактов ничего не найдено'
                    : 'Все доступные пользователи уже добавлены в эту группу'}
                </div>
              ) : (
                availableUsersToAdd.map((u) => {
                  const isChecked = selectedToAdd.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer border transition ${
                        isChecked
                          ? 'bg-emerald-50/70 border-emerald-300'
                          : 'bg-white hover:bg-gray-50 border-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {u.avatar ? (
                          <img
                            src={u.avatar}
                            alt={u.name}
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {u.name[0].toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#111b21] truncate">
                            {u.name}
                          </div>
                          <div className="text-xs text-gray-500 truncate">
                            {u.status_text
                              ? `${u.status_emoji || '🌿'} ${u.status_text}`
                              : u.phone}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedToAdd((prev) => [...prev, u.id]);
                          else setSelectedToAdd((prev) => prev.filter((id) => id !== u.id));
                        }}
                        className="w-4 h-4 text-emerald-600 accent-emerald-600 rounded ml-2"
                      />
                    </label>
                  );
                })
              )}
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Выбрано: <span className="font-bold text-emerald-700">{selectedToAdd.length}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddMembers(false)}
                  className="px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-xl text-xs font-medium"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleAddParticipantsSubmit}
                  disabled={selectedToAdd.length === 0 || addingUsers}
                  className="px-4 py-1.5 bg-[#00a884] hover:bg-[#008069] text-white rounded-xl text-xs font-semibold disabled:opacity-50 transition shadow-xs"
                >
                  {addingUsers ? 'Добавление...' : 'Добавить в группу'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Remove Participant */}
      {participantToRemove && (
        <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-gray-100">
            <h4 className="font-bold text-base text-[#111b21] mb-2">Удалить участника?</h4>
            <p className="text-xs text-gray-600 mb-5">
              Вы действительно хотите исключить{' '}
              <span className="font-semibold text-gray-900">{participantToRemove.name}</span> из
              группы?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setParticipantToRemove(null)}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-xs font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => handleRemoveParticipant(participantToRemove.id)}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold"
              >
                {actionLoading ? 'Удаление...' : 'Исключить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Leave Group */}
      {confirmLeave && (
        <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-gray-100">
            <h4 className="font-bold text-base text-[#111b21] mb-2">Покинуть группу?</h4>
            <p className="text-xs text-gray-600 mb-5">
              Вы больше не будете получать сообщения и уведомления из этой группы.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-xs font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => handleRemoveParticipant(currentUserId)}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold"
              >
                {actionLoading ? 'Выход...' : 'Покинуть'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete Group */}
      {confirmDelete && (
        <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-gray-100">
            <h4 className="font-bold text-base text-red-600 mb-2">Удалить группу навсегда?</h4>
            <p className="text-xs text-gray-600 mb-5">
              Вся история переписки и вложения будут безвозвратно удалены для всех участников. Это
              действие нельзя отменить.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl text-xs font-medium"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleDeleteGroup}
                disabled={actionLoading}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold"
              >
                {actionLoading ? 'Удаление...' : 'Удалить группу'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
