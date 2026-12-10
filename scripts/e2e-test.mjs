/* End-to-end test for MasangerECO (works against both server.ts and Vercel api/index.ts) */
import { io } from 'socket.io-client';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures++;
};

// 0. Health check
const health = await fetch(`${BASE}/api/health`).then((r) => r.json());
check(
  'health endpoint ok',
  health.ok === true && !!health.mode && !!health.realtime,
  JSON.stringify(health)
);

const isSocketMode = health.realtime === 'socket.io';

const rnd = Date.now() % 100000;
const phoneA = `79001111${rnd}`;
const phoneB = `79002222${rnd}`;

// 1. Register
const regA = await fetch(`${BASE}/api/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: phoneA, password: 'pass1234', name: 'Анна Садовод' }),
}).then((r) => r.json());
check('register A', !!regA.token && regA.user?.name === 'Анна Садовод');

const regB = await fetch(`${BASE}/api/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: phoneB, password: 'pass1234', name: 'Борис Флорист' }),
}).then((r) => r.json());
check('register B', !!regB.token);

// duplicate phone (normalized) should fail
const dup = await fetch(`${BASE}/api/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: '+7 900 111-' + phoneA.slice(-6), password: 'xxxx', name: 'Dup' }),
}).then(async (r) => ({ status: r.status, body: await r.json() }));
check('duplicate phone rejected', dup.status === 400, JSON.stringify(dup.body));

// 2. Login & /me
const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: phoneA, password: 'pass1234' }),
}).then((r) => r.json());
check('login A', !!login.token);

const badLogin = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: phoneA, password: 'wrong' }),
}).then((r) => r.status);
check('wrong password rejected', badLogin === 400);

const H = (t) => ({ Authorization: `Bearer ${t}` });

const meA = await fetch(`${BASE}/api/auth/me`, { headers: H(regA.token) }).then((r) => r.json());
check('auth/me returns A', meA.user?.id === regA.user.id);

// 3. User Status Feature: Set status for A & B
const statusResA = await fetch(`${BASE}/api/users/status`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ emoji: '🌿', text: 'В теплице №4' }),
}).then((r) => r.json());
check('set user status A', statusResA.user?.status_emoji === '🌿' && statusResA.user?.status_text === 'В теплице №4');

const statusResB = await fetch(`${BASE}/api/users/status`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...H(regB.token) },
  body: JSON.stringify({ emoji: '💼', text: 'На смене' }),
}).then((r) => r.json());
check('set user status B', statusResB.user?.status_emoji === '💼' && statusResB.user?.status_text === 'На смене');

// 4. Users list reflects statuses
const users = await fetch(`${BASE}/api/users`, { headers: H(regA.token) }).then((r) => r.json());
const foundB = users.users?.find((u) => u.id === regB.user.id);
check('users list for A contains B with status', foundB?.status_emoji === '💼' && foundB?.status_text === 'На смене');

// 5. Socket.IO connection
let sockA = null;
let sockB = null;
let gotMsg = null;
if (isSocketMode) {
  sockA = io(BASE, { auth: { token: regA.token }, transports: ['websocket'] });
  sockB = io(BASE, { auth: { token: regB.token }, transports: ['websocket'] });
  const connected = await Promise.all([
    new Promise((res) => sockA.on('connect', () => res(true))),
    new Promise((res) => sockB.on('connect', () => res(true))),
  ]);
  check('sockets connected', connected.every(Boolean));
  gotMsg = new Promise((res) => sockB.on('new_message', (m) => res(m)));
}

// 6. Create direct chat
const chat = await fetch(`${BASE}/api/chats`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ type: 'direct', participantIds: [regB.user.id] }),
}).then((r) => r.json());
check('create direct chat', !!chat.chatId);

// 7. Send text message A -> B
const send = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  method: 'POST',
  headers: H(regA.token),
  body: (() => {
    const f = new FormData();
    f.append('text', 'Привет! Как растут твои томаты?');
    return f;
  })(),
}).then((r) => r.json());
check(
  'send text message',
  !!send.message?.id &&
    send.message.text.includes('томаты') &&
    send.message.sender_name === 'Анна Садовод'
);

if (isSocketMode) {
  const received = await Promise.race([gotMsg, new Promise((r) => setTimeout(() => r(null), 5000))]);
  check('B receives message in realtime', received?.id === send.message.id);
}

// 8. Reactions Feature: Add emoji reaction to message
const reactRes1 = await fetch(`${BASE}/api/chats/${chat.chatId}/messages/${send.message.id}/reactions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regB.token) },
  body: JSON.stringify({ emoji: '👍' }),
}).then((r) => r.json());
check(
  'B reacts with 👍',
  reactRes1.reactions?.some((r) => r.emoji === '👍' && r.count === 1)
);

const reactRes2 = await fetch(`${BASE}/api/chats/${chat.chatId}/messages/${send.message.id}/reactions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ emoji: '👍' }),
}).then((r) => r.json());
check(
  'A reacts with 👍 (count=2)',
  reactRes2.reactions?.find((r) => r.emoji === '👍')?.count === 2
);

// 9. Reply / Quoted Message Feature
const replyForm = new FormData();
replyForm.append('text', 'Отлично растут! Скоро будет урожай.');
replyForm.append('reply_to_id', String(send.message.id));
const replyRes = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  method: 'POST',
  headers: H(regB.token),
  body: replyForm,
}).then((r) => r.json());
check(
  'send reply message with quote',
  !!replyRes.message?.id &&
    replyRes.message.reply_to?.id === send.message.id &&
    replyRes.message.reply_to?.sender_name === 'Анна Садовод'
);

// 10. Voice Message Feature (Audio upload)
const audioBuffer = Buffer.from('FAKE-AUDIO-CONTENT-OPUS-WEBM', 'utf8');
const voiceForm = new FormData();
voiceForm.append('audio', new Blob([audioBuffer], { type: 'audio/webm' }), 'voice.webm');
voiceForm.append('audio_duration', '8');
const voiceRes = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  method: 'POST',
  headers: H(regA.token),
  body: voiceForm,
}).then((r) => r.json());
check(
  'send voice audio message',
  !!voiceRes.message?.id && !!voiceRes.message.audio_url && voiceRes.message.audio_duration === 8
);

// 11. Image message (1x1 PNG)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const imgForm = new FormData();
imgForm.append('text', 'Вот фото');
imgForm.append('image', new Blob([png], { type: 'image/png' }), 'томаты-фото.png');
const imgRes = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  method: 'POST',
  headers: H(regB.token),
  body: imgForm,
});
const imgMsg = await imgRes.json();
check('send image message', imgRes.status === 200 && !!imgMsg.message?.image_url);

// 12. E2EE encrypted message
const e2eeForm = new FormData();
e2eeForm.append('text', '[E2EE-v1:aXZfdGVzdA==:Y2lwaGVydGV4dA==]');
e2eeForm.append('is_encrypted', 'true');
e2eeForm.append('encryption_meta', 'aes-gcm-256');
const e2eeRes = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  method: 'POST',
  headers: H(regA.token),
  body: e2eeForm,
}).then((r) => r.json());
check(
  'send E2EE encrypted message',
  !!e2eeRes.message?.id && e2eeRes.message.is_encrypted === true
);

// 13. Calls API Feature (Audio/Video calling)
const startCall = await fetch(`${BASE}/api/chats/${chat.chatId}/calls`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ call_type: 'video', receiver_id: regB.user.id }),
}).then((r) => r.json());
check('start video call', !!startCall.call?.id && startCall.call.status === 'ringing');

const activeCall = await fetch(`${BASE}/api/chats/${chat.chatId}/calls/active`, {
  headers: H(regB.token),
}).then((r) => r.json());
check('get active call', activeCall.call?.id === startCall.call.id);

const acceptCall = await fetch(`${BASE}/api/calls/${startCall.call.id}`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...H(regB.token) },
  body: JSON.stringify({ status: 'accepted' }),
}).then((r) => r.json());
check('accept call', acceptCall.call?.status === 'accepted');

const endCall = await fetch(`${BASE}/api/calls/${startCall.call.id}`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ status: 'ended' }),
}).then((r) => r.json());
check('end call', endCall.call?.status === 'ended');

// 14. Messages list includes reactions, replies, audio, and encryption flags
const hist = await fetch(`${BASE}/api/chats/${chat.chatId}/messages`, {
  headers: H(regB.token),
}).then((r) => r.json());
check('message history loaded', hist.messages?.length >= 5);
const histMsg1 = hist.messages?.find((m) => m.id === send.message.id);
check('message history contains reactions', histMsg1?.reactions?.some((r) => r.emoji === '👍'));

// 15. Group chat + verify group name is returned in chat list
const phoneC = `79003333${rnd}`;
const regC = await fetch(`${BASE}/api/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: phoneC, password: 'pass1234', name: 'Виктор Технолог' }),
}).then((r) => r.json());
check('register C', !!regC.token);

const group = await fetch(`${BASE}/api/chats`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ type: 'group', name: 'Клуб агрономов', participantIds: [regB.user.id] }),
}).then((r) => r.json());
check('create group chat', !!group.chatId);

const chatsBWithGroup = await fetch(`${BASE}/api/chats`, { headers: H(regB.token) }).then((r) =>
  r.json()
);
const bGroup = chatsBWithGroup.chats?.find((c) => c.id === group.chatId);
check(
  'group chat preserves name in GET /api/chats',
  bGroup?.name === 'Клуб агрономов'
);

// 16. Group details (GET /api/chats/:id)
const groupDetails = await fetch(`${BASE}/api/chats/${group.chatId}`, {
  headers: H(regA.token),
}).then((r) => r.json());
check(
  'get group details and participants',
  groupDetails.chat?.name === 'Клуб агрономов' &&
    groupDetails.chat.participants?.length >= 2 &&
    groupDetails.chat.participants.some((p) => p.id === regA.user.id && p.role === 'admin')
);

// 17. Update group name and description (PUT /api/chats/:id)
const updatedGroup = await fetch(`${BASE}/api/chats/${group.chatId}`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ name: 'Клуб агрономов и селекционеров', description: 'Официальная группа селекции томатов' }),
}).then((r) => r.json());
check(
  'update group name and description',
  updatedGroup.chat?.name === 'Клуб агрономов и селекционеров' &&
    updatedGroup.chat?.description === 'Официальная группа селекции томатов'
);

// 18. Add participant to group (POST /api/chats/:id/participants)
const addMember = await fetch(`${BASE}/api/chats/${group.chatId}/participants`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...H(regA.token) },
  body: JSON.stringify({ participantIds: [regC.user.id] }),
}).then((r) => r.json());
check(
  'add participant to group',
  addMember.chat?.participants?.some((p) => p.id === regC.user.id)
);

// 19. Remove participant from group (DELETE /api/chats/:id/participants/:userId)
const removeMember = await fetch(`${BASE}/api/chats/${group.chatId}/participants/${regC.user.id}`, {
  method: 'DELETE',
  headers: H(regA.token),
}).then((r) => r.json());
check('remove participant from group', removeMember.ok === true);

// 20. Delete group completely (DELETE /api/chats/:id)
const deleteGroup = await fetch(`${BASE}/api/chats/${group.chatId}`, {
  method: 'DELETE',
  headers: H(regA.token),
}).then((r) => r.json());
check('delete group completely', deleteGroup.ok === true);

if (sockA) sockA.close();
if (sockB) sockB.close();

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TESTS FAILED`);
process.exit(failures === 0 ? 0 : 1);
