import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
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

interface SqlStatement {
  run(...params: any[]): { lastInsertRowid: number | bigint };
  get(...params: any[]): any;
  all(...params: any[]): any[];
}

interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
}

async function openSqliteDatabase(dbPath: string): Promise<SqlDatabase> {
  const nodeSqlite: any = await import('node:sqlite');
  const db = new nodeSqlite.DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  return db as SqlDatabase;
}

export async function createSqliteStore(options?: {
  dbPath?: string;
  uploadsDir?: string;
}): Promise<{ store: StorageAdapter; uploadsDir: string }> {
  const dbPath = options?.dbPath || process.env.DB_PATH || 'eco_culture.db';
  const uploadsDir =
    options?.uploadsDir || process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');

  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const db = await openSqliteDatabase(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      bio TEXT,
      avatar TEXT,
      status_text TEXT,
      status_emoji TEXT,
      status_updated_at TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      name TEXT,
      avatar TEXT,
      description TEXT,
      owner_id INTEGER,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS chat_participants (
      chat_id INTEGER,
      user_id INTEGER,
      role TEXT DEFAULT 'member',
      last_read_at TEXT,
      UNIQUE(chat_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      text TEXT,
      image_url TEXT,
      audio_url TEXT,
      audio_duration REAL,
      reply_to_id INTEGER,
      is_encrypted INTEGER DEFAULT 0,
      encryption_meta TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS message_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      emoji TEXT NOT NULL,
      created_at TEXT,
      UNIQUE(message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL,
      caller_id INTEGER NOT NULL,
      receiver_id INTEGER,
      call_type TEXT NOT NULL DEFAULT 'audio',
      status TEXT NOT NULL DEFAULT 'ringing',
      signal_data TEXT,
      created_at TEXT,
      ended_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages (chat_id, id);
    CREATE INDEX IF NOT EXISTS idx_participants_user ON chat_participants (user_id);
    CREATE INDEX IF NOT EXISTS idx_reactions_message ON message_reactions (message_id);
    CREATE INDEX IF NOT EXISTS idx_calls_chat ON calls (chat_id);
  `);

  const userColumns = db.prepare('PRAGMA table_info(users)').all() as any[];
  if (!userColumns.some((c) => c.name === 'status_text')) {
    db.exec('ALTER TABLE users ADD COLUMN status_text TEXT');
  }
  if (!userColumns.some((c) => c.name === 'status_emoji')) {
    db.exec('ALTER TABLE users ADD COLUMN status_emoji TEXT');
  }
  if (!userColumns.some((c) => c.name === 'status_updated_at')) {
    db.exec('ALTER TABLE users ADD COLUMN status_updated_at TEXT');
  }

  const chatColumns = db.prepare('PRAGMA table_info(chats)').all() as any[];
  if (!chatColumns.some((c) => c.name === 'description')) {
    db.exec('ALTER TABLE chats ADD COLUMN description TEXT');
  }
  if (!chatColumns.some((c) => c.name === 'owner_id')) {
    db.exec('ALTER TABLE chats ADD COLUMN owner_id INTEGER');
  }

  const cpColumns = db.prepare('PRAGMA table_info(chat_participants)').all() as any[];
  if (!cpColumns.some((c) => c.name === 'role')) {
    db.exec("ALTER TABLE chat_participants ADD COLUMN role TEXT DEFAULT 'member'");
  }
  if (!cpColumns.some((c) => c.name === 'last_read_at')) {
    db.exec('ALTER TABLE chat_participants ADD COLUMN last_read_at TEXT');
  }

  const msgColumns = db.prepare('PRAGMA table_info(messages)').all() as any[];
  if (!msgColumns.some((c) => c.name === 'audio_url')) {
    db.exec('ALTER TABLE messages ADD COLUMN audio_url TEXT');
  }
  if (!msgColumns.some((c) => c.name === 'audio_duration')) {
    db.exec('ALTER TABLE messages ADD COLUMN audio_duration REAL');
  }
  if (!msgColumns.some((c) => c.name === 'reply_to_id')) {
    db.exec('ALTER TABLE messages ADD COLUMN reply_to_id INTEGER');
  }
  if (!msgColumns.some((c) => c.name === 'is_encrypted')) {
    db.exec('ALTER TABLE messages ADD COLUMN is_encrypted INTEGER DEFAULT 0');
  }
  if (!msgColumns.some((c) => c.name === 'encryption_meta')) {
    db.exec('ALTER TABLE messages ADD COLUMN encryption_meta TEXT');
  }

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

  const store: StorageAdapter = {
    mode: 'sqlite',

    async checkHealth(): Promise<HealthReport> {
      db.prepare('SELECT 1').get();
      return { ok: true, mode: 'sqlite', persistent: true, schemaReady: true };
    },

    async createUser(phone, passwordHash, name) {
      try {
        const info = db
          .prepare(
            'INSERT INTO users (phone, password, name, bio, created_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(phone, passwordHash, name, '', now());
        return {
          id: Number(info.lastInsertRowid),
          phone,
          name,
          bio: '',
          avatar: null,
          status_emoji: null,
          status_text: null,
          status_updated_at: null,
        };
      } catch (e: any) {
        const code = String(e?.code || '');
        const msg = String(e?.message || '');
        if (code.includes('CONSTRAINT') || msg.includes('UNIQUE constraint failed')) {
          throw new AppError(400, 'Этот номер уже зарегистрирован');
        }
        throw e;
      }
    },

    async getUserByPhone(phone) {
      const row = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as any;
      if (!row) return null;
      return {
        ...toPublicUser(row),
        password: row.password,
        created_at: row.created_at,
      } satisfies StoredUser;
    },

    async getUserById(id) {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
      if (!row) return null;
      return toPublicUser(row);
    },

    async listOtherUsers(currentUserId) {
      const rows = db
        .prepare('SELECT * FROM users WHERE id != ? ORDER BY name ASC')
        .all(currentUserId) as any[];
      return rows.map(toPublicUser);
    },

    async updateUserProfile(userId, { name, bio, avatarUrl, status_emoji, status_text }) {
      const updates: string[] = ['name = ?', 'bio = ?'];
      const params: any[] = [name, bio];
      if (avatarUrl !== undefined && avatarUrl !== null) {
        updates.push('avatar = ?');
        params.push(avatarUrl);
      }
      if (status_emoji !== undefined) {
        updates.push('status_emoji = ?');
        params.push(status_emoji);
      }
      if (status_text !== undefined) {
        updates.push('status_text = ?');
        params.push(status_text);
      }
      if (status_emoji !== undefined || status_text !== undefined) {
        updates.push('status_updated_at = ?');
        params.push(status_emoji || status_text ? now() : null);
      }
      params.push(userId);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      const user = await this.getUserById(userId);
      if (!user) throw new AppError(404, 'Пользователь не найден');
      return user;
    },

    async updateUserStatus(userId, { emoji, text }) {
      const timestamp = emoji || text ? now() : null;
      db.prepare('UPDATE users SET status_emoji = ?, status_text = ?, status_updated_at = ? WHERE id = ?').run(
        emoji || null,
        text || null,
        timestamp,
        userId
      );
      const user = await this.getUserById(userId);
      if (!user) throw new AppError(404, 'Пользователь не найден');
      return user;
    },

    async listChatsForUser(userId) {
      const sql = `
        SELECT
          c.id,
          c.type,
          c.name,
          c.avatar,
          c.description,
          c.owner_id,
          c.created_at,
          cp.last_read_at,
          (SELECT text FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message,
          (SELECT image_url FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message_image,
          (SELECT audio_url FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message_audio,
          (SELECT created_at FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message_time,
          (SELECT id FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message_id,
          (SELECT sender_id FROM messages WHERE chat_id = c.id ORDER BY id DESC LIMIT 1) as last_message_sender_id,
          (SELECT u.name FROM messages m JOIN users u ON m.sender_id = u.id WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) as last_message_sender_name,
          (SELECT u.id FROM chat_participants cp2 JOIN users u ON cp2.user_id = u.id WHERE cp2.chat_id = c.id AND cp2.user_id != ? LIMIT 1) as peer_id,
          (SELECT u.name FROM chat_participants cp2 JOIN users u ON cp2.user_id = u.id WHERE cp2.chat_id = c.id AND cp2.user_id != ? LIMIT 1) as peer_name,
          (SELECT u.avatar FROM chat_participants cp2 JOIN users u ON cp2.user_id = u.id WHERE cp2.chat_id = c.id AND cp2.user_id != ? LIMIT 1) as peer_avatar,
          (SELECT u.status_emoji FROM chat_participants cp2 JOIN users u ON cp2.user_id = u.id WHERE cp2.chat_id = c.id AND cp2.user_id != ? LIMIT 1) as peer_status_emoji,
          (SELECT u.status_text FROM chat_participants cp2 JOIN users u ON cp2.user_id = u.id WHERE cp2.chat_id = c.id AND cp2.user_id != ? LIMIT 1) as peer_status_text,
          (
            SELECT COUNT(*) FROM messages m
            WHERE m.chat_id = c.id
              AND m.sender_id != ?
              AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
          ) as unread
        FROM chats c
        JOIN chat_participants cp ON c.id = cp.chat_id
        WHERE cp.user_id = ?
        ORDER BY COALESCE(last_message_time, c.created_at) DESC
      `;
      const rows = db.prepare(sql).all(userId, userId, userId, userId, userId, userId, userId) as any[];

      return rows.map((r) => {
        const isDirect = r.type === 'direct';
        return {
          id: Number(r.id),
          type: r.type,
          name: isDirect ? r.peer_name ?? r.name ?? 'Чат' : r.name ?? 'Группа',
          avatar: isDirect ? r.peer_avatar ?? r.avatar ?? null : r.avatar ?? null,
          description: r.description ?? null,
          other_user_id: isDirect ? (r.peer_id ? Number(r.peer_id) : undefined) : undefined,
          other_user_status_emoji: isDirect ? r.peer_status_emoji ?? null : null,
          other_user_status_text: isDirect ? r.peer_status_text ?? null : null,
          created_at: r.created_at,
          last_message: r.last_message ?? null,
          last_message_image: r.last_message_image ?? null,
          last_message_audio: r.last_message_audio ?? null,
          last_message_time: r.last_message_time ?? r.created_at,
          last_message_id: r.last_message_id ? Number(r.last_message_id) : null,
          last_message_sender_id: r.last_message_sender_id
            ? Number(r.last_message_sender_id)
            : null,
          last_message_sender_name: r.last_message_sender_name ?? null,
          unread: Number(r.unread || 0),
        } satisfies ChatSummary;
      });
    },

    async getChatDetails(chatId, userId) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этого чата');
      }

      const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId) as any;
      if (!chat) return null;

      const pRows = db
        .prepare(
          `SELECT cp.role, u.id, u.name, u.phone, u.avatar, u.status_emoji, u.status_text
           FROM chat_participants cp
           JOIN users u ON cp.user_id = u.id
           WHERE cp.chat_id = ?`
        )
        .all(chatId) as any[];

      const participants: ChatParticipant[] = pRows.map((r) => {
        const isOwner = Number(chat.owner_id) === Number(r.id);
        return {
          id: Number(r.id),
          name: r.name,
          phone: r.phone,
          avatar: r.avatar ?? null,
          status_emoji: r.status_emoji ?? null,
          status_text: r.status_text ?? null,
          role: isOwner || r.role === 'admin' ? ('admin' as const) : ('member' as const),
        };
      });

      return {
        id: Number(chat.id),
        type: chat.type,
        name: chat.name ?? null,
        avatar: chat.avatar ?? null,
        description: chat.description ?? null,
        owner_id: chat.owner_id ? Number(chat.owner_id) : null,
        created_at: chat.created_at,
        participants,
      };
    },

    async createDirectChat(userId, otherId) {
      if (userId === otherId) throw new AppError(400, 'Нельзя создать чат с самим собой');
      const other = db.prepare('SELECT id FROM users WHERE id = ?').get(otherId);
      if (!other) throw new AppError(404, 'Собеседник не найден');

      const existing = db
        .prepare(
          `SELECT c.id FROM chats c
           JOIN chat_participants p1 ON c.id = p1.chat_id AND p1.user_id = ?
           JOIN chat_participants p2 ON c.id = p2.chat_id AND p2.user_id = ?
           WHERE c.type = 'direct' LIMIT 1`
        )
        .get(userId, otherId) as any;

      if (existing) {
        return { chatId: Number(existing.id) };
      }

      const timestamp = now();
      const chatInfo = db
        .prepare('INSERT INTO chats (type, created_at) VALUES (?, ?)')
        .run('direct', timestamp);
      const chatId = Number(chatInfo.lastInsertRowid);

      db.prepare(
        "INSERT INTO chat_participants (chat_id, user_id, role, last_read_at) VALUES (?, ?, 'admin', ?)"
      ).run(chatId, userId, timestamp);
      db.prepare(
        "INSERT INTO chat_participants (chat_id, user_id, role, last_read_at) VALUES (?, ?, 'member', NULL)"
      ).run(chatId, otherId);

      return { chatId };
    },

    async createGroupChat(userId, name, participantIds) {
      const timestamp = now();
      const chatInfo = db
        .prepare('INSERT INTO chats (type, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
        .run('group', name, userId, timestamp);
      const chatId = Number(chatInfo.lastInsertRowid);

      const otherIds = Array.from(
        new Set(
          participantIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0 && id !== userId)
        )
      );

      const insertStmt = db.prepare(
        'INSERT INTO chat_participants (chat_id, user_id, role, last_read_at) VALUES (?, ?, ?, ?)'
      );
      insertStmt.run(chatId, userId, 'admin', timestamp);

      for (const otherId of otherIds) {
        const u = db.prepare('SELECT id FROM users WHERE id = ?').get(otherId);
        if (u) {
          insertStmt.run(chatId, otherId, 'member', null);
        }
      }

      return { chatId };
    },

    async updateGroup(chatId, userId, { name, description, avatarUrl }) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const updates: string[] = [];
      const params: any[] = [];
      if (name !== undefined) {
        updates.push('name = ?');
        params.push(name.trim());
      }
      if (description !== undefined) {
        updates.push('description = ?');
        params.push(description.trim());
      }
      if (avatarUrl !== undefined) {
        updates.push('avatar = ?');
        params.push(avatarUrl);
      }

      if (updates.length > 0) {
        params.push(chatId);
        db.prepare(`UPDATE chats SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      }

      const details = await this.getChatDetails(chatId, userId);
      if (!details) throw new AppError(404, 'Группа не найдена');
      return details;
    },

    async addGroupParticipants(chatId, userId, participantIds) {
      if (!(await this.isParticipant(chatId, userId))) {
        throw new AppError(403, 'Вы не участник этой группы');
      }

      const existingIds = await this.getChatParticipantIds(chatId);
      const newIds = Array.from(new Set(participantIds.map(Number))).filter(
        (id) => Number.isInteger(id) && id > 0 && !existingIds.includes(id)
      );

      const insertStmt = db.prepare(
        "INSERT INTO chat_participants (chat_id, user_id, role, last_read_at) VALUES (?, ?, 'member', NULL)"
      );
      for (const id of newIds) {
        const u = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
        if (u) {
          insertStmt.run(chatId, id);
        }
      }

      const details = await this.getChatDetails(chatId, userId);
      if (!details) throw new AppError(404, 'Группа не найдена');
      return details;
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

      db.prepare('DELETE FROM chat_participants WHERE chat_id = ? AND user_id = ?').run(
        chatId,
        targetUserId
      );

      const remaining = await this.getChatParticipantIds(chatId);
      if (remaining.length === 0) {
        db.prepare('DELETE FROM chats WHERE id = ?').run(chatId);
        db.prepare('DELETE FROM messages WHERE chat_id = ?').run(chatId);
      }
    },

    async deleteGroup(chatId, userId) {
      const details = await this.getChatDetails(chatId, userId);
      if (!details) throw new AppError(404, 'Группа не найдена');

      const isAdmin = details.owner_id === userId || details.participants.find((p) => p.id === userId)?.role === 'admin';
      if (!isAdmin) {
        throw new AppError(403, 'Только создатель или администратор может удалить группу');
      }

      db.prepare('DELETE FROM chats WHERE id = ?').run(chatId);
      db.prepare('DELETE FROM chat_participants WHERE chat_id = ?').run(chatId);
      db.prepare('DELETE FROM messages WHERE chat_id = ?').run(chatId);
    },

    async isParticipant(chatId, userId) {
      const row = db
        .prepare('SELECT chat_id FROM chat_participants WHERE chat_id = ? AND user_id = ?')
        .get(chatId, userId);
      return !!row;
    },

    async getChatParticipantIds(chatId) {
      const rows = db
        .prepare('SELECT user_id FROM chat_participants WHERE chat_id = ?')
        .all(chatId) as any[];
      return rows.map((r) => Number(r.user_id));
    },

    async getMessageById(messageId) {
      const row = db
        .prepare(
          `SELECT m.*, u.name as sender_name, u.avatar as sender_avatar
           FROM messages m
           JOIN users u ON m.sender_id = u.id
           WHERE m.id = ?`
        )
        .get(messageId) as any;
      if (!row) return null;
      return {
        id: Number(row.id),
        chat_id: Number(row.chat_id),
        sender_id: Number(row.sender_id),
        text: row.text ?? null,
        image_url: row.image_url ?? null,
        audio_url: row.audio_url ?? null,
        audio_duration: row.audio_duration ? Number(row.audio_duration) : null,
        reply_to_id: row.reply_to_id ? Number(row.reply_to_id) : null,
        is_encrypted: !!row.is_encrypted,
        encryption_meta: row.encryption_meta ?? null,
        created_at: row.created_at,
        sender_name: row.sender_name ?? 'Пользователь',
        sender_avatar: row.sender_avatar ?? null,
      };
    },

    async listMessages(chatId, afterId) {
      let sql = `
        SELECT m.*, u.name as sender_name, u.avatar as sender_avatar
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.chat_id = ?
      `;
      const params: any[] = [chatId];
      if (afterId && afterId > 0) {
        sql += ' AND m.id > ?';
        params.push(afterId);
      }
      sql += ' ORDER BY m.id ASC';

      const rows = db.prepare(sql).all(...params) as any[];
      if (!rows.length) return [];

      const messageIds = rows.map((r) => Number(r.id));
      const replyIds = rows
        .map((r) => (r.reply_to_id ? Number(r.reply_to_id) : null))
        .filter((id): id is number => id !== null && id > 0);

      const quotesMap = new Map<number, QuotedMessage>();
      if (replyIds.length > 0) {
        const placeholders = replyIds.map(() => '?').join(',');
        const qRows = db
          .prepare(
            `SELECT m.id, m.text, m.image_url, m.audio_url, m.sender_id, u.name as sender_name
             FROM messages m
             JOIN users u ON m.sender_id = u.id
             WHERE m.id IN (${placeholders})`
          )
          .all(...replyIds) as any[];
        for (const qr of qRows) {
          quotesMap.set(Number(qr.id), {
            id: Number(qr.id),
            text: qr.text ?? null,
            image_url: qr.image_url ?? null,
            audio_url: qr.audio_url ?? null,
            sender_id: Number(qr.sender_id),
            sender_name: qr.sender_name ?? 'Пользователь',
          });
        }
      }

      const reactionsMap = new Map<number, Map<string, { id: number; name: string }[]>>();
      if (messageIds.length > 0) {
        const placeholders = messageIds.map(() => '?').join(',');
        const rRows = db
          .prepare(
            `SELECT mr.message_id, mr.emoji, mr.user_id, u.name as user_name
             FROM message_reactions mr
             JOIN users u ON mr.user_id = u.id
             WHERE mr.message_id IN (${placeholders})`
          )
          .all(...messageIds) as any[];
        for (const rr of rRows) {
          const mId = Number(rr.message_id);
          if (!reactionsMap.has(mId)) reactionsMap.set(mId, new Map());
          const eMap = reactionsMap.get(mId)!;
          if (!eMap.has(rr.emoji)) eMap.set(rr.emoji, []);
          eMap.get(rr.emoji)!.push({ id: Number(rr.user_id), name: rr.user_name });
        }
      }

      return rows.map((r) => {
        const mId = Number(r.id);
        const rMap = reactionsMap.get(mId);
        const reactions: MessageReactionGroup[] = [];
        if (rMap) {
          for (const [emoji, users] of rMap.entries()) {
            reactions.push({ emoji, count: users.length, users });
          }
        }
        const replyTo = r.reply_to_id ? quotesMap.get(Number(r.reply_to_id)) ?? null : null;

        return {
          id: mId,
          chat_id: Number(r.chat_id),
          sender_id: Number(r.sender_id),
          text: r.text ?? null,
          image_url: r.image_url ?? null,
          audio_url: r.audio_url ?? null,
          audio_duration: r.audio_duration ? Number(r.audio_duration) : null,
          reply_to_id: r.reply_to_id ? Number(r.reply_to_id) : null,
          reply_to: replyTo,
          reactions: reactions.length > 0 ? reactions : undefined,
          is_encrypted: !!r.is_encrypted,
          encryption_meta: r.encryption_meta ?? null,
          created_at: r.created_at,
          sender_name: r.sender_name,
          sender_avatar: r.sender_avatar ?? null,
        } satisfies MessageRecord;
      });
    },

    async createMessage(chatId, senderId, data) {
      const createdAt = now();
      const info = db
        .prepare(
          `INSERT INTO messages (chat_id, sender_id, text, image_url, audio_url, audio_duration, reply_to_id, is_encrypted, encryption_meta, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          chatId,
          senderId,
          data.text ?? null,
          data.imageUrl ?? null,
          data.audioUrl ?? null,
          data.audioDuration ?? null,
          data.replyToId ?? null,
          data.isEncrypted ? 1 : 0,
          data.encryptionMeta ?? null,
          createdAt
        );

      db.prepare(
        'UPDATE chat_participants SET last_read_at = ? WHERE chat_id = ? AND user_id = ?'
      ).run(createdAt, chatId, senderId);

      const sender = (await this.getUserById(senderId)) || { name: 'Пользователь', avatar: null };

      let replyTo: QuotedMessage | null = null;
      if (data.replyToId) {
        const qm = await this.getMessageById(data.replyToId);
        if (qm) {
          replyTo = {
            id: qm.id,
            text: qm.text,
            image_url: qm.image_url,
            audio_url: qm.audio_url,
            sender_id: qm.sender_id,
            sender_name: qm.sender_name,
          };
        }
      }

      return {
        id: Number(info.lastInsertRowid),
        chat_id: chatId,
        sender_id: senderId,
        text: data.text ?? null,
        image_url: data.imageUrl ?? null,
        audio_url: data.audioUrl ?? null,
        audio_duration: data.audioDuration ?? null,
        reply_to_id: data.replyToId ?? null,
        reply_to: replyTo,
        reactions: [],
        is_encrypted: !!data.isEncrypted,
        encryption_meta: data.encryptionMeta ?? null,
        created_at: createdAt,
        sender_name: sender.name,
        sender_avatar: sender.avatar ?? null,
      };
    },

    async toggleReaction(messageId, userId, emoji) {
      const msg = db.prepare('SELECT id, chat_id FROM messages WHERE id = ?').get(messageId) as any;
      if (!msg) throw new AppError(404, 'Сообщение не найдено');

      const existing = db
        .prepare('SELECT id FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
        .get(messageId, userId, emoji) as any;

      if (existing) {
        db.prepare('DELETE FROM message_reactions WHERE id = ?').run(existing.id);
      } else {
        db.prepare(
          'INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)'
        ).run(messageId, userId, emoji, now());
      }

      const rows = db
        .prepare(
          `SELECT mr.emoji, mr.user_id, u.name as user_name
           FROM message_reactions mr
           JOIN users u ON mr.user_id = u.id
           WHERE mr.message_id = ?`
        )
        .all(messageId) as any[];

      const grouped = new Map<string, { id: number; name: string }[]>();
      for (const r of rows) {
        if (!grouped.has(r.emoji)) grouped.set(r.emoji, []);
        grouped.get(r.emoji)!.push({ id: Number(r.user_id), name: r.user_name });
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
      const latest = db
        .prepare('SELECT created_at FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1')
        .get(chatId) as any;
      const readAt = latest?.created_at || now();
      db.prepare(
        'UPDATE chat_participants SET last_read_at = ? WHERE chat_id = ? AND user_id = ?'
      ).run(readAt, chatId, userId);
    },

    async createCall(chatId, callerId, callType, receiverId) {
      const caller = (await this.getUserById(callerId)) || { name: 'Пользователь', avatar: null };
      const timestamp = now();
      const info = db
        .prepare(
          `INSERT INTO calls (chat_id, caller_id, receiver_id, call_type, status, created_at)
           VALUES (?, ?, ?, ?, 'ringing', ?)`
        )
        .run(chatId, callerId, receiverId ?? null, callType, timestamp);

      return {
        id: Number(info.lastInsertRowid),
        chat_id: chatId,
        caller_id: callerId,
        caller_name: caller.name,
        caller_avatar: caller.avatar ?? null,
        receiver_id: receiverId ?? null,
        call_type: callType,
        status: 'ringing',
        created_at: timestamp,
      };
    },

    async updateCallStatus(callId, status, signalData) {
      const timestamp = ['ended', 'declined', 'missed'].includes(status) ? now() : null;
      db.prepare(
        'UPDATE calls SET status = ?, signal_data = COALESCE(?, signal_data), ended_at = COALESCE(?, ended_at) WHERE id = ?'
      ).run(status, signalData ?? null, timestamp, callId);

      const row = db
        .prepare(
          `SELECT c.*, u.name as caller_name, u.avatar as caller_avatar
           FROM calls c
           JOIN users u ON c.caller_id = u.id
           WHERE c.id = ?`
        )
        .get(callId) as any;
      if (!row) throw new AppError(404, 'Звонок не найден');

      return {
        id: Number(row.id),
        chat_id: Number(row.chat_id),
        caller_id: Number(row.caller_id),
        caller_name: row.caller_name ?? 'Пользователь',
        caller_avatar: row.caller_avatar ?? null,
        receiver_id: row.receiver_id ? Number(row.receiver_id) : null,
        call_type: row.call_type as any,
        status: row.status as any,
        signal_data: row.signal_data ?? null,
        created_at: row.created_at,
        ended_at: row.ended_at ?? null,
      };
    },

    async getActiveCall(chatId) {
      const row = db
        .prepare(
          `SELECT c.*, u.name as caller_name, u.avatar as caller_avatar
           FROM calls c
           JOIN users u ON c.caller_id = u.id
           WHERE c.chat_id = ? AND c.status IN ('ringing', 'accepted')
           ORDER BY c.id DESC LIMIT 1`
        )
        .get(chatId) as any;
      if (!row) return null;

      return {
        id: Number(row.id),
        chat_id: Number(row.chat_id),
        caller_id: Number(row.caller_id),
        caller_name: row.caller_name ?? 'Пользователь',
        caller_avatar: row.caller_avatar ?? null,
        receiver_id: row.receiver_id ? Number(row.receiver_id) : null,
        call_type: row.call_type as any,
        status: row.status as any,
        signal_data: row.signal_data ?? null,
        created_at: row.created_at,
        ended_at: row.ended_at ?? null,
      };
    },

    async saveMedia(file: UploadInput, folder: 'messages' | 'avatars' | 'audio') {
      const targetDir = path.join(uploadsDir, folder);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const ext = extensionForMedia(file.mimetype, file.originalname);
      const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const filePath = path.join(targetDir, filename);

      fs.writeFileSync(filePath, file.buffer);
      return `/uploads/${folder}/${filename}`;
    },

    async saveImage(file: UploadInput, folder: 'messages' | 'avatars') {
      return this.saveMedia(file, folder);
    },
  };

  return { store, uploadsDir };
}
