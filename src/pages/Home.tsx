import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import { compressImage } from '../utils/compressImage';
import {
  Search,
  Send,
  Image as ImageIcon,
  Users,
  UserCircle,
  LogOut,
  ArrowLeft,
  Sun,
  MessageCircle,
  Mic,
  Phone,
  Video,
  Lock,
  ShieldCheck,
  Sparkles,
  Smile,
  Reply,
  X,
  Check,
  CheckCheck,
  Bell,
  Info,
  Download,
  Smartphone,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AudioPlayer, AudioRecorder } from '../components/AudioMessage';
import { CallModal, ActiveCallState } from '../components/CallModal';
import { StatusPickerModal } from '../components/StatusPickerModal';
import { E2EEVerificationModal } from '../components/E2EEVerificationModal';
import { NotificationSettingsModal } from '../components/NotificationSettingsModal';
import { GroupSettingsModal, GroupDetails } from '../components/GroupSettingsModal';
import { playNotificationSound, showBrowserNotification } from '../utils/notifications';
import {
  encryptMessage,
  decryptMessage,
  isEncryptedPayload,
  getStoredChatKey,
  isChatE2EEEnabled,
  setChatE2EEEnabled,
} from '../utils/crypto';

const ACTIVE_CHAT_POLL_MS = 2500;
const CHAT_LIST_POLL_MS = 5000;
const POPULAR_REACTION_EMOJIS = ['👍', '❤️', '🔥', '👏', '😂', '🌿', '🥑'];

export default function Home() {
  const { user, token, logout, setUserStatus } = useAuth();
  const { socket, realtime } = useSocket();

  const [chats, setChats] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [decryptedTexts, setDecryptedTexts] = useState<Map<number, string>>(new Map());
  const [decryptedPreviews, setDecryptedPreviews] = useState<Map<number, string>>(new Map());
  const [selectedChat, setSelectedChat] = useState<any | null>(null);

  const [text, setText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);

  // Modals & Panels
  const [showUsers, setShowUsers] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showE2EEModal, setShowE2EEModal] = useState(false);
  const [showGroupSettingsModal, setShowGroupSettingsModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [activeReactionMenuMsgId, setActiveReactionMenuMsgId] = useState<number | null>(null);

  // PWA install state
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const [dismissInstallBanner, setDismissInstallBanner] = useState(false);

  // E2EE state for active chat
  const [isE2EEActive, setIsE2EEActive] = useState<boolean>(false);

  // Search & New Group
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const activeChatIdRef = useRef<number | null>(null);
  const lastMessageIdRef = useRef<number>(0);
  const seenChatMsgRef = useRef<Map<number, number>>(new Map());
  const chatsInitializedRef = useRef<boolean>(false);

  activeChatIdRef.current = selectedChat?.id ?? null;

  // Sync E2EE state when switching active chat
  useEffect(() => {
    if (selectedChat?.id) {
      setIsE2EEActive(isChatE2EEEnabled(selectedChat.id));
    }
  }, [selectedChat?.id]);

  // Decrypt messages when messages array or chat key changes
  useEffect(() => {
    if (!selectedChat?.id || messages.length === 0) return;
    const key = getStoredChatKey(selectedChat.id);

    let cancelled = false;
    async function decryptAll() {
      const nextMap = new Map<number, string>();
      for (const m of messages) {
        if (m.is_encrypted || isEncryptedPayload(m.text)) {
          const res = await decryptMessage(m.text, key);
          nextMap.set(m.id, res.text);
        }
      }
      if (!cancelled) {
        setDecryptedTexts(nextMap);
      }
    }
    decryptAll();
    return () => {
      cancelled = true;
    };
  }, [selectedChat?.id, messages]);

  // Decrypt last message preview in chat list
  useEffect(() => {
    if (chats.length === 0) return;
    let active = true;
    async function decryptChatPreviews() {
      const nextMap = new Map<number, string>();
      for (const c of chats) {
        if (c.last_message && isEncryptedPayload(c.last_message)) {
          const key = getStoredChatKey(c.id);
          const res = await decryptMessage(c.last_message, key);
          nextMap.set(c.id, res.text);
        }
      }
      if (active) setDecryptedPreviews(nextMap);
    }
    decryptChatPreviews();
    return () => {
      active = false;
    };
  }, [chats]);

  // PWA install prompt listener
  useEffect(() => {
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setCanInstallPwa(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setCanInstallPwa(false);
      setDeferredPrompt(null);
    }
  };

  const showNotification = useCallback((senderName: string, bodyText: string | null) => {
    playNotificationSound();
    showBrowserNotification({
      title: `🌿 ${senderName}`,
      body: bodyText || 'Новое сообщение в чате',
    });
  }, []);

  const markRead = useCallback(
    (chatId: number) => {
      if (!token) return;
      fetch(`/api/chats/${chatId}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
      setChats((prev) => prev.map((c) => (c.id === chatId && c.unread ? { ...c, unread: 0 } : c)));
    },
    [token]
  );

  const fetchChats = useCallback(
    async (notifyOnNew = false) => {
      if (!token) return;
      try {
        const res = await fetch('/api/chats', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        const list: any[] = data.chats || [];

        if (notifyOnNew && chatsInitializedRef.current) {
          for (const c of list) {
            const msgId = Number(c.last_message_id || 0);
            const prevId = seenChatMsgRef.current.get(c.id) ?? 0;
            if (
              msgId > prevId &&
              c.last_message_sender_id &&
              c.last_message_sender_id !== user?.id &&
              c.id !== activeChatIdRef.current
            ) {
              showNotification(c.last_message_sender_name || c.name || 'Собеседник', c.last_message);
            }
          }
        }

        for (const c of list) {
          if (c.last_message_id) {
            seenChatMsgRef.current.set(c.id, Number(c.last_message_id));
          }
        }
        chatsInitializedRef.current = true;
        setChats(list);
      } catch {
        // Ignore transient network errors
      }
    },
    [token, user?.id, showNotification]
  );

  const fetchUsers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setAllUsers(data.users || []);
    } catch {
      // Ignore
    }
  }, [token]);

  const appendMessages = useCallback((incoming: any[], smoothScroll = true) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const existingMap = new Map(prev.map((m) => [m.id, m]));
      for (const m of incoming) {
        existingMap.set(m.id, m);
      }
      const merged: any[] = Array.from(existingMap.values()).sort((a: any, b: any) => a.id - b.id);
      const maxId = merged[merged.length - 1]?.id ?? 0;
      if (maxId > lastMessageIdRef.current) lastMessageIdRef.current = maxId;
      return merged;
    });
    setTimeout(
      () => messagesEndRef.current?.scrollIntoView({ behavior: smoothScroll ? 'smooth' : 'auto' }),
      60
    );
  }, []);

  const pollActiveChat = useCallback(
    async (chatId: number) => {
      if (!token) return;
      const afterId = lastMessageIdRef.current;
      const query = afterId > 0 ? `?afterId=${afterId}` : '';
      try {
        const res = await fetch(`/api/chats/${chatId}/messages${query}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || activeChatIdRef.current !== chatId) return;
        const data = await res.json();
        const incoming: any[] = data.messages || [];
        if (incoming.length > 0 && activeChatIdRef.current === chatId) {
          appendMessages(incoming, true);
          if (incoming.some((m) => m.sender_id !== user?.id)) {
            markRead(chatId);
          }
          fetchChats(false);
        }
      } catch {
        // Ignore
      }
    },
    [token, user?.id, appendMessages, markRead, fetchChats]
  );

  useEffect(() => {
    if (token) {
      fetchChats(false);
      fetchUsers();
    }
  }, [token, fetchChats, fetchUsers]);

  // Socket.IO realtime events
  useEffect(() => {
    if (!socket) return;

    const onNewMessage = (msg: any) => {
      if (msg.sender_id !== user?.id) {
        playNotificationSound();
        if (document.hidden || !selectedChat || msg.chat_id !== selectedChat.id) {
          showBrowserNotification({
            title: `🌿 ${msg.sender_name || 'Эко-культура'}`,
            body: msg.audio_url
              ? '🎙️ Аудиосообщение'
              : msg.image_url
              ? '📷 Фотография'
              : msg.text || 'Новое сообщение',
            onClick: () => {
              window.focus();
            },
          });
        }
      }

      if (selectedChat && msg.chat_id === selectedChat.id) {
        appendMessages([msg], true);
        if (msg.sender_id !== user?.id) {
          markRead(selectedChat.id);
        }
      }
      fetchChats(false);
    };

    const onReactionUpdated = (payload: { reactions: any[]; messageId: number; chatId: number }) => {
      if (selectedChat && payload.chatId === selectedChat.id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m))
        );
      }
    };

    const onCallUpdated = (call: any) => {
      if (call.receiver_id === user?.id && call.status === 'ringing') {
        setActiveCall({
          id: call.id,
          chatId: call.chat_id,
          chatName: call.caller_name || 'Собеседник',
          chatAvatar: call.caller_avatar,
          callType: call.call_type,
          isIncoming: true,
          callerName: call.caller_name,
          callerAvatar: call.caller_avatar,
        });
      } else if (activeCall?.id === call.id && ['ended', 'declined', 'missed'].includes(call.status)) {
        setActiveCall(null);
      }
    };

    socket.on('new_message', onNewMessage);
    socket.on('reaction_updated', onReactionUpdated);
    socket.on('call_updated', onCallUpdated);

    return () => {
      socket.off('new_message', onNewMessage);
      socket.off('reaction_updated', onReactionUpdated);
      socket.off('call_updated', onCallUpdated);
    };
  }, [socket, selectedChat, user?.id, activeCall?.id, appendMessages, markRead, showNotification, fetchChats]);

  // Polling timers
  useEffect(() => {
    if (realtime !== 'polling' || !token) return;

    const chatsTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchChats(true);
      }
    }, CHAT_LIST_POLL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchChats(true);
        if (activeChatIdRef.current) {
          pollActiveChat(activeChatIdRef.current);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(chatsTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [realtime, token, fetchChats, pollActiveChat]);

  useEffect(() => {
    if (realtime !== 'polling' || !token || !selectedChat?.id) return;
    const chatId = selectedChat.id;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollActiveChat(chatId);
      }
    }, ACTIVE_CHAT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [realtime, token, selectedChat?.id, pollActiveChat]);

  const openChat = async (chat: any) => {
    setSelectedChat(chat);
    activeChatIdRef.current = chat.id;
    lastMessageIdRef.current = 0;
    setShowUsers(false);
    setSearch('');
    setSendError('');
    setReplyingTo(null);
    setIsRecordingAudio(false);
    setMessages([]);

    try {
      const res = await fetch(`/api/chats/${chat.id}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (activeChatIdRef.current !== chat.id) return;
      const list: any[] = data.messages || [];
      setMessages(list);
      lastMessageIdRef.current = list.length > 0 ? list[list.length - 1].id : 0;
      setTimeout(() => messagesEndRef.current?.scrollIntoView(), 80);
      socket?.emit('join_chat', chat.id);
      markRead(chat.id);
    } catch {
      // Ignore
    }
  };

  const createDirectChat = async (otherUser: any) => {
    const res = await fetch('/api/chats', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ type: 'direct', participantIds: [otherUser.id] }),
    });
    const data = await res.json();
    if (!data.chatId) return;
    fetchChats(false);
    openChat({
      id: data.chatId,
      type: 'direct',
      name: otherUser.name,
      avatar: otherUser.avatar,
      other_user_id: otherUser.id,
      other_user_status_emoji: otherUser.status_emoji,
      other_user_status_text: otherUser.status_text,
      unread: 0,
    });
  };

  const createGroupChat = async () => {
    if (selectedUsers.length === 0 || !groupName.trim()) return;
    const name = groupName.trim();
    const res = await fetch('/api/chats', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ type: 'group', participantIds: selectedUsers, name }),
    });
    const data = await res.json();
    if (!data.chatId) return;
    fetchChats(false);
    setGroupName('');
    setSelectedUsers([]);
    setShowUsers(false);
    openChat({ id: data.chatId, type: 'group', name, unread: 0 });
  };

  // Send message (text, image, audio, reply, E2EE)
  const sendMessage = async (e?: React.FormEvent, customAudioBlob?: Blob, audioDurationSec?: number) => {
    if (e) e.preventDefault();
    if (!selectedChat || (!text.trim() && !imageFile && !customAudioBlob) || sending) return;

    const currentChatId = selectedChat.id;
    const rawText = text.trim();
    const pendingImage = imageFile;
    const pendingReplyId = replyingTo?.id;

    setText('');
    setImageFile(null);
    setReplyingTo(null);
    setIsRecordingAudio(false);
    setSendError('');
    setSending(true);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    try {
      const formData = new FormData();

      // Handle E2EE encryption if enabled for this chat
      let payloadText = rawText;
      let isEncrypted = false;

      if (rawText && isE2EEActive) {
        const key = getStoredChatKey(currentChatId);
        payloadText = await encryptMessage(rawText, key);
        isEncrypted = true;
        formData.append('is_encrypted', 'true');
        formData.append('encryption_meta', 'aes-gcm-256');
      }

      if (payloadText) formData.append('text', payloadText);
      if (pendingReplyId) formData.append('reply_to_id', String(pendingReplyId));

      if (pendingImage) {
        const prepared = await compressImage(pendingImage, {
          maxDimension: 1920,
          maxBytes: 4 * 1024 * 1024,
        });
        formData.append('image', prepared);
      }

      if (customAudioBlob) {
        formData.append('audio', customAudioBlob, 'voice-message.webm');
        if (audioDurationSec) {
          formData.append('audio_duration', String(audioDurationSec));
        }
      }

      const res = await fetch(`/api/chats/${currentChatId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setSendError(data.error || 'Не удалось отправить сообщение');
        if (rawText) setText(rawText);
        if (pendingImage) setImageFile(pendingImage);
      } else if (data.message && activeChatIdRef.current === currentChatId) {
        appendMessages([data.message], true);
        fetchChats(false);
      }
    } catch {
      setSendError('Ошибка сети при отправке сообщения');
      if (rawText) setText(rawText);
      if (pendingImage) setImageFile(pendingImage);
    } finally {
      setSending(false);
    }
  };

  // Reactions toggle
  const handleToggleReaction = async (messageId: number, emoji: string) => {
    if (!selectedChat || !token) return;
    setActiveReactionMenuMsgId(null);

    // Optimistic UI update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const currentReactions: any[] = m.reactions ? [...m.reactions] : [];
        const existingGroup = currentReactions.find((r) => r.emoji === emoji);
        const hasReacted = existingGroup?.users?.some((u: any) => u.id === user?.id);

        let updatedGroups: any[];
        if (existingGroup) {
          if (hasReacted) {
            const nextUsers = existingGroup.users.filter((u: any) => u.id !== user?.id);
            if (nextUsers.length === 0) {
              updatedGroups = currentReactions.filter((r) => r.emoji !== emoji);
            } else {
              updatedGroups = currentReactions.map((r) =>
                r.emoji === emoji ? { ...r, count: nextUsers.length, users: nextUsers } : r
              );
            }
          } else {
            const nextUsers = [...existingGroup.users, { id: user?.id, name: user?.name }];
            updatedGroups = currentReactions.map((r) =>
              r.emoji === emoji ? { ...r, count: nextUsers.length, users: nextUsers } : r
            );
          }
        } else {
          updatedGroups = [
            ...currentReactions,
            { emoji, count: 1, users: [{ id: user?.id, name: user?.name }] },
          ];
        }
        return { ...m, reactions: updatedGroups };
      })
    );

    try {
      const res = await fetch(`/api/chats/${selectedChat.id}/messages/${messageId}/reactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ emoji }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m))
        );
      }
    } catch {
      // Ignore
    }
  };

  // Start Call (Audio / Video)
  const handleStartCall = async (type: 'audio' | 'video') => {
    if (!selectedChat || !token) return;

    setActiveCall({
      chatId: selectedChat.id,
      chatName: selectedChat.name || 'Чат',
      chatAvatar: selectedChat.avatar,
      callType: type,
      isIncoming: false,
      receiverId: selectedChat.other_user_id,
    });

    try {
      const res = await fetch(`/api/chats/${selectedChat.id}/calls`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          call_type: type,
          receiver_id: selectedChat.other_user_id,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.call) {
          setActiveCall((prev) => (prev ? { ...prev, id: data.call.id } : null));
        }
      }
    } catch {
      // Ignore
    }
  };

  const handleEndCall = async () => {
    if (activeCall?.id && token) {
      fetch(`/api/calls/${activeCall.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'ended' }),
      }).catch(() => {});
    }
    setActiveCall(null);
  };

  const handleAcceptCall = async () => {
    if (activeCall?.id && token) {
      fetch(`/api/calls/${activeCall.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'accepted' }),
      }).catch(() => {});
    }
  };

  const scrollToMessage = (msgId: number) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('bg-amber-100/70', 'transition-colors', 'duration-500');
      setTimeout(() => {
        el.classList.remove('bg-amber-100/70');
      }, 1500);
    }
  };

  const formatTime = (dateStr?: string | null) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const today = new Date();
    const isToday = d.toDateString() === today.toDateString();
    if (isToday) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
  };

  const lastMessagePreview = (c: any) => {
    if (c.last_message_audio) return '🎙️ Аудиосообщение';
    if (c.last_message_image) {
      return c.last_message ? `📷 ${c.last_message}` : '📷 Фотография';
    }
    if (!c.last_message) return 'Нет сообщений';
    if (isEncryptedPayload(c.last_message)) {
      const decrypted = decryptedPreviews.get(c.id);
      return decrypted ? `🔒 ${decrypted}` : '🔒 Зашифрованное сообщение';
    }
    return c.last_message;
  };

  const q = search.trim().toLowerCase();
  const filteredChats = q
    ? chats.filter((c: any) => (c.name || '').toLowerCase().includes(q))
    : chats;
  const filteredUsers = q
    ? allUsers.filter((u: any) => u.name.toLowerCase().includes(q))
    : allUsers;
  const searching = q.length > 0;

  return (
    <div className="h-full w-full flex flex-col md:flex-row bg-[#f0f2f5] font-sans overflow-hidden text-[#414141]">
      {/* Active Call Modal Overlay */}
      {activeCall && (
        <CallModal
          call={activeCall}
          onEndCall={handleEndCall}
          onAcceptCall={handleAcceptCall}
          socket={socket}
          currentUserId={user?.id}
        />
      )}

      {/* User Status Modal */}
      {showStatusModal && (
        <StatusPickerModal
          currentEmoji={user?.status_emoji}
          currentText={user?.status_text}
          onSave={async (emoji, text) => {
            await setUserStatus(emoji, text);
          }}
          onClose={() => setShowStatusModal(false)}
        />
      )}

      {/* E2EE Security Modal */}
      {showE2EEModal && selectedChat && (
        <E2EEVerificationModal
          chatId={selectedChat.id}
          chatName={selectedChat.name || 'Чат'}
          onClose={() => setShowE2EEModal(false)}
          onSettingsChange={(enabled) => {
            setIsE2EEActive(enabled);
            setChatE2EEEnabled(selectedChat.id, enabled);
          }}
        />
      )}

      {/* Notification & PWA Settings Modal */}
      {showNotificationModal && (
        <NotificationSettingsModal
          onClose={() => setShowNotificationModal(false)}
          deferredPrompt={deferredPrompt}
          onInstallApp={handleInstallApp}
        />
      )}

      {/* Group & Chat Info / Management Modal */}
      {showGroupSettingsModal && selectedChat && (
        <GroupSettingsModal
          chatId={selectedChat.id}
          currentUserId={user?.id || 0}
          token={token}
          onClose={() => setShowGroupSettingsModal(false)}
          onGroupUpdated={(updated) => {
            setSelectedChat((prev: any) => ({
              ...prev,
              name: updated.name,
              avatar: updated.avatar,
              description: updated.description,
            }));
            setChats((prev) =>
              prev.map((c) =>
                c.id === updated.id
                  ? {
                      ...c,
                      name: updated.name,
                      avatar: updated.avatar,
                      description: updated.description,
                    }
                  : c
              )
            );
          }}
          onGroupDeleted={(deletedChatId) => {
            setSelectedChat(null);
            setChats((prev) => prev.filter((c) => c.id !== deletedChatId));
            fetchChats(false);
          }}
          onGroupLeft={(leftChatId) => {
            setSelectedChat(null);
            setChats((prev) => prev.filter((c) => c.id !== leftChatId));
            fetchChats(false);
          }}
        />
      )}

      {/* Sidebar */}
      <div
        className={`w-full md:w-1/3 max-w-[420px] h-full bg-white border-r border-[#d1d7db] flex flex-col ${
          selectedChat ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Sidebar Header */}
        <div className="h-[68px] bg-[#f0f2f5] px-4 py-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/profile"
              className="relative cursor-pointer hover:opacity-90 transition-opacity shrink-0"
              title="Настройки профиля"
            >
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.name}
                  className="w-11 h-11 rounded-full object-cover shadow-xs"
                />
              ) : (
                <UserCircle size={44} className="text-[#54656f]" />
              )}
              {user?.status_emoji && (
                <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-xs">
                  {user.status_emoji}
                </div>
              )}
            </Link>

            <div className="min-w-0 cursor-pointer" onClick={() => setShowStatusModal(true)}>
              <span className="font-semibold text-[#111b21] truncate block text-sm leading-tight">
                {user?.name}
              </span>
              <button
                type="button"
                className="flex items-center gap-1 text-[11px] text-[#008069] hover:underline truncate mt-0.5 text-left"
                title="Нажмите, чтобы изменить статус"
              >
                <Sparkles size={11} />
                <span className="truncate">
                  {user?.status_text
                    ? `${user.status_emoji || '🌿'} ${user.status_text}`
                    : 'Установить статус'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 text-[#54656f] shrink-0">
            <button
              onClick={() => setShowNotificationModal(true)}
              title="Уведомления и PWA"
              className="hover:bg-[#d9dbdf] rounded-full p-2 transition text-emerald-700"
            >
              <Bell size={20} />
            </button>
            <button
              onClick={() => setShowStatusModal(true)}
              title="Статус"
              className="hover:bg-[#d9dbdf] rounded-full p-2 transition text-emerald-700"
            >
              <Smile size={20} />
            </button>
            <button
              onClick={() => {
                const next = !showUsers;
                setShowUsers(next);
                if (next) fetchUsers();
              }}
              title="Новый чат / группа"
              className={`hover:bg-[#d9dbdf] rounded-full p-2 transition ${
                showUsers ? 'bg-[#d9dbdf]' : ''
              }`}
            >
              <Users size={20} />
            </button>
            <button
              onClick={logout}
              title="Выйти"
              className="hover:bg-[#d9dbdf] rounded-full p-2 transition"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="p-2.5 bg-white shrink-0">
          <div className="bg-[#f0f2f5] rounded-xl flex items-center px-3 py-2 gap-2 border border-transparent focus-within:border-emerald-500 transition">
            <Search className="text-[#54656f] shrink-0" size={18} />
            <input
              type="text"
              placeholder="Поиск чатов и людей..."
              value={search}
              onChange={(e) => {
                if (!search && e.target.value.trim()) fetchUsers();
                setSearch(e.target.value);
              }}
              className="bg-transparent border-none outline-none text-sm w-full text-[#111b21]"
            />
            {searching && (
              <button
                onClick={() => setSearch('')}
                className="text-[#54656f] text-xs hover:text-[#111b21] shrink-0"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* PWA Install Banner */}
        {canInstallPwa && !dismissInstallBanner && (
          <div className="mx-2.5 mb-2 p-3 bg-linear-to-r from-emerald-700 to-[#00a884] rounded-xl text-white shadow-xs flex items-center justify-between gap-2 text-xs shrink-0 animate-in fade-in">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                <Smartphone size={18} />
              </div>
              <div className="min-w-0">
                <div className="font-bold truncate">Приложение «Эко-культура»</div>
                <div className="text-emerald-100 text-[11px] truncate">
                  Установите на домашний экран
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleInstallApp}
                className="px-2.5 py-1 bg-white text-emerald-900 rounded-lg font-bold text-[11px] hover:bg-emerald-50 transition shadow-2xs"
              >
                Установить
              </button>
              <button
                type="button"
                onClick={() => setDismissInstallBanner(true)}
                className="p-1 hover:bg-white/20 rounded-lg text-white transition"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* List Areas */}
        <div className="flex-1 overflow-y-auto">
          {showUsers && !searching ? (
            <div className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700">Новая группа</h3>
                <button
                  onClick={() => setShowUsers(false)}
                  className="text-xs text-[#00a884] font-medium"
                >
                  Закрыть
                </button>
              </div>
              <div className="mb-4">
                <input
                  type="text"
                  placeholder="Название группы"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 mb-2 text-sm focus:ring-2 focus:ring-[#00a884] outline-none"
                />
                <button
                  onClick={createGroupChat}
                  disabled={!groupName.trim() || selectedUsers.length === 0}
                  className="w-full bg-[#00a884] hover:bg-[#008069] text-white rounded-xl py-2 text-sm font-medium disabled:opacity-50 transition shadow-xs"
                >
                  Создать группу ({selectedUsers.length} уч.)
                </button>
              </div>

              <h3 className="text-sm font-semibold text-gray-700 mb-2">Добавить участников</h3>
              {allUsers.length === 0 && (
                <p className="text-sm text-gray-400">Пока нет других пользователей</p>
              )}
              {allUsers.map((u: any) => (
                <div
                  key={u.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-gray-50 cursor-pointer border-b border-gray-100"
                >
                  <input
                    type="checkbox"
                    checked={selectedUsers.includes(u.id)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedUsers((prev) => [...prev, u.id]);
                      else setSelectedUsers((prev) => prev.filter((id) => id !== u.id));
                    }}
                    className="w-4 h-4 text-emerald-600 accent-emerald-600 rounded"
                  />
                  <div
                    onClick={() => createDirectChat(u)}
                    className="flex items-center gap-3 flex-1 min-w-0"
                  >
                    <div className="relative shrink-0">
                      {u.avatar ? (
                        <img
                          src={u.avatar}
                          alt={u.name}
                          className="w-10 h-10 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                          <UserCircle className="text-gray-400" size={24} />
                        </div>
                      )}
                      {u.status_emoji && (
                        <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-[10px]">
                          {u.status_emoji}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-[#111b21] truncate flex items-center gap-1.5">
                        <span>{u.name}</span>
                        {u.status_text && (
                          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-50 text-emerald-700 font-normal">
                            {u.status_emoji} {u.status_text}
                          </span>
                        )}
                      </div>
                      {u.bio && <div className="text-xs text-gray-500 truncate">{u.bio}</div>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div>
              {searching && (
                <div className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Чаты
                </div>
              )}
              {filteredChats.length === 0 && (
                <p className="text-sm text-gray-400 px-4 py-3">
                  {searching ? 'Ничего не найдено' : 'Чатов пока нет'}
                </p>
              )}
              {filteredChats.map((c: any) => (
                <div
                  key={c.id}
                  onClick={() => openChat(c)}
                  className={`flex items-center p-3 cursor-pointer hover:bg-[#f5f6f6] transition-colors border-b border-gray-100/60 ${
                    selectedChat?.id === c.id ? 'bg-[#f0f2f5]' : 'bg-white'
                  }`}
                >
                  <div className="relative mr-3 shrink-0">
                    {c.avatar ? (
                      <img
                        src={c.avatar}
                        alt={c.name || 'Чат'}
                        className="w-12 h-12 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-12 h-12 bg-emerald-600 text-white rounded-full flex items-center justify-center text-lg font-bold shadow-xs">
                        {(c.name || 'Г')[0].toUpperCase()}
                      </div>
                    )}
                    {c.other_user_status_emoji && (
                      <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-xs">
                        {c.other_user_status_emoji}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-baseline mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-semibold text-sm text-[#111b21] truncate">
                          {c.name || 'Группа'}
                        </h3>
                        {c.other_user_status_text && (
                          <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded-full truncate shrink-0">
                            {c.other_user_status_emoji} {c.other_user_status_text}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#667781] shrink-0 ml-2">
                        {formatTime(c.last_message_time)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#667781] truncate flex-1">
                        {lastMessagePreview(c)}
                      </p>
                      {c.unread > 0 && (
                        <div className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#00a884] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {c.unread > 99 ? '99+' : c.unread}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {searching && (
                <>
                  <div className="px-4 pt-4 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    Контакты — нажмите для чата
                  </div>
                  {filteredUsers.length === 0 && (
                    <p className="text-sm text-gray-400 px-4 py-2">
                      Среди сотрудников не найдено
                    </p>
                  )}
                  {filteredUsers.map((u: any) => (
                    <div
                      key={u.id}
                      onClick={() => createDirectChat(u)}
                      className="flex items-center gap-3 p-3 cursor-pointer hover:bg-[#f5f6f6] bg-white border-b border-gray-100"
                    >
                      <div className="relative shrink-0">
                        {u.avatar ? (
                          <img
                            src={u.avatar}
                            alt={u.name}
                            className="w-11 h-11 rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-11 h-11 bg-gray-200 rounded-full flex items-center justify-center">
                            <UserCircle className="text-gray-400" size={26} />
                          </div>
                        )}
                        {u.status_emoji && (
                          <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-[10px]">
                            {u.status_emoji}
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm text-[#111b21] truncate flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {u.status_text && (
                            <span className="text-[11px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded-full truncate">
                              {u.status_emoji} {u.status_text}
                            </span>
                          )}
                        </div>
                        {u.bio && <div className="text-xs text-gray-500 truncate">{u.bio}</div>}
                      </div>
                    </div>
                  ))}
                </>
              )}

              {!searching && chats.length === 0 && (
                <div className="flex flex-col items-center justify-center px-8 py-12 text-center">
                  <MessageCircle size={48} className="text-gray-300 mb-4" />
                  <p className="text-sm text-gray-500 mb-4">Здесь появятся ваши диалоги.</p>
                  <button
                    onClick={() => {
                      setShowUsers(true);
                      fetchUsers();
                    }}
                    className="bg-[#00a884] text-white text-sm font-medium rounded-xl px-4 py-2 hover:bg-[#008069] transition shadow-xs"
                  >
                    Начать первый диалог
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      {selectedChat ? (
        <div className="flex-1 h-full flex flex-col bg-[#efeae2] relative min-w-0">
          {/* Header */}
          <div className="h-[68px] bg-[#f0f2f5] flex items-center justify-between px-4 py-2 border-l border-[#d1d7db] z-10 w-full shadow-xs shrink-0">
            <div
              className={`flex items-center gap-3 min-w-0 ${
                selectedChat.type === 'group'
                  ? 'cursor-pointer hover:opacity-85 transition-opacity'
                  : ''
              }`}
              onClick={() => {
                if (selectedChat.type === 'group') {
                  setShowGroupSettingsModal(true);
                }
              }}
              title={
                selectedChat.type === 'group' ? 'Нажмите для просмотра и управления группой' : ''
              }
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedChat(null);
                }}
                className="md:hidden p-1 text-[#54656f]"
              >
                <ArrowLeft size={22} />
              </button>
              <div className="relative shrink-0">
                {selectedChat.avatar ? (
                  <img
                    src={selectedChat.avatar}
                    alt={selectedChat.name || 'Чат'}
                    className="w-11 h-11 rounded-full object-cover shadow-xs"
                  />
                ) : (
                  <div className="w-11 h-11 bg-emerald-600 text-white rounded-full flex items-center justify-center font-bold text-lg shadow-xs">
                    {(selectedChat.name || 'Г')[0].toUpperCase()}
                  </div>
                )}
                {selectedChat.other_user_status_emoji && (
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white shadow-xs border border-emerald-400 flex items-center justify-center text-[10px]">
                    {selectedChat.other_user_status_emoji}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-sm text-[#111b21] truncate">
                    {selectedChat.name || 'Группа'}
                  </h2>
                  {isE2EEActive && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowE2EEModal(true);
                      }}
                      className="inline-flex items-center gap-0.5 text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.2 rounded-full cursor-pointer hover:bg-emerald-200 transition"
                      title="Сквозное шифрование включено"
                    >
                      <Lock size={10} /> E2EE
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#667781] truncate flex items-center gap-1.5">
                  {selectedChat.other_user_status_text ? (
                    <span className="text-emerald-700 font-medium truncate">
                      {selectedChat.other_user_status_emoji} {selectedChat.other_user_status_text}
                    </span>
                  ) : (
                    <span className="truncate">
                      {selectedChat.type === 'group'
                        ? selectedChat.description || 'Групповой чат • нажмите для деталей'
                        : 'Личный чат'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Actions: Info, Audio Call, Video Call, E2EE Modal */}
            <div className="flex items-center gap-1 text-[#54656f] shrink-0">
              <button
                type="button"
                onClick={() => setShowGroupSettingsModal(true)}
                title={
                  selectedChat.type === 'group'
                    ? 'Управление группой и участники'
                    : 'Информация о собеседнике'
                }
                className="p-2 hover:bg-[#d9dbdf] rounded-full transition text-[#008069]"
              >
                <Info size={20} />
              </button>
              <button
                type="button"
                onClick={() => handleStartCall('audio')}
                title="Аудиозвонок"
                className="p-2 hover:bg-[#d9dbdf] rounded-full transition text-[#008069]"
              >
                <Phone size={20} />
              </button>
              <button
                type="button"
                onClick={() => handleStartCall('video')}
                title="Видеозвонок"
                className="p-2 hover:bg-[#d9dbdf] rounded-full transition text-[#008069]"
              >
                <Video size={20} />
              </button>
              <button
                type="button"
                onClick={() => setShowE2EEModal(true)}
                title="Сквозное шифрование (E2EE)"
                className={`p-2 rounded-full transition ${
                  isE2EEActive
                    ? 'text-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                    : 'text-gray-500 hover:bg-[#d9dbdf]'
                }`}
              >
                <ShieldCheck size={20} />
              </button>
            </div>
          </div>

          {/* Messages Container */}
          <div
            className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-3 relative w-full"
            onClick={() => setActiveReactionMenuMsgId(null)}
          >
            {messages.map((m: any, i: number) => {
              const isSelf = m.sender_id === user?.id;
              const displayText = decryptedTexts.get(m.id) ?? m.text;
              const isEncrypted = m.is_encrypted || isEncryptedPayload(m.text);

              return (
                <div
                  key={m.id || i}
                  id={`msg-${m.id}`}
                  className={`flex flex-col group relative ${isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] md:max-w-[70%] rounded-2xl p-2.5 shadow-xs relative transition-all ${
                      isSelf
                        ? 'bg-[#d9fdd3] text-[#111b21] rounded-tr-xs'
                        : 'bg-white text-[#111b21] rounded-tl-xs'
                    }`}
                  >
                    {/* Quoted / Reply Preview */}
                    {m.reply_to && (
                      <div
                        onClick={() => scrollToMessage(m.reply_to.id)}
                        className={`mb-2 p-2 rounded-lg border-l-4 text-xs cursor-pointer select-none transition ${
                          isSelf
                            ? 'bg-[#c5f2c0]/80 border-emerald-600 hover:bg-[#b2e8ad]'
                            : 'bg-gray-100 border-emerald-500 hover:bg-gray-200'
                        }`}
                      >
                        <div className="font-semibold text-emerald-900 truncate">
                          {m.reply_to.sender_name}
                        </div>
                        <div className="text-gray-600 truncate mt-0.5">
                          {m.reply_to.audio_url
                            ? '🎙️ Аудиосообщение'
                            : m.reply_to.image_url
                            ? '📷 Фотография'
                            : m.reply_to.text || 'Сообщение'}
                        </div>
                      </div>
                    )}

                    {!isSelf && selectedChat.type === 'group' && (
                      <div className="text-[11px] font-bold text-[#e67e22] mb-1 px-0.5">
                        {m.sender_name}
                      </div>
                    )}

                    {/* Image Attachment */}
                    {m.image_url && (
                      <img
                        src={m.image_url}
                        alt="Фотография"
                        className="rounded-xl max-w-full mb-1 object-cover shadow-xs"
                        style={{ maxHeight: '320px' }}
                      />
                    )}

                    {/* Audio Message */}
                    {m.audio_url && (
                      <AudioPlayer
                        src={m.audio_url}
                        duration={m.audio_duration}
                        isSelf={isSelf}
                      />
                    )}

                    {/* Text Message with E2EE Badge */}
                    {displayText && (
                      <div className="text-sm break-words whitespace-pre-wrap leading-relaxed px-0.5">
                        {displayText}
                      </div>
                    )}

                    {/* Bottom Metadata: Time, Status, E2EE Indicator */}
                    <div className="flex items-center justify-end gap-1 text-[10px] text-[#667781] mt-1 select-none">
                      {isEncrypted && (
                        <span title="Сквозное шифрование подтверждено" className="text-emerald-700">
                          <Lock size={11} />
                        </span>
                      )}
                      <span>{formatTime(m.created_at)}</span>
                      {isSelf && <CheckCheck size={14} className="text-[#53bdeb] ml-0.5" />}
                    </div>

                    {/* Reactions Display */}
                    {m.reactions && m.reactions.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5 pt-1 border-t border-black/5">
                        {m.reactions.map((r: any) => {
                          const hasReacted = r.users?.some((u: any) => u.id === user?.id);
                          const userNames = r.users?.map((u: any) => u.name).join(', ');
                          return (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleReaction(m.id, r.emoji);
                              }}
                              title={userNames ? `Поставили: ${userNames}` : ''}
                              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs transition border shadow-2xs ${
                                hasReacted
                                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900 font-bold scale-105'
                                  : 'bg-white/80 border-gray-200 text-gray-700 hover:bg-white'
                              }`}
                            >
                              <span>{r.emoji}</span>
                              <span className="text-[11px]">{r.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Hover Quick Action Buttons */}
                    <div
                      className={`absolute top-1 ${
                        isSelf ? '-left-16' : '-right-16'
                      } hidden group-hover:flex items-center gap-0.5 bg-white shadow-md border border-gray-200 rounded-full px-1.5 py-0.5 z-20`}
                    >
                      {/* React Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveReactionMenuMsgId(
                            activeReactionMenuMsgId === m.id ? null : m.id
                          );
                        }}
                        title="Поставить реакцию"
                        className="p-1 hover:bg-gray-100 rounded-full text-gray-600 transition"
                      >
                        <Smile size={15} />
                      </button>

                      {/* Reply Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReplyingTo({
                            id: m.id,
                            text: displayText,
                            image_url: m.image_url,
                            audio_url: m.audio_url,
                            sender_name: m.sender_name,
                          });
                          textareaRef.current?.focus();
                        }}
                        title="Ответить"
                        className="p-1 hover:bg-gray-100 rounded-full text-gray-600 transition"
                      >
                        <Reply size={15} />
                      </button>
                    </div>

                    {/* Quick Reactions Bar Popover */}
                    {activeReactionMenuMsgId === m.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute -top-10 ${
                          isSelf ? 'right-0' : 'left-0'
                        } flex items-center gap-1 bg-white p-1.5 rounded-full shadow-xl border border-gray-200 z-30 animate-in fade-in zoom-in-90 duration-100`}
                      >
                        {POPULAR_REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => handleToggleReaction(m.id, emoji)}
                            className="w-7 h-7 rounded-full text-base flex items-center justify-center hover:scale-125 hover:bg-gray-100 transition transform"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="bg-[#f0f2f5] p-3 shrink-0 w-full z-10 flex flex-col gap-2 relative border-l border-[#d1d7db]">
            {sendError && (
              <div className="bg-red-50 text-red-600 text-xs px-3 py-1.5 rounded-lg flex items-center justify-between">
                <span>{sendError}</span>
                <button type="button" onClick={() => setSendError('')} className="ml-2 font-medium">
                  ✕
                </button>
              </div>
            )}

            {/* Replying Banner */}
            {replyingTo && (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl shadow-xs border-l-4 border-[#00a884]">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#008069] flex items-center gap-1">
                    <Reply size={12} /> Ответ пользователю {replyingTo.sender_name}
                  </div>
                  <div className="text-xs text-gray-500 truncate mt-0.5">
                    {replyingTo.audio_url
                      ? '🎙️ Аудиосообщение'
                      : replyingTo.image_url
                      ? '📷 Фотография'
                      : replyingTo.text}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="p-1 text-gray-400 hover:text-gray-700 rounded-full"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Selected Image Preview */}
            {imageFile && (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl shadow-xs border border-gray-200">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon size={18} className="text-[#008069] shrink-0" />
                  <span className="text-xs font-medium truncate text-gray-700">
                    {imageFile.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setImageFile(null)}
                  className="text-red-500 hover:text-red-700 text-xs font-semibold"
                >
                  Удалить
                </button>
              </div>
            )}

            {/* Voice Audio Recording Bar or Standard Text Input Bar */}
            {isRecordingAudio ? (
              <AudioRecorder
                onRecorded={(blob, duration) => {
                  sendMessage(undefined, blob, duration);
                }}
                onCancel={() => setIsRecordingAudio(false)}
              />
            ) : (
              <form onSubmit={sendMessage} className="flex gap-2 items-end w-full">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Прикрепить изображение"
                  className="p-2 text-[#54656f] hover:bg-[#d9dbdf] rounded-full transition shrink-0"
                >
                  <ImageIcon size={22} />
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0)
                      setImageFile(e.target.files[0]);
                    e.target.value = '';
                  }}
                />

                <div className="flex-1 bg-white rounded-2xl px-3 py-2 flex items-center min-h-[44px] shadow-xs">
                  <textarea
                    ref={textareaRef}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      const el = e.target;
                      el.style.height = 'auto';
                      el.style.height = Math.min(el.scrollHeight, 128) + 'px';
                    }}
                    placeholder={
                      isE2EEActive
                        ? '🔒 Зашифрованное сообщение...'
                        : 'Введите сообщение'
                    }
                    className="w-full resize-none outline-none max-h-32 text-sm pt-1"
                    rows={1}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                  />
                </div>

                {/* If text or image present -> Send Button; else Microphone Button */}
                {text.trim() || imageFile ? (
                  <button
                    type="submit"
                    disabled={sending}
                    title="Отправить"
                    className="p-2.5 rounded-full flex items-center justify-center shrink-0 bg-[#00a884] hover:bg-[#008069] text-white transition shadow-sm disabled:opacity-50"
                  >
                    <Send size={20} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsRecordingAudio(true)}
                    title="Записать аудиосообщение"
                    className="p-2.5 text-[#54656f] hover:text-[#008069] hover:bg-[#d9dbdf] rounded-full transition shrink-0"
                  >
                    <Mic size={22} />
                  </button>
                )}
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="hidden md:flex flex-1 items-center justify-center bg-[#f0f2f5] flex-col text-center px-10">
          <Sun size={110} className="text-emerald-300/80 mb-6" />
          <h1 className="text-3xl font-light text-gray-800 mb-3">Эко-культура</h1>
          <p className="text-gray-500 max-w-md text-sm leading-relaxed mb-6">
            Корпоративный защищенный мессенджер: аудиосообщения, голосовые и видеозвонки,
            статусы сотрудников и сквозное шифрование переписки.
          </p>
          <div className="flex flex-wrap gap-2 justify-center max-w-md">
            <span className="px-3 py-1 rounded-full bg-white shadow-2xs text-xs text-emerald-800 font-medium">
              🌿 Статусы
            </span>
            <span className="px-3 py-1 rounded-full bg-white shadow-2xs text-xs text-emerald-800 font-medium">
              🎙️ Аудиосообщения
            </span>
            <span className="px-3 py-1 rounded-full bg-white shadow-2xs text-xs text-emerald-800 font-medium">
              📞 Звонки WebRTC
            </span>
            <span className="px-3 py-1 rounded-full bg-white shadow-2xs text-xs text-emerald-800 font-medium">
              🔒 E2EE шифрование
            </span>
            <span className="px-3 py-1 rounded-full bg-white shadow-2xs text-xs text-emerald-800 font-medium">
              👍 Реакции &amp; Ответы
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
