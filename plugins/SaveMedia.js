const { keith } = require('../luka/commandHandler');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

keith({
  pattern: 'savemedia,save',
  aliases: ['normalmedia'],
  category: 'Owner',
  description: 'Save a replied normal media message'
}, async (from, client, conText) => {
  const { mek, reply, isSuperUser } = conText;
  if (!isSuperUser) return reply('❌ Owner Only Command!');
  const ctx = mek?.message?.extendedTextMessage?.contextInfo;
  const q = ctx?.quotedMessage;
  if (!q) return reply('📌 Reply to a normal media message with .savemedia');
  if (q.viewOnceMessage || q.viewOnceMessageV2 || q.viewOnceMessageV2Extension ||
      Object.values(q).some(v => v && typeof v === 'object' && v.viewOnce)) {
    return reply('❌ View once media is not supported.');
  }
  const type = ['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage'].find(t => q[t]);
  if (!type) return reply('❌ Reply to an image, video, audio, document or sticker.');
  try {
    const key = { remoteJid: from, id: ctx.stanzaId, fromMe: false };
    if (ctx.participant) key.participant = ctx.participant;
    const buffer = await downloadMediaMessage({ key, message: q }, 'buffer', {},
      { reuploadRequest: client.updateMediaMessage, logger: console });
    const m = q[type];
    const kind = type.replace('Message', '');
    const content = { [kind]: buffer };
    if (m.caption && (kind === 'image' || kind === 'video' || kind === 'document')) content.caption = m.caption;
    if (m.mimetype) content.mimetype = m.mimetype;
    if (kind === 'document') content.fileName = m.fileName || 'file';
    await client.sendMessage(from, content, { quoted: mek });
  } catch (err) {
    console.error('savemedia:', err);
    await reply('❌ Failed to retrieve media.');
  }
});
