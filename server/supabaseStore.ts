import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
  extensionForMedia,
} from './types.js';

const BUCKET_NAME = process.env.SUPABASE_STORAGE_BUCKET || 'eco-uploads';

export function resolveSupabaseConfig(): { url: string; serviceKey: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();

  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  ).trim();

  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

function isMissingSchemaError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('eco_users') && msg.includes('does not exist')) ||
    msg.includes('could not find the table')
  );
}

function mapDbError(err: any, fallbackMessage: string): AppError {
  if (!err) return new AppError(500, fallbackMessage);
  const code = String(err.code || '');
  if (code === '23505') {
    return new AppError(400, 'Этот номер уже зарегистрирован');
  }
  if (isMissingSchemaError(err)) {
    return new AppError(
      503,
      'Таблицы в Supabase ещё не созданы — выполните файл supabase/schema.sql в SQL Editor'
    );
  }
  console.error('[supabase]', err);
  return new AppError(500, fallbackMessage);
}

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export function createSupabaseStore(url: string, serviceKey: string): StorageAdapter {
  const supabase: SupabaseClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  let bucketReady = false;

  const ensureBucket = async () => {
    if (bucketReady) return;
    const { data, error } = await supabase.storage.getBucket(BUCKET_NAME);
    if (!error && data) {
      bucketReady = true;
      return;
    }
    const { error: createErr } = await supabase.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: 20 * 1024 * 1024,
      allowedMimeTypes: [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/svg+xml',
        'image/avif',
        'audio/webm',
        'audio/ogg',
        'audio/wav',
        'audio/mpeg',
        'audio/mp3',
        'audio/mp4',
        'audio/x-m4a',
        'audio/aac',
        'audio/flac',
      ],
    });
    if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
      console.error('[supabase-storage] createBucket failed:', createErr);
      throw new AppError(500, 'Не удалось подготовить хранилище медиа в Supabase');
    }
    bucketReady = true;
  };

  const now = () => new Date().toISOString();

  const toPublicUser = (u: any): PublicUser => ({
    id: Number(u.id),
    phone: u.phone,
    name: u.name,
    bio: u.bio ?? '',
    avatar: u.avatar ?? null,
    status_emoji: u.status_emoji ?? null,
    status_text: u.status_text ?? null,
    status_updated_at: u.status_updated_at ?? null,
  });

  return {
    mode: 'supabase',

    async checkHealth(): Promise<HealthReport> {
      const { error } = await supabase.from('eco_users').select('id').limit(1);
      if (!error) {
        return { ok: true, mode: 'supabase', persistent: true, schemaReady: true };
      }
      if (isMissingSchemaError(error)) {
        return {
          ok: true,
          mode: 'supabase',
          persistent: true,
          schemaReady: false,
          hint: 'Выполните supabase/schema.sql в Supabase SQL Editor, чтобы создать таблицы.',
        };
      }
      return {
        ok: false,
        mode: 'supabase',
        persistent: false,
        schemaReady: false,
        hint: 'Не удалось подключиться к Supabase — проверьте SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY.',
      };
    },

    async createUser(phone, passwordHash, name) {
      const { data, error } = await supabase
        .from('eco_users')
        .insert({
          phone,
          password: passwordHash,
          name,
          bio: '',
          created_at: now(),
        })
        .select('id, phone, name, bio, avatar, status_emoji, status_text, status_updated_at')
        .single();
      if (error || !data) throw mapDbError(error, 'Ошибка базы данных');
      return toPublicUser(data);
    },

    async getUserByPhone(phone) {
      const { data, error } = await supabase
        .from('eco_users')
        .select('id, phone, password, name, bio, avatar, status_emoji, status_text, status_updated_at, created_at')
        .eq('phone', phone)
        .maybeSingle();
      if (error) throw mapDbError(error, 'Ошибка базы данных');
      if (!data) return null;
      return {
        ...toPublicUser(data),
        password: data.password,
        created_at: data.created_at,
      } satisfies StoredUser;
    },

    async getUserById(id) {
      const { data, error } = await supabase
        .from('eco_users')
        .select('id, phone, name, bio, avatar, status_emoji, status_text, status_updated_at')
        .eq('id', id)
        .maybeSingle();
      if (error) throw mapDbError(error, 'Ошибка базы данных');
      if (!data) return null;
      return toPublicUser(data);
    },

    async listOtherUsers(currentUserId) {
      const { data, error } = await supabase
        .from('eco_users')
        .select('id, name, phone, avatar, bio, status_emoji, status_text, status_updated_at')
        .neq('id', currentUserId)
        .order('name', { ascending: true });
      if (error) throw mapDbError(error, 'Ошибка загрузки пользователей');
      return (data || []).map(toPublicUser);
    },

    async updateUserProfile(userId, { name, bio, avatarUrl, status_emoji, status_text }) {
      const patch: Record<string, any> = { name, bio };
      if (avatarUrl !== undefined) patch.avatar = avatarUrl;
      if (status_emoji !== undefined) patch.status_emoji = status_emoji;
      if (status_text !== undefined) patch.status_text = status_text;
      if (status_emoji !== undefined || status_text !== undefined) {
        patch.status_updated_at = status_emoji || status_text ? now() : null;
      }

      const { data, error } = await supabase
        .from('eco_users')
        .update(patch)
        .eq('id', userId)
        .select('id, phone, name, avatar, bio, status_emoji, status_text, status_updated_at')
        .single();
      if (error || !data) throw mapDbError(error, 'Не удалось обновить профиль');
      return toPublicUser(data);
    },

    async updateUserStatus(userId, { emoji, text }) {
      const patch = {
        status_emoji: emoji || null,
        status_text: text || null,
        status_updated_at: emoji || text ? now() : null,
      };

      const { data, error } = await supabase
        .from('eco_users')
        .update(patch)
        .eq('id', userId)
        .select('id, phone, name, avatar, bio, status_emoji, status_text, status_updated_at')
        .single();
      if (error || !data) throw mapDbError(error, 'Не удалось обновить статус');
      return toPublicUser(data);
    },

    async listChatsForUser(userId) {
      const { data: memberships, error } = await supabase
        .from('eco_chat_participants')
        .select('chat_id, last_read_at, chat:eco_chats(id, type, name, avatar, description, owner_id, created_at)')
        .eq('user_id', userId);
      if (error) throw mapDbError(error, 'Ошибка загрузки чатов');
      if (!memberships || memberships.length === 0) return [];

      const entries = memberships
        .map((m: any) => ({
          chatId: Number(m.chat_id),
          lastReadAt: m.last_read_at as string | null,
          chat: unwrapSingle<any>(m.chat),
        }))
        .filter((e) => e.chat);

      const directIds = entries.filter((e) => e.chat.type === 'direct').map((e) => e.chatId);

      const peersPromise =
        directIds.length > 0
          ? supabase
              .from('eco_chat_participants')
              .select('chat_id, user:eco_users(id, name, avatar, status_emoji, status_text)')
              .in('chat_id', directIds)
              .neq('user_id', userId)
          : Promise.resolve({ data: [] as any[], error: null });

      const chatIds = entries.map((e) => e.chatId);
      const messagesPromise =
        chatIds.length > 0
          ? supabase
              .from('eco_messages')
              .select('id, chat_id, text, image_url, audio_url, created_at, sender_id, sender:eco_users(name)')
              .in('chat_id', chatIds)
              .order('id', { ascending: false })
          : Promise.resolve({ data: [] as any[], error: null });

      const [{ data: peers, error: peersErr }, { data: allMessages, error: msgErr }] =
        await Promise.all([peersPromise, messagesPromise]);

      if (peersErr) throw mapDbError(peersErr, 'Ошибка загрузки участников');
      if (msgErr) throw mapDbError(msgErr, 'Ошибка загрузки сообщений');

      const peerMap = new Map<number, { id: number; name: string; avatar: string | null; status_emoji: string | null; status_text: string | null }>();
      for (const p of peers || []) {
        const u = unwrapSingle<any>(p.user);
        if (u) {
          peerMap.set(Number(p.chat_id), {
            id: Number(u.id),
            name: u.name,
            avatar: u.avatar ?? null,
            status_emoji: u.status_emoji ?? null,
            status_text: u.status_text ?? null,
          });
        }
      }

      const latestMsgMap = new Map<number, any>();
      const unreadMap = new Map<number, number>();

      for (const entry of entries) {
        unreadMap.set(entry.chatId, 0);
      }

      for (const m of allMessages || []) {
        const cId = Number(m.chat_id);
        if (!latestMsgMap.has(cId)) {
          latestMsgMap.set(cId, m);
        }
      }

      for (const entry of entries) {
        const lastRead = entry.lastReadAt ? new Date(entry.lastReadAt).getTime() : 0;
        const chatMsgs = (allMessages || []).filter((m: any) => Number(m.chat_id) === entry.chatId);
        let unread = 0;
        for (const m of chatMsgs) {
          const msgTime = new Date(m.created_at).getTime();
          if (msgTime > lastRead && Number(m.sender_id) !== userId) {
            unread++;
          }
        }
        unreadMap.set(entry.chatId, unread);
      }

      const summaries: ChatSummary[] = entries.map((entry) => {
        const c = entry.chat;
        const isDirect = c.type === 'direct';
        const peer = peerMap.get(entry.chatId);
        const latest = latestMsgMap.get(entry.chatId);
        const sender = unwrapSingle<any>(latest?.sender);

        const displayName = isDirect ? peer?.name ?? c.name ?? 'Чат' : c.name ?? 'Группа';
        const displayAvatar = isDirect ? peer?.avatar ?? c.avatar ?? null : c.avatar ?? null;

        return {
          id: entry.chatId,
          type: c.type,
          name: displayName,
          avatar: displayAvatar,
          description: c.description ?? null,
          other_user_id: isDirect ? peer?.id : undefined,
          other_user_status_emoji: isDirect ? peer?.status_emoji ?? null : null,
          other_user_status_text: isDirect ? peer?.status_text ?? null : null,
          created_at: c.created_at,
          last_message: latest?.text ?? null,
          last_message_image: latest?.image_url ?? null,
          last_message_audio: latest?.audio_url ?? null,
          last_message_time: latest?.created_at ?? c.created_at,
          last_message_id: latest ? Number(latest.id) : null,
          last_message_sender_id: latest ? Number(latest.sender_id) : null,
          last_message_sender_name: sender?.name ?? null,
          unread: unreadMap.get(entry.chatId) ?? 0,
        };
      });

      summaries.sort((a, b) => {
        const timeA = new Date(a.last_message_time || a.created_at).getTime();
        const timeB = new Date(b.last_message_time || b.created_at).getTime();
        return timeB - timeA;
      });

      return summaries;
    },

    async getChatDetails(chatId, userId) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этого чата');
      }

      const { data: chat, error: chatErr } = await supabase
        .from('eco_chats')
        .select('id, type, name, avatar, description, owner_id, created_at')
        .eq('id', chatId)
        .single();
      if (chatErr || !chat) throw mapDbError(chatErr, 'Чат не найден');

      const { data: parts, error: partsErr } = await supabase
        .from('eco_chat_participants')
        .select('role, user:eco_users(id, name, phone, avatar, status_emoji, status_text)')
        .eq('chat_id', chatId);
      if (partsErr) throw mapDbError(partsErr, 'Ошибка загрузки участников');

      const participants: ChatParticipant[] = (parts || [])
        .map((p: any) => {
          const u = unwrapSingle<any>(p.user);
          if (!u) return null;
          const isOwner = Number(chat.owner_id) === Number(u.id);
          return {
            id: Number(u.id),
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
        id: Number(chat.id),
        type: chat.type as 'direct' | 'group',
        name: chat.name ?? null,
        avatar: chat.avatar ?? null,
        description: chat.description ?? null,
        owner_id: chat.owner_id ? Number(chat.owner_id) : null,
        created_at: chat.created_at,
        participants,
      };
    },

    async createDirectChat(userId, otherId) {
      if (userId === otherId) {
        throw new AppError(400, 'Нельзя создать чат с самим собой');
      }

      const { data: otherUser } = await supabase
        .from('eco_users')
        .select('id')
        .eq('id', otherId)
        .maybeSingle();
      if (!otherUser) {
        throw new AppError(404, 'Собеседник не найден');
      }

      const { data: myMemberships } = await supabase
        .from('eco_chat_participants')
        .select('chat_id')
        .eq('user_id', userId);

      const myChatIds = (myMemberships || []).map((m: any) => Number(m.chat_id));
      if (myChatIds.length > 0) {
        const { data: otherMemberships } = await supabase
          .from('eco_chat_participants')
          .select('chat_id, chat:eco_chats(type)')
          .in('chat_id', myChatIds)
          .eq('user_id', otherId);

        for (const m of otherMemberships || []) {
          const chat = unwrapSingle<any>(m.chat);
          if (chat && chat.type === 'direct') {
            return { chatId: Number(m.chat_id) };
          }
        }
      }

      const timestamp = now();
      const { data: created, error: createErr } = await supabase
        .from('eco_chats')
        .insert({ type: 'direct', created_at: timestamp })
        .select('id')
        .single();
      if (createErr || !created) throw mapDbError(createErr, 'Не удалось создать чат');

      const chatId = Number(created.id);
      const { error: partErr } = await supabase.from('eco_chat_participants').insert([
        { chat_id: chatId, user_id: userId, role: 'admin', last_read_at: timestamp },
        { chat_id: chatId, user_id: otherId, role: 'member', last_read_at: null },
      ]);
      if (partErr) throw mapDbError(partErr, 'Не удалось создать чат');

      return { chatId };
    },

    async createGroupChat(userId, name, participantIds) {
      const timestamp = now();
      const { data: created, error: createErr } = await supabase
        .from('eco_chats')
        .insert({ type: 'group', name, owner_id: userId, created_at: timestamp })
        .select('id')
        .single();
      if (createErr || !created) throw mapDbError(createErr, 'Не удалось создать чат');

      const chatId = Number(created.id);
      const otherIds = Array.from(
        new Set(
          participantIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0 && id !== userId)
        )
      );

      let validOtherIds: number[] = [];
      if (otherIds.length > 0) {
        const { data: validUsers, error: validErr } = await supabase
          .from('eco_users')
          .select('id')
          .in('id', otherIds);
        if (validErr) throw mapDbError(validErr, 'Не удалось создать чат');
        validOtherIds = (validUsers || []).map((u) => Number(u.id));
      }

      const rows = [
        { chat_id: chatId, user_id: userId, role: 'admin', last_read_at: timestamp },
        ...validOtherIds.map((id) => ({ chat_id: chatId, user_id: id, role: 'member', last_read_at: null })),
      ];
      const { error: partErr } = await supabase.from('eco_chat_participants').insert(rows);
      if (partErr) throw mapDbError(partErr, 'Не удалось создать чат');

      return { chatId };
    },

    async updateGroup(chatId, userId, { name, description, avatarUrl }) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const patch: Record<string, any> = {};
      if (name !== undefined) patch.name = name.trim();
      if (description !== undefined) patch.description = description.trim();
      if (avatarUrl !== undefined) patch.avatar = avatarUrl;

      const { error } = await supabase.from('eco_chats').update(patch).eq('id', chatId);
      if (error) throw mapDbError(error, 'Не удалось обновить группу');

      const updated = await this.getChatDetails(chatId, userId);
      if (!updated) throw new AppError(404, 'Группа не найдена');
      return updated;
    },

    async addGroupParticipants(chatId, userId, participantIds) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const existingIds = await this.getChatParticipantIds(chatId);
      const newIds = Array.from(new Set(participantIds.map(Number))).filter(
        (id) => Number.isInteger(id) && id > 0 && !existingIds.includes(id)
      );

      if (newIds.length > 0) {
        const rows = newIds.map((id) => ({
          chat_id: chatId,
          user_id: id,
          role: 'member',
          last_read_at: null,
        }));
        const { error } = await supabase.from('eco_chat_participants').insert(rows);
        if (error) throw mapDbError(error, 'Не удалось добавить участников');
      }

      const updated = await this.getChatDetails(chatId, userId);
      if (!updated) throw new AppError(404, 'Группа не найдена');
      return updated;
    },

    async removeGroupParticipant(chatId, userId, targetUserId) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const details = await this.getChatDetails(chatId, userId);
      const isSelf = userId === targetUserId;
      const isAdmin = details?.owner_id === userId || details?.participants.find((p) => p.id === userId)?.role === 'admin';

      if (!isSelf && !isAdmin) {
        throw new AppError(403, 'Только администратор может удалять участников');
      }

      const { error } = await supabase
        .from('eco_chat_participants')
        .delete()
        .eq('chat_id', chatId)
        .eq('user_id', targetUserId);
      if (error) throw mapDbError(error, 'Не удалось удалить участника');

      const remaining = await this.getChatParticipantIds(chatId);
      if (remaining.length === 0) {
        await supabase.from('eco_chats').delete().eq('id', chatId);
      }
    },

    async deleteGroup(chatId, userId) {
      const details = await this.getChatDetails(chatId, userId);
      if (!details) throw new AppError(404, 'Группа не найдена');

      const isAdmin = details.owner_id === userId || details.participants.find((p) => p.id === userId)?.role === 'admin';
      if (!isAdmin) {
        throw new AppError(403, 'Только создатель или администратор может удалить группу');
      }

      const { error } = await supabase.from('eco_chats').delete().eq('id', chatId);
      if (error) throw mapDbError(error, 'Не удалось удалить группу');
    },

    async isParticipant(chatId, userId) {
      const { data, error } = await supabase
        .from('eco_chat_participants')
        .select('chat_id')
        .eq('chat_id', chatId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw mapDbError(error, 'Ошибка базы данных');
      return !!data;
    },

    async getChatParticipantIds(chatId) {
      const { data, error } = await supabase
        .from('eco_chat_participants')
        .select('user_id')
        .eq('chat_id', chatId);
      if (error) throw mapDbError(error, 'Ошибка базы данных');
      return (data || []).map((r) => Number(r.user_id));
    },

    async getMessageById(messageId) {
      const { data, error } = await supabase
        .from('eco_messages')
        .select('id, chat_id, sender_id, text, image_url, audio_url, audio_duration, reply_to_id, is_encrypted, encryption_meta, created_at, sender:eco_users(name, avatar)')
        .eq('id', messageId)
        .maybeSingle();
      if (error || !data) return null;
      const sender = unwrapSingle<any>(data.sender);
      return {
        id: Number(data.id),
        chat_id: Number(data.chat_id),
        sender_id: Number(data.sender_id),
        text: data.text ?? null,
        image_url: data.image_url ?? null,
        audio_url: data.audio_url ?? null,
        audio_duration: data.audio_duration ? Number(data.audio_duration) : null,
        reply_to_id: data.reply_to_id ? Number(data.reply_to_id) : null,
        is_encrypted: !!data.is_encrypted,
        encryption_meta: data.encryption_meta ?? null,
        created_at: data.created_at,
        sender_name: sender?.name ?? 'Пользователь',
        sender_avatar: sender?.avatar ?? null,
      };
    },

    async listMessages(chatId, afterId) {
      let query = supabase
        .from('eco_messages')
        .select('id, chat_id, sender_id, text, image_url, audio_url, audio_duration, reply_to_id, is_encrypted, encryption_meta, created_at, sender:eco_users(name, avatar)')
        .eq('chat_id', chatId);

      if (afterId && afterId > 0) {
        query = query.gt('id', afterId);
      }

      const { data, error } = await query.order('id', { ascending: true });
      if (error) throw mapDbError(error, 'Ошибка загрузки сообщений');
      if (!data || data.length === 0) return [];

      const messageIds = data.map((m: any) => Number(m.id));
      const replyIds = data
        .map((m: any) => (m.reply_to_id ? Number(m.reply_to_id) : null))
        .filter((id): id is number => id !== null && id > 0);

      const reactionsPromise =
        messageIds.length > 0
          ? supabase
              .from('eco_message_reactions')
              .select('message_id, emoji, user:eco_users(id, name)')
              .in('message_id', messageIds)
          : Promise.resolve({ data: [] as any[], error: null });

      const replyMessagesPromise =
        replyIds.length > 0
          ? supabase
              .from('eco_messages')
              .select('id, text, image_url, audio_url, sender_id, sender:eco_users(name)')
              .in('id', replyIds)
          : Promise.resolve({ data: [] as any[], error: null });

      const [{ data: reactionsData }, { data: replyMessagesData }] = await Promise.all([
        reactionsPromise,
        replyMessagesPromise,
      ]);

      const quotesMap = new Map<number, QuotedMessage>();
      for (const rm of replyMessagesData || []) {
        const s = unwrapSingle<any>(rm.sender);
        quotesMap.set(Number(rm.id), {
          id: Number(rm.id),
          text: rm.text ?? null,
          image_url: rm.image_url ?? null,
          audio_url: rm.audio_url ?? null,
          sender_id: Number(rm.sender_id),
          sender_name: s?.name ?? 'Пользователь',
        });
      }

      const reactionsMap = new Map<number, Map<string, { id: number; name: string }[]>>();
      for (const r of reactionsData || []) {
        const mId = Number(r.message_id);
        const u = unwrapSingle<any>(r.user);
        if (!u) continue;
        if (!reactionsMap.has(mId)) {
          reactionsMap.set(mId, new Map());
        }
        const emojiMap = reactionsMap.get(mId)!;
        if (!emojiMap.has(r.emoji)) {
          emojiMap.set(r.emoji, []);
        }
        emojiMap.get(r.emoji)!.push({ id: Number(u.id), name: u.name });
      }

      return data.map((m: any) => {
        const sender = unwrapSingle<any>(m.sender);
        const mId = Number(m.id);
        const rMap = reactionsMap.get(mId);
        const reactions: MessageReactionGroup[] = [];
        if (rMap) {
          for (const [emoji, users] of rMap.entries()) {
            reactions.push({ emoji, count: users.length, users });
          }
        }

        const replyTo = m.reply_to_id ? quotesMap.get(Number(m.reply_to_id)) ?? null : null;

        return {
          id: mId,
          chat_id: Number(m.chat_id),
          sender_id: Number(m.sender_id),
          text: m.text ?? null,
          image_url: m.image_url ?? null,
          audio_url: m.audio_url ?? null,
          audio_duration: m.audio_duration ? Number(m.audio_duration) : null,
          reply_to_id: m.reply_to_id ? Number(m.reply_to_id) : null,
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
      const createdAt = now();
      const insertPayload: Record<string, any> = {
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

      const { data: created, error } = await supabase
        .from('eco_messages')
        .insert(insertPayload)
        .select('id, chat_id, sender_id, text, image_url, audio_url, audio_duration, reply_to_id, is_encrypted, encryption_meta, created_at, sender:eco_users(name, avatar)')
        .single();
      if (error || !created) throw mapDbError(error, 'Ошибка отправки сообщения');

      await supabase
        .from('eco_chat_participants')
        .update({ last_read_at: created.created_at })
        .eq('chat_id', chatId)
        .eq('user_id', senderId);

      let replyTo: QuotedMessage | null = null;
      if (created.reply_to_id) {
        const { data: rm } = await supabase
          .from('eco_messages')
          .select('id, text, image_url, audio_url, sender_id, sender:eco_users(name)')
          .eq('id', created.reply_to_id)
          .maybeSingle();
        if (rm) {
          const s = unwrapSingle<any>(rm.sender);
          replyTo = {
            id: Number(rm.id),
            text: rm.text ?? null,
            image_url: rm.image_url ?? null,
            audio_url: rm.audio_url ?? null,
            sender_id: Number(rm.sender_id),
            sender_name: s?.name ?? 'Пользователь',
          };
        }
      }

      const sender = unwrapSingle<any>((created as any).sender);
      return {
        id: Number(created.id),
        chat_id: Number(created.chat_id),
        sender_id: Number(created.sender_id),
        text: created.text ?? null,
        image_url: created.image_url ?? null,
        audio_url: created.audio_url ?? null,
        audio_duration: created.audio_duration ? Number(created.audio_duration) : null,
        reply_to_id: created.reply_to_id ? Number(created.reply_to_id) : null,
        reply_to: replyTo,
        reactions: [],
        is_encrypted: !!created.is_encrypted,
        encryption_meta: created.encryption_meta ?? null,
        created_at: created.created_at,
        sender_name: sender?.name ?? 'Пользователь',
        sender_avatar: sender?.avatar ?? null,
      };
    },

    async toggleReaction(messageId, userId, emoji) {
      const { data: msg } = await supabase
        .from('eco_messages')
        .select('id, chat_id')
        .eq('id', messageId)
        .maybeSingle();
      if (!msg) throw new AppError(404, 'Сообщение не найдено');

      const { data: existing } = await supabase
        .from('eco_message_reactions')
        .select('id')
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .eq('emoji', emoji)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('eco_message_reactions')
          .delete()
          .eq('id', existing.id);
      } else {
        await supabase
          .from('eco_message_reactions')
          .insert({
            message_id: messageId,
            user_id: userId,
            emoji,
            created_at: now(),
          });
      }

      const { data: allReactions } = await supabase
        .from('eco_message_reactions')
        .select('emoji, user:eco_users(id, name)')
        .eq('message_id', messageId);

      const grouped = new Map<string, { id: number; name: string }[]>();
      for (const r of allReactions || []) {
        const u = unwrapSingle<any>(r.user);
        if (!u) continue;
        if (!grouped.has(r.emoji)) grouped.set(r.emoji, []);
        grouped.get(r.emoji)!.push({ id: Number(u.id), name: u.name });
      }

      const reactions: MessageReactionGroup[] = [];
      for (const [em, users] of grouped.entries()) {
        reactions.push({ emoji: em, count: users.length, users });
      }

      return {
        reactions,
        messageId,
        chatId: Number(msg.chat_id),
      };
    },

    async markChatRead(chatId, userId) {
      const { data: latest } = await supabase
        .from('eco_messages')
        .select('created_at')
        .eq('chat_id', chatId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();

      const currentIso = now();
      const latestIso = latest?.created_at ? new Date(latest.created_at).toISOString() : null;
      const readAt = latestIso && latestIso > currentIso ? latestIso : currentIso;

      const { error } = await supabase
        .from('eco_chat_participants')
        .update({ last_read_at: readAt })
        .eq('chat_id', chatId)
        .eq('user_id', userId);
      if (error) throw mapDbError(error, 'Ошибка обновления статуса прочтения');
    },

    async createCall(chatId, callerId, callType, receiverId) {
      const { data: caller } = await supabase
        .from('eco_users')
        .select('name, avatar')
        .eq('id', callerId)
        .single();

      const { data: created, error } = await supabase
        .from('eco_calls')
        .insert({
          chat_id: chatId,
          caller_id: callerId,
          receiver_id: receiverId ?? null,
          call_type: callType,
          status: 'ringing',
          created_at: now(),
        })
        .select('id, chat_id, caller_id, receiver_id, call_type, status, signal_data, created_at, ended_at')
        .single();
      if (error || !created) throw mapDbError(error, 'Не удалось начать звонок');

      return {
        id: Number(created.id),
        chat_id: Number(created.chat_id),
        caller_id: Number(created.caller_id),
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: created.receiver_id ? Number(created.receiver_id) : null,
        call_type: created.call_type as 'audio' | 'video',
        status: created.status as any,
        signal_data: created.signal_data ?? null,
        created_at: created.created_at,
        ended_at: created.ended_at ?? null,
      };
    },

    async updateCallStatus(callId, status, signalData) {
      const patch: Record<string, any> = { status };
      if (signalData !== undefined) patch.signal_data = signalData;
      if (['ended', 'declined', 'missed'].includes(status)) {
        patch.ended_at = now();
      }

      const { data, error } = await supabase
        .from('eco_calls')
        .update(patch)
        .eq('id', callId)
        .select('id, chat_id, caller_id, receiver_id, call_type, status, signal_data, created_at, ended_at, caller:eco_users(name, avatar)')
        .single();
      if (error || !data) throw mapDbError(error, 'Не удалось обновить статус звонка');

      const caller = unwrapSingle<any>((data as any).caller);
      return {
        id: Number(data.id),
        chat_id: Number(data.chat_id),
        caller_id: Number(data.caller_id),
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: data.receiver_id ? Number(data.receiver_id) : null,
        call_type: data.call_type as 'audio' | 'video',
        status: data.status as any,
        signal_data: data.signal_data ?? null,
        created_at: data.created_at,
        ended_at: data.ended_at ?? null,
      };
    },

    async getActiveCall(chatId) {
      const { data, error } = await supabase
        .from('eco_calls')
        .select('id, chat_id, caller_id, receiver_id, call_type, status, signal_data, created_at, ended_at, caller:eco_users(name, avatar)')
        .eq('chat_id', chatId)
        .in('status', ['ringing', 'accepted'])
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error || !data) return null;
      const caller = unwrapSingle<any>((data as any).caller);
      return {
        id: Number(data.id),
        chat_id: Number(data.chat_id),
        caller_id: Number(data.caller_id),
        caller_name: caller?.name ?? 'Пользователь',
        caller_avatar: caller?.avatar ?? null,
        receiver_id: data.receiver_id ? Number(data.receiver_id) : null,
        call_type: data.call_type as any,
        status: data.status as any,
        signal_data: data.signal_data ?? null,
        created_at: data.created_at,
        ended_at: data.ended_at ?? null,
      };
    },

    async saveMedia(file: UploadInput, folder: 'messages' | 'avatars' | 'audio') {
      await ensureBucket();
      const ext = extensionForMedia(file.mimetype, file.originalname);
      const objectPath = `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;

      const { error } = await supabase.storage.from(BUCKET_NAME).upload(objectPath, file.buffer, {
        contentType: file.mimetype,
        cacheControl: '31536000',
        upsert: false,
      });
      if (error) {
        console.error('[supabase-storage] upload failed:', error);
        throw new AppError(500, 'Не удалось загрузить медиафайл');
      }

      const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(objectPath);
      return data.publicUrl;
    },

    async saveImage(file: UploadInput, folder: 'messages' | 'avatars') {
      return this.saveMedia(file, folder);
    },
  };
}
