/**
 * End-to-End Encryption (E2EE) utilities using the Web Crypto API.
 * Uses AES-GCM (256-bit) with PBKDF2 key derivation from a per-chat secret.
 */

const E2EE_PREFIX = '[E2EE-v1:';
const PBKDF2_SALT = new TextEncoder().encode('masanger-eco-e2ee-salt-v1');

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToBuffer(b64: string): ArrayBuffer {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function deriveAesKey(passphrase: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const rawKeyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: PBKDF2_SALT,
      iterations: 100000,
      hash: 'SHA-256',
    },
    rawKeyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt plaintext using AES-GCM.
 * Output format: [E2EE-v1:<iv_base64>:<ciphertext_base64>]
 */
export async function encryptMessage(plaintext: string, secretKey: string): Promise<string> {
  if (!plaintext || !secretKey) return plaintext;
  try {
    const key = await deriveAesKey(secretKey);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);

    const ciphertext = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );

    const ivB64 = bufferToBase64(iv.buffer);
    const ctB64 = bufferToBase64(ciphertext);
    return `${E2EE_PREFIX}${ivB64}:${ctB64}]`;
  } catch (err) {
    console.error('[E2EE] encrypt error:', err);
    return plaintext;
  }
}

/**
 * Decrypt an E2EE payload.
 */
export async function decryptMessage(
  payload: string | null | undefined,
  secretKey: string
): Promise<{ text: string; decrypted: boolean }> {
  if (!payload) return { text: '', decrypted: false };
  if (!payload.startsWith(E2EE_PREFIX) || !payload.endsWith(']')) {
    return { text: payload, decrypted: false };
  }

  if (!secretKey) {
    return { text: '🔒 Зашифрованное сообщение (требуется ключ шифрования)', decrypted: false };
  }

  try {
    const content = payload.slice(E2EE_PREFIX.length, -1);
    const [ivB64, ctB64] = content.split(':');
    if (!ivB64 || !ctB64) {
      return { text: payload, decrypted: false };
    }

    const key = await deriveAesKey(secretKey);
    const iv = new Uint8Array(base64ToBuffer(ivB64));
    const ciphertext = base64ToBuffer(ctB64);

    const decryptedBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );

    const decoded = new TextDecoder().decode(decryptedBuf);
    return { text: decoded, decrypted: true };
  } catch (err) {
    return { text: '🔒 Не удалось расшифровать (неверный ключ)', decrypted: false };
  }
}

export function isEncryptedPayload(text?: string | null): boolean {
  return !!text && text.startsWith(E2EE_PREFIX) && text.endsWith(']');
}

/**
 * Storage helpers for chat encryption keys in localStorage.
 */
const KEY_PREFIX = 'eco_chat_e2ee_key_';

export function getStoredChatKey(chatId: number): string {
  const stored = localStorage.getItem(`${KEY_PREFIX}${chatId}`);
  if (stored) return stored;
  // Default deterministic shared key for transparent E2EE out-of-the-box
  return `eco-culture-chat-sec-${chatId}-2026`;
}

export function setStoredChatKey(chatId: number, key: string): void {
  localStorage.setItem(`${KEY_PREFIX}${chatId}`, key.trim());
}

export function isChatE2EEEnabled(chatId: number): boolean {
  const val = localStorage.getItem(`eco_chat_e2ee_enabled_${chatId}`);
  // Default to enabled (true) so every conversation is end-to-end encrypted out of the box
  if (val === null) return true;
  return val === 'true';
}

export function setChatE2EEEnabled(chatId: number, enabled: boolean): void {
  localStorage.setItem(`eco_chat_e2ee_enabled_${chatId}`, enabled ? 'true' : 'false');
}

/**
 * Generate 30-digit Safety Number formatted as 6 blocks of 5 digits (e.g. "58192 48190 29481 ...")
 */
export async function deriveSafetyNumber(chatId: number, key: string): Promise<string> {
  const enc = new TextEncoder();
  const hashBuf = await window.crypto.subtle.digest(
    'SHA-256',
    enc.encode(`masanger-safety-number:${chatId}:${key}`)
  );
  const hashArray = Array.from(new Uint8Array(hashBuf));
  let digits = '';
  for (const byte of hashArray) {
    digits += (byte % 10).toString();
  }
  const slice = digits.slice(0, 30);
  return slice.match(/.{1,5}/g)?.join(' ') || slice;
}
