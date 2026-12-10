import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AppError,
  CallRecord,
  ChatDetails,
  ChatParticipant,
  ChatSummary,
  CreateMessageData,
  HealthReport,
  MessageReactionGroup,
  MessageRecord,
  PublicUser,
  QuotedMessage,
  StorageAdapter,
  StoredUser,
  UploadInput,
} from './types.js';

interface DemoChat {
  id: number;
  type: 'direct' | 'group';
  name: string | null;
  avatar: string | null;
  description?: string | null;
  owner_id?: number | null;
  created_at: string;
}

interface DemoParticipant {
  chat_id: number;
  user_id: number;
  role: 'admin' | 'member';
  last_read_at: string | null;
}

interface DemoReaction {
  id: number;
  message_id: number;
  user_id: number;
  emoji: string;
  created_at: string;
}

interface DemoMessage {
  id: number;
  chat_id: number;
  sender_id: number;
  text: string | null;
  image_url: string | null;
  audio_url?: string | null;
  audio_duration?: number | null;
  reply_to_id?: number | null;
  is_encrypted?: boolean;
  encryption_meta?: string | null;
  created_at: string;
}

interface DemoCall {
  id: number;
  chat_id: number;
  caller_id: number;
  receiver_id: number | null;
  call_type: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'ended' | 'declined' | 'missed';
  signal_data?: string | null;
  created_at: string;
  ended_at?: string | null;
}

interface DemoState {
  nextUserId: number;
  nextChatId: number;
  nextMessageId: number;
  nextReactionId: number;
  nextCallId: number;
  users: StoredUser[];
  chats: DemoChat[];
  participants: DemoParticipant[];
  messages: DemoMessage[];
  reactions: DemoReaction[];
  calls: DemoCall[];
}

function emptyState(): DemoState {
  return {
    nextUserId: 1,
    nextChatId: 1,
    nextMessageId: 1,
    nextReactionId: 1,
    nextCallId: 1,
    users: [],
    chats: [],
    participants: [],
    messages: [],
    reactions: [],
    calls: [],
  };
}

export function createDemoStore(customFilePath?: string): StorageAdapter {
  const filePath = customFilePath || path.join(os.tmpdir(), 'eco_culture_demo_state.json');
  let memoryState: DemoState = emptyState();

  const load = (): DemoState => {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && Array.isArray(parsed.users)) {
          memoryState = {
            ...emptyState(),
            ...parsed,
          };
          return memoryState;
        }
      }
    } catch {
      // Fall back to in-memory state
    }
    return memoryState;
  };

  const save = (state: DemoState) => {
    memoryState = state;
    try {
      fs.writeFileSync(filePath, JSON.stringify(state));
    } catch {
      // Keep running in memory
    }
  };

  const toPublicUser = (u: StoredUser): PublicUser => ({
    id: u.id,
    phone: u.phone,
    name: u.name,
    bio: u.bio ?? '',
    avatar: u.avatar ?? null,
    status_emoji: u.status_emoji ?? null,
    status_text: u.status_text ?? null,
    status_updated_at: u.status_updated_at ?? null,
  });

  const now = () => new Date().toISOString();

  return {
    mode: 'demo',

    async checkHealth(): Promise<HealthReport> {
      return {
        ok: true,
        mode: 'demo',
        persistent: false,
        schemaReady: true,
        hint: 'Демо-режим (данные в памяти).',
      };
    },

    async createUser(phone, passwordHash, name) {
      const state = load();
      if (state.users.some((u) => u.phone === phone)) {
        throw new AppError(400, 'Этот номер уже зарегистрирован');
      }
      const newUser: StoredUser = {
        id: state.nextUserId++,
        phone,
        password: passwordHash,
        name,
        bio: '',
        avatar: null,
        status_emoji: null,
        status_text: null,
        status_updated_at: null,
        created_at: now(),
      };
      state.users.push(newUser);
      save(state);
      return toPublicUser(newUser);
    },

    async getUserByPhone(phone) {
      const state = load();
      const user = state.users.find((u) => u.phone === phone);
      return user ? { ...user } : null;
    },

    async getUserById(id) {
      const state = load();
      const user = state.users.find((u) => u.id === id);
      return user ? toPublicUser(user) : null;
    },

    async listOtherUsers(currentUserId) {
      const state = load();
      return state.users
        .filter((u) => u.id !== currentUserId)
        .map(toPublicUser)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async updateUserProfile(userId, { name, bio, avatarUrl, status_emoji, status_text }) {
      const state = load();
      const user = state.users.find((u) => u.id === userId);
      if (!user) throw new AppError(404, 'Пользователь не найден');

      user.name = name;
      user.bio = bio;
      if (avatarUrl !== undefined && avatarUrl !== null) {
        user.avatar = avatarUrl;
      }
      if (status_emoji !== undefined) user.status_emoji = status_emoji;
      if (status_text !== undefined) user.status_text = status_text;
      if (status_emoji !== undefined || status_text !== undefined) {
        user.status_updated_at = status_emoji || status_text ? now() : null;
      }

      save(state);
      return toPublicUser(user);
    },

    async updateUserStatus(userId, { emoji, text }) {
      const state = load();
      const user = state.users.find((u) => u.id === userId);
      if (!user) throw new AppError(404, 'Пользователь не найден');

      user.status_emoji = emoji || null;
      user.status_text = text || null;
      user.status_updated_at = emoji || text ? now() : null;

      save(state);
      return toPublicUser(user);
    },

    async listChatsForUser(userId) {
      const state = load();
      const userParts = state.participants.filter((p) => p.user_id === userId);
      const summaries: ChatSummary[] = [];

      for (const p of userParts) {
        const chat = state.chats.find((c) => c.id === p.chat_id);
        if (!chat) continue;

        const isDirect = chat.type === 'direct';
        let displayName = chat.name;
        let displayAvatar = chat.avatar;
        let otherUserId: number | undefined;
        let otherUserStatusEmoji: string | null = null;
        let otherUserStatusText: string | null = null;

        if (isDirect) {
          const otherPart = state.participants.find(
            (op) => op.chat_id === chat.id && op.user_id !== userId
          );
          if (otherPart) {
            const otherUser = state.users.find((u) => u.id === otherPart.user_id);
            if (otherUser) {
              displayName = otherUser.name;
              displayAvatar = otherUser.avatar ?? null;
              otherUserId = otherUser.id;
              otherUserStatusEmoji = otherUser.status_emoji ?? null;
              otherUserStatusText = otherUser.status_text ?? null;
            }
          }
        }

        const chatMsgs = state.messages.filter((m) => m.chat_id === chat.id);
        const latest = chatMsgs.length > 0 ? chatMsgs[chatMsgs.length - 1] : null;
        const sender = latest ? state.users.find((u) => u.id === latest.sender_id) : null;

        const lastRead = p.last_read_at ? new Date(p.last_read_at).getTime() : 0;
        let unread = 0;
        for (const m of chatMsgs) {
          const msgTime = new Date(m.created_at).getTime();
          if (msgTime > lastRead && m.sender_id !== userId) {
            unread++;
          }
        }

        summaries.push({
          id: chat.id,
          type: chat.type,
          name: displayName || (isDirect ? 'Чат' : 'Группа'),
          avatar: displayAvatar ?? null,
          description: chat.description ?? null,
          other_user_id: otherUserId,
          other_user_status_emoji: otherUserStatusEmoji,
          other_user_status_text: otherUserStatusText,
          created_at: chat.created_at,
          last_message: latest?.text ?? null,
          last_message_image: latest?.image_url ?? null,
          last_message_audio: latest?.audio_url ?? null,
          last_message_time: latest?.created_at ?? chat.created_at,
          last_message_id: latest?.id ?? null,
          last_message_sender_id: latest?.sender_id ?? null,
          last_message_sender_name: sender?.name ?? null,
          unread,
        });
      }

      summaries.sort((a, b) => {
        const timeA = new Date(a.last_message_time || a.created_at).getTime();
        const timeB = new Date(b.last_message_time || b.created_at).getTime();
        return timeB - timeA;
      });

      return summaries;
    },

    async getChatDetails(chatId, userId) {
      const state = load();
      if (!state.participants.some((p) => p.chat_id === chatId && p.user_id === userId)) {
        throw new AppError(403, 'Вы не участник этого чата');
      }

      const chat = state.chats.find((c) => c.id === chatId);
      if (!chat) return null;

      const pList = state.participants.filter((p) => p.chat_id === chatId);
      const participants: ChatParticipant[] = pList
        .map((p) => {
          const u = state.users.find((user) => user.id === p.user_id);
          if (!u) return null;
          const isOwner = Number(chat.owner_id) === Number(u.id);
          return {
            id: u.id,
            name: u.name,
            phone: u.phone,
            avatar: u.avatar ?? null,
            status_emoji: u.status_emoji ?? null,
            status_text: u.status_text ?? null,
            role: isOwner || p.role === 'admin' ? ('admin' as const) : ('member' as const),
          };
        })
        .filter((p): p is ChatParticipant => p !== null);

      return {
        id: chat.id,
        type: chat.type,
        name: chat.name,
        avatar: chat.avatar,
        description: chat.description ?? null,
        owner_id: chat.owner_id ?? null,
        created_at: chat.created_at,
        participants,
      };
    },

    async createDirectChat(userId, otherId) {
      if (userId === otherId) throw new AppError(400, 'Нельзя создать чат с самим собой');
      const state = load();
      const other = state.users.find((u) => u.id === otherId);
      if (!other) throw new AppError(404, 'Собеседник не найден');

      const existingChat = state.chats.find((c) => {
        if (c.type !== 'direct') return false;
        const parts = state.participants.filter((p) => p.chat_id === c.id).map((p) => p.user_id);
        return parts.includes(userId) && parts.includes(otherId);
      });

      if (existingChat) {
        return { chatId: existingChat.id };
      }

      const timestamp = now();
      const newChat: DemoChat = {
        id: state.nextChatId++,
        type: 'direct',
        name: null,
        avatar: null,
        created_at: timestamp,
      };

      state.chats.push(newChat);
      state.participants.push(
        { chat_id: newChat.id, user_id: userId, role: 'admin', last_read_at: timestamp },
        { chat_id: newChat.id, user_id: otherId, role: 'member', last_read_at: null }
      );

      save(state);
      return { chatId: newChat.id };
    },

    async createGroupChat(userId, name, participantIds) {
      const state = load();
      const timestamp = now();
      const newChat: DemoChat = {
        id: state.nextChatId++,
        type: 'group',
        name,
        avatar: null,
        owner_id: userId,
        created_at: timestamp,
      };

      state.chats.push(newChat);
      state.participants.push({
        chat_id: newChat.id,
        user_id: userId,
        role: 'admin',
        last_read_at: timestamp,
      });

      const uniqueOtherIds = Array.from(
        new Set(
          participantIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0 && id !== userId)
        )
      );

      for (const otherId of uniqueOtherIds) {
        if (state.users.some((u) => u.id === otherId)) {
          state.participants.push({
            chat_id: newChat.id,
            user_id: otherId,
            role: 'member',
            last_read_at: null,
          });
        }
      }

      save(state);
      return { chatId: newChat.id };
    },

    async updateGroup(chatId, userId, { name, description, avatarUrl }) {
      const state = load();
      if (!state.participants.some((p) => p.chat_id === chatId && p.user_id === userId)) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const chat = state.chats.find((c) => c.id === chatId);
      if (!chat) throw new AppError(404, 'Группа не найдена');

      if (name !== undefined) chat.name = name.trim();
      if (description !== undefined) chat.description = description.trim();
      if (avatarUrl !== undefined) chat.avatar = avatarUrl;

      save(state);
      const details = await this.getChatDetails(chatId, userId);
      return details!;
    },

    async addGroupParticipants(chatId, userId, participantIds) {
      const state = load();
      if (!state.participants.some((p) => p.chat_id === chatId && p.user_id === userId)) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const existingIds = state.participants.filter((p) => p.chat_id === chatId).map((p) => p.user_id);
      const newIds = Array.from(new Set(participantIds.map(Number))).filter(
        (id) => Number.isInteger(id) && id > 0 && !existingIds.includes(id)
      );

      for (const id of newIds) {
        if (state.users.some((u) => u.id === id)) {
          state.participants.push({
            chat_id: chatId,
            user_id: id,
            role: 'member',
            last_read_at: null,
          });
        }
      }

      save(state);
      const details = await this.getChatDetails(chatId, userId);
      return details!;
    },

    async removeGroupParticipant(chatId, userId, targetUserId) {
      const state = load();
      if (!state.participants.some((p) => p.chat_id === chatId && p.user_id === userId)) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const chat = state.chats.find((c) => c.id === chatId);
      const pList = state.participants.filter((p) => p.chat_id === chatId);
      const myPart = pList.find((p) => p.user_id === userId);
      const isSelf = userId === targetUserId;
      const isAdmin = chat?.owner_id === userId || myPart?.role === 'admin';

      if (!isSelf && !isAdmin) {
        throw new AppError(403, 'Только администратор может удалять участников');
      }

      state.participants = state.participants.filter(
        (p) => !(p.chat_id === chatId && p.user_id === targetUserId)
      );

      const remaining = state.participants.filter((p) => p.chat_id === chatId);
      if (remaining.length === 0) {
        state.chats = state.chats.filter((c) => c.id !== chatId);
        state.messages = state.messages.filter((m) => m.chat_id !== chatId);
      }

      save(state);
    },

    async deleteGroup(chatId, userId) {
      const state = load();
      const chat = state.chats.find((c) => c.id === chatId);
      if (!chat) throw new AppError(404, 'Группа не найдена');

      const myPart = state.participants.find((p) => p.chat_id === chatId && p.user_id === userId);
      const isAdmin = chat.owner_id === userId || myPart?.role === 'admin';
      if (!isAdmin) {
        throw new AppError(403, 'Только создатель или администратор может удалить группу');
      }

      state.chats = state.chats.filter((c) => c.id !== chatId);
      state.participants = state.participants.filter((p) => p.chat_id !== chatId);
      state.messages = state.messages.filter((m) => m.chat_id !== chatId);

      save(state);
    },

    async isParticipant(chatId, userId) {
      const state = load();
      return state.participants.some((p) => p.chat_id === chatId && p.user_id === userId);
    },

    async getChatParticipantIds(chatId) {
      const state = load();
      return state.participants.filter((p) => p.chat_id === chatId).map((p) => p.user_id);
    },

    async getMessageById(messageId) {
      const state = load();
      const msg = state.messages.find((m) => m.id === messageId);
      if (!msg) return null;
      const sender = state.users.find((u) => u.id === msg.sender_id);
      return {
        id: msg.id,
        chat_id: msg.chat_id,
        sender_id: msg.sender_id,
        text: msg.text,
        image_url: msg.image_url,
        audio_url: msg.audio_url ?? null,
        audio_duration: msg.audio_duration ?? null,
        reply_to_id: msg.reply_to_id ?? null,
        is_encrypted: !!msg.is_encrypted,
        encryption_meta: msg.encryption_meta ?? null,
        created_at: msg.created_at,
        sender_name: sender?.name ?? 'Пользователь',
        sender_avatar: sender?.avatar ?? null,
      };
    },

    async listMessages(chatId, afterId) {
      const state = load();
      let msgs = state.messages.filter((m) => m.chat_id === chatId);
      if (afterId && afterId > 0) {
        msgs = msgs.filter((m) => m.id > afterId);
      }

      return msgs.map((m) => {
        const sender = state.users.find((u) => u.id === m.sender_id);
        let replyTo: QuotedMessage | null = null;
        if (m.reply_to_id) {
          const qm = state.messages.find((x) => x.id === m.reply_to_id);
          if (qm) {
            const qs = state.users.find((u) => u.id === qm.sender_id);
            replyTo = {
              id: qm.id,
              text: qm.text,
              image_url: qm.image_url,
              audio_url: qm.audio_url ?? null,
              sender_id: qm.sender_id,
              sender_name: qs?.name ?? 'Пользователь',
            };
          }
        }

        const msgReactions = (state.reactions || []).filter((r) => r.message_id === m.id);
        const grouped = new Map<string, { id: number; name: string }[]>();
        for (const r of msgReactions) {
          const ru = state.users.find((u) => u.id === r.user_id);
          if (!ru) continue;
          if (!grouped.has(r.emoji)) grouped.set(r.emoji, []);
          grouped.get(r.emoji)!.push({ id: ru.id, name: ru.name });
        }
        const reactions: MessageReactionGroup[] = [];
        for (const [em, users] of grouped.entries()) {
          reactions.push({ emoji: em, count: users.length, users });
        }

        return {
          id: m.id,
          chat_id: m.chat_id,
          sender_id: m.sender_id,
          text: m.text,
          image_url: m.image_url,
          audio_url: m.audio_url ?? null,
          audio_duration: m.audio_duration ?? null,
          reply_to_id: m.reply_to_id ?? null,
          reply_to: replyTo,
          reactions: reactions.length > 0 ? reactions : undefined,
          is_encrypted: !!m.is_encrypted,
          encryption_meta: m.encryption_meta ?? null,
          created_at: m.created_at,
          sender_name: sender?.name ?? 'Пользователь',
          sender_avatar: sender?.avatar ?? null,
        } satisfies MessageRecord;
      });
    },

    async createMessage(chatId, senderId, data) {
      const state = load();
      const createdAt = now();
      const newMsg: DemoMessage = {
        id: state.nextMessageId++,
        chat_id: chatId,
        sender_id: senderId,
        text: data.text ?? null,
        image_url: data.imageUrl ?? null,
        audio_url: data.audioUrl ?? null,
        audio_duration: data.audioDuration ?? null,
        reply_to_id: data.replyToId ?? null,
        is_encrypted: !!data.isEncrypted,
        encryption_meta: data.encryptionMeta ?? null,
        created_at: createdAt,
      };

      state.messages.push(newMsg);

      const part = state.participants.find(
        (p) => p.chat_id === chatId && p.user_id === senderId
      );
      if (part) {
        part.last_read_at = createdAt;
      }

      save(state);

      const sender = state.users.find((u) => u.id === senderId);
      let replyTo: QuotedMessage | null = null;
      if (data.replyToId) {
        const qm = state.messages.find((x) => x.id === data.replyToId);
        if (qm) {
          const qs = state.users.find((u) => u.id === qm.sender_id);
          replyTo = {
            id: qm.id,
            text: qm.text,
            image_url: qm.image_url,
            audio_url: qm.audio_url ?? null,
            sender_id: qm.sender_id,
            sender_name: qs?.name ?? 'Пользователь',
          };
        }
      }

      return {
        id: newMsg.id,
        chat_id: chatId,
        sender_id: senderId,
        text: newMsg.text,
        image_url: newMsg.image_url,
        audio_url: newMsg.audio_url ?? null,
        audio_duration: newMsg.audio_duration ?? null,
        reply_to_id: newMsg.reply_to_id ?? null,
        reply_to: replyTo,
        reactions: [],
        is_encrypted: !!newMsg.is_encrypted,
        encryption_meta: newMsg.encryption_meta ?? null,
        created_at: createdAt,
        sender_name: sender?.name ?? 'Пользователь',
        sender_avatar: sender?.avatar ?? null,
      };
    },

    async toggleReaction(messageId, userId, emoji) {
      const state = load();
      const msg = state.messages.find((m) => m.id === messageId);
      if (!msg) throw new AppError(404, 'Сообщение не найдено');

      if (!state.reactions) state.reactions = [];
      const idx = state.reactions.findIndex(
        (r) => r.message_id === messageId && r.user_id === userId && r.emoji === emoji
      );

      if (idx >= 0) {
        state.reactions.splice(idx, 1);
      } else {
        state.reactions.push({
          id: (state.nextReactionId = (state.nextReactionId || 1) + 1),
          message_id: messageId,
          user_id: userId,
          emoji,
          created_at: now(),
        });
      }

      save(state);

      const msgReactions = state.reactions.filter((r) => r.message_id === messageId);
      const grouped = new Map<string, { id: number; name: string }[]>();
      for (const r of msgReactions) {
        const ru = state.users.find((u) => u.id === r.user_id);
        if (!ru) continue;
        if (!grouped.has(r.emoji)) grouped.set(r.emoji, []);
        grouped.get(r.emoji)!.push({ id: ru.id, name: ru.name });
      }

      const reactions: MessageReactionGroup[] = [];
      for (const [em, users] of grouped.entries()) {
        reactions.push({ emoji: em, count: users.length, users });
      }

      return {
        reactions,
        messageId,
        chatId: msg.chat_id,
      };
    },

    async markChatRead(chatId, userId) {
      const state = load();
      const part = state.participants.find(
        (p) => p.chat_id === chatId && p.user_id === userId
      );
      if (part) {
        const chatMsgs = state.messages.filter((m) => m.chat_id === chatId);
        const latest = chatMsgs.length > 0 ? chatMsgs[chatMsgs.length - 1] : null;
        part.last_read_at = latest?.created_at || now();
        save(state);
      }
    },

    async createCall(chatId, callerId, callType, receiverId) {
      const state = load();
      const caller = state.users.find((u) => u.id === callerId);
      const timestamp = now();
      const newCall: DemoCall = {
        id: (state.nextCallId = (state.nextCallId || 1) + 1),
        chat_id: chatId,
        caller_id: callerId,
        receiver_id: receiverId ?? null,
        call_type: callType,
        status: 'ringing',
        created_at: timestamp,
      };

      if (!state.calls) state.calls = [];
      state.calls.push(newCall);
      save(state);

      return {
        id: newCall.id,
        chat_id: chatId,
        caller_id: callerId,
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: receiverId ?? null,
        call_type: callType,
        status: 'ringing',
        created_at: timestamp,
      };
    },

    async updateCallStatus(callId, status, signalData) {
      const state = load();
      if (!state.calls) state.calls = [];
      const call = state.calls.find((c) => c.id === callId);
      if (!call) throw new AppError(404, 'Звонок не найден');

      call.status = status;
      if (signalData !== undefined) call.signal_data = signalData;
      if (['ended', 'declined', 'missed'].includes(status)) {
        call.ended_at = now();
      }

      save(state);

      const caller = state.users.find((u) => u.id === call.caller_id);
      return {
        id: call.id,
        chat_id: call.chat_id,
        caller_id: call.caller_id,
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: call.receiver_id ?? null,
        call_type: call.call_type,
        status: call.status,
        signal_data: call.signal_data ?? null,
        created_at: call.created_at,
        ended_at: call.ended_at ?? null,
      };
    },

    async getActiveCall(chatId) {
      const state = load();
      if (!state.calls) return null;
      const call = [...state.calls]
        .reverse()
        .find((c) => c.chat_id === chatId && ['ringing', 'accepted'].includes(c.status));
      if (!call) return null;

      const caller = state.users.find((u) => u.id === call.caller_id);
      return {
        id: call.id,
        chat_id: call.chat_id,
        caller_id: call.caller_id,
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: call.receiver_id ?? null,
        call_type: call.call_type,
        status: call.status,
        signal_data: call.signal_data ?? null,
        created_at: call.created_at,
        ended_at: call.ended_at ?? null,
      };
    },

    async saveMedia(file: UploadInput, _folder: 'messages' | 'avatars' | 'audio') {
      const base64 = file.buffer.toString('base64');
      return `data:${file.mimetype};base64,${base64}`;
    },

    async saveImage(file: UploadInput, folder: 'messages' | 'avatars') {
      return this.saveMedia(file, folder);
    },
  };
}
