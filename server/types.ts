export type StorageMode = 'supabase' | 'sqlite' | 'demo';

export interface PublicUser {
  id: number;
  phone: string;
  name: string;
  bio?: string | null;
  avatar?: string | null;
  status_emoji?: string | null;
  status_text?: string | null;
  status_updated_at?: string | null;
}

export interface StoredUser extends PublicUser {
  password: string;
  created_at?: string;
}

export interface ChatSummary {
  id: number;
  type: 'direct' | 'group';
  name: string | null;
  avatar: string | null;
  description?: string | null;
  other_user_id?: number;
  other_user_status_emoji?: string | null;
  other_user_status_text?: string | null;
  created_at: string;
  last_message: string | null;
  last_message_image: string | null;
  last_message_audio?: string | null;
  last_message_time: string | null;
  last_message_id: number | null;
  last_message_sender_id: number | null;
  last_message_sender_name: string | null;
  unread: number;
}

export interface ChatParticipant {
  id: number;
  name: string;
  phone: string;
  avatar: string | null;
  status_emoji: string | null;
  status_text: string | null;
  role: 'admin' | 'member';
}

export interface ChatDetails {
  id: number;
  type: 'direct' | 'group';
  name: string | null;
  avatar: string | null;
  description?: string | null;
  owner_id?: number | null;
  created_at: string;
  participants: ChatParticipant[];
}

export interface MessageReactionUser {
  id: number;
  name: string;
}

export interface MessageReactionGroup {
  emoji: string;
  count: number;
  users: MessageReactionUser[];
}

export interface QuotedMessage {
  id: number;
  text: string | null;
  image_url: string | null;
  audio_url?: string | null;
  sender_id: number;
  sender_name: string;
}

export interface MessageRecord {
  id: number;
  chat_id: number;
  sender_id: number;
  text: string | null;
  image_url: string | null;
  audio_url?: string | null;
  audio_duration?: number | null;
  reply_to_id?: number | null;
  reply_to?: QuotedMessage | null;
  reactions?: MessageReactionGroup[];
  is_encrypted?: boolean;
  encryption_meta?: string | null;
  created_at: string;
  sender_name: string;
  sender_avatar: string | null;
}

export interface CallRecord {
  id: number;
  chat_id: number;
  caller_id: number;
  caller_name: string;
  caller_avatar: string | null;
  receiver_id?: number | null;
  call_type: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'ended' | 'declined' | 'missed';
  signal_data?: string | null;
  created_at: string;
  ended_at?: string | null;
}

export interface UploadInput {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export interface HealthReport {
  ok: boolean;
  mode: StorageMode;
  persistent: boolean;
  schemaReady: boolean;
  hint?: string;
}

export interface CreateMessageData {
  text?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
  audioDuration?: number | null;
  replyToId?: number | null;
  isEncrypted?: boolean;
  encryptionMeta?: string | null;
}

export interface StorageAdapter {
  readonly mode: StorageMode;
  checkHealth(): Promise<HealthReport>;

  createUser(phone: string, passwordHash: string, name: string): Promise<PublicUser>;
  getUserByPhone(phone: string): Promise<StoredUser | null>;
  getUserById(id: number): Promise<PublicUser | null>;
  listOtherUsers(currentUserId: number): Promise<PublicUser[]>;
  updateUserProfile(
    userId: number,
    data: { name: string; bio: string; avatarUrl: string | null; status_emoji?: string | null; status_text?: string | null }
  ): Promise<PublicUser>;
  updateUserStatus(
    userId: number,
    status: { emoji: string | null; text: string | null }
  ): Promise<PublicUser>;

  listChatsForUser(userId: number): Promise<ChatSummary[]>;
  getChatDetails(chatId: number, userId: number): Promise<ChatDetails | null>;
  createDirectChat(userId: number, otherId: number): Promise<{ chatId: number }>;
  createGroupChat(
    userId: number,
    name: string,
    participantIds: number[]
  ): Promise<{ chatId: number }>;
  updateGroup(
    chatId: number,
    userId: number,
    data: { name?: string; description?: string; avatarUrl?: string | null }
  ): Promise<ChatDetails>;
  addGroupParticipants(
    chatId: number,
    userId: number,
    participantIds: number[]
  ): Promise<ChatDetails>;
  removeGroupParticipant(
    chatId: number,
    userId: number,
    targetUserId: number
  ): Promise<void>;
  deleteGroup(chatId: number, userId: number): Promise<void>;

  isParticipant(chatId: number, userId: number): Promise<boolean>;
  getChatParticipantIds(chatId: number): Promise<number[]>;

  listMessages(chatId: number, afterId?: number): Promise<MessageRecord[]>;
  getMessageById(messageId: number): Promise<MessageRecord | null>;
  createMessage(
    chatId: number,
    senderId: number,
    data: CreateMessageData
  ): Promise<MessageRecord>;
  toggleReaction(
    messageId: number,
    userId: number,
    emoji: string
  ): Promise<{ reactions: MessageReactionGroup[]; messageId: number; chatId: number }>;
  markChatRead(chatId: number, userId: number): Promise<void>;

  createCall(
    chatId: number,
    callerId: number,
    callType: 'audio' | 'video',
    receiverId?: number | null
  ): Promise<CallRecord>;
  updateCallStatus(
    callId: number,
    status: 'accepted' | 'ended' | 'declined' | 'missed',
    signalData?: string | null
  ): Promise<CallRecord>;
  getActiveCall(chatId: number): Promise<CallRecord | null>;

  saveMedia(file: UploadInput, folder: 'messages' | 'avatars' | 'audio'): Promise<string>;
  saveImage(file: UploadInput, folder: 'messages' | 'avatars'): Promise<string>;
}

export class AppError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
};

export function extensionForMedia(mimetype: string, originalname: string): string {
  const fromMime = MIME_EXTENSIONS[mimetype.toLowerCase()];
  if (fromMime) return fromMime;
  const match = originalname.toLowerCase().match(/\.(jpe?g|png|webp|gif|svg|avif|webm|ogg|wav|mp3|m4a|aac|flac)$/);
  return match ? match[0] : (mimetype.startsWith('audio/') ? '.webm' : '.jpg');
}

export function extensionForImage(mimetype: string, originalname: string): string {
  return extensionForMedia(mimetype, originalname);
}
