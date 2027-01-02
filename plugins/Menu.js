const { keith } = require('../luka/commandHandler');
const { randomUUID } = require('crypto');
const { prepareWAMessageMedia, generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');
const axios = require('axios');
const sharp = require('sharp');
const MENU_IMAGE = 'https://files.catbox.moe/9d8obh.jpeg';

// Portrait image for menu cards; WhatsApp controls the final bubble width.
// Prefer the configured image; keep a local generated fallback if the host fails.
async function menuCardImage(botPic, botname) {
  for (const url of [...new Set([MENU_IMAGE, botPic].filter(Boolean))]) {
    try {
      const raw = (await axios.get(url, { responseType: 'arraybuffer', timeout: 10000 })).data;
      return await sharp(Buffer.from(raw)).resize(500, 500, { fit: 'contain', background: '#000000' }).jpeg().toBuffer();
    } catch (error) { console.warn('[MENU IMAGE]', error.message); }
  }
  const name = String(botname || 'SHARK-XMD').replace(/[<>&"']/g, '');
  const svg = `<svg width="500" height="500"><rect width="500" height="500" fill="#14243b"/><circle cx="250" cy="205" r="110" fill="#1675b8"/><text x="250" y="230" font-size="70" text-anchor="middle" fill="white">S</text><text x="250" y="390" font-size="32" text-anchor="middle" fill="white">${name}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

async function sendMenuCard(client, from, { text, botPic, sender, botname, quoted }) {
  const image = await menuCardImage(botPic, botname);
  const media = await prepareWAMessageMedia({ image }, { upload: client.waUploadToServer });
  const interactive = proto.Message.InteractiveMessage.create({
    header: proto.Message.InteractiveMessage.Header.create({ hasMediaAttachment: true, imageMessage: media.imageMessage }),
    body: proto.Message.InteractiveMessage.Body.create({ text }),
    footer: proto.Message.InteractiveMessage.Footer.create({ text: botname || 'SHARK-XMD' }),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons: [] }),
    contextInfo: { mentionedJid: sender ? [sender] : [] }
  });
  const msg = generateWAMessageFromContent(from, { viewOnceMessage: { message: { interactiveMessage: interactive } } }, { userJid: client.user.id, quoted });
  await client.relayMessage(from, msg.message, { messageId: msg.key.id, additionalNodes });
  return msg;
}

const activeMenus = new Map();
const commandList = {};
let totalCommands = 0;

//========================================================================================================================
// SHARED HELPERS
//========================================================================================================================

function initializeCommands() {
  if (Object.keys(commandList).length > 0) return;

  const commands = require('../luka/commandHandler').commands;
  totalCommands = commands.filter((cmd) => !cmd.dontAddCommandList).length;

  commands.forEach((cmd) => {
    const category = cmd.category?.toUpperCase() || 'UNCATEGORIZED';
    if (!commandList[category]) commandList[category] = [];
    commandList[category].push(cmd.pattern);
  });

  Object.keys(commandList).forEach((cat) => {
    commandList[cat].sort((a, b) => a.localeCompare(b));
  });
}

function getCategoryText(category) {
  const cmds = commandList[category] || [];
  return (
    `╭────「 ${category} 」───┈⊷\n` +
    `│◦➛╭───────────────\n` +
    cmds.map((cmd, i) => `│◦➛ ${i + 1}. ${cmd}`).join('\n') +
    `\n│◦➛╰─────────────\n` +
    `╰──────────────┈⊷\n\n` +
    `🔢 Total: ${cmds.length} commands`
  );
}

function locationQuoted(pushName) {
  return {
    key: { participant: '0@s.whatsapp.net', remoteJid: 'status@broadcast' },
    message: {
      locationMessage: {
        name: `Hi ${pushName || 'User'}`,
        jpegThumbnail: ''
      }
    }
  };
}

const additionalNodes = [
  {
    tag: "biz",
    attrs: {},
    content: [
      {
        tag: "interactive",
        attrs: { type: "native_flow", v: "1" },
        content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }]
      }
    ]
  }
];

//========================================================================================================================
// MENU 1 (Main Menu Card)
//========================================================================================================================
keith({
  pattern: 'menu',
  aliases: ['help', 'commands', 'cmds', 'start', 'ls'],
  category: 'general',
  description: 'Show main menu and command categories',
  filename: __filename
}, async (from, client, conText) => {
  const { sender, botname, pushName, reply, prefix, expiryDisplay, botPic } = conText;
  initializeCommands();

  const p = prefix || '.';
  const arg = String(conText.args?.[0] || '').toLowerCase();
  const categories = Object.keys(commandList).sort((a, b) => a.localeCompare(b));
  const matchedCategory = categories.find(cat => cat.toLowerCase() === arg);
  if (arg && matchedCategory) {
    return sendMenuCard(client, from, { text: getCategoryText(matchedCategory), botPic, sender, botname, quoted: conText.mek });
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? '🌅 Good Morning' :
    hour < 17 ? '☀️ Good Afternoon' :
    hour < 21 ? '🌆 Good Evening' : '🌙 Good Night';
  const now = new Date();
  const dateTime = now.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true
  });
  const uptime = (() => {
    let seconds = Math.floor(process.uptime());
    const days = Math.floor(seconds / 86400); seconds %= 86400;
    const hours = Math.floor(seconds / 3600); seconds %= 3600;
    const minutes = Math.floor(seconds / 60); seconds %= 60;
    return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`, `${seconds}s`].filter(Boolean).join(' ');
  })();
  const usedMem = process.memoryUsage().rss;
  const totalMem = require('os').totalmem();
  const ramPercent = Math.min(100, Math.round((usedMem / totalMem) * 100));
  const ramBar = '▰'.repeat(Math.round(ramPercent / 10)) + '▱'.repeat(10 - Math.round(ramPercent / 10));
  const displayName = pushName || 'User';
  const name = botname || 'REMOTE-US';

  let menu = `╭══〘〘 *${name}* 〙〙═⊷\n`;
  menu += `┃\n`;
  menu += `┃ 👋 ${greeting}, *${displayName}*\n`;
  menu += `┃ 📅 ${dateTime}\n`;
  menu += `┃\n`;
  menu += `┃ 🟢 Status   : *ONLINE*\n`;
  menu += `┃ 📦 Plugins  : *${totalCommands}*\n`;
  menu += `┃ ⚡ Prefix   : *${p}*\n`;
  menu += `┃ ⏱ Uptime   : *${uptime}*\n`;
  menu += `┃ 🧠 RAM      : *${ramPercent}%* ${ramBar}\n`;
  if (expiryDisplay) menu += `┃ 🔒 Licence  : ${expiryDisplay}\n`;
  menu += `┃\n`;
  menu += `┃ ╭─「 📋 CATEGORIES 」\n`;
  categories.forEach((cat, i) => {
    menu += `┃ ${String(i + 1).padStart(2, '0')}  ${cat}\n`;
  });
  menu += `┃ ╰───────────────\n`;
  menu += `┃\n`;
  menu += `╰═════════════════⊷\n`;
  menu += `     ᴘᴏᴡᴇʀᴇᴅ ʙʏ ʟᴜᴋᴀʙʀᴀɴᴅ`;

  return sendMenuCard(client, from, { text: menu, botPic, sender, botname, quoted: conText.mek });
});

//========================================================================================================================
// MENU 2 (Full Text List with Link Preview)
//========================================================================================================================
keith({
  pattern: "menu2",
  aliases: ["menufull"],
  category: "general",
  description: "Show all commands grouped by category (link preview style)"
}, async (from, client, conText) => {
  const { sender, botname, expiryDisplay, botPic, pushName, reply } = conText;

  initializeCommands();
  const categories = Object.keys(commandList).sort((a, b) => a.localeCompare(b));

  let menuText =
    `╰►Hey, ${pushName || 'User'}\n` +
    `╭───〔 *${botname}* 〕──────┈\n` +
    `├──────────────\n` +
    `│✵│▸ 𝐓𝐎𝐓𝐀𝐋 𝐏𝐋𝐔𝐆𝐈𝐍𝐒: ${totalCommands}\n` +
    `╰──────────────────────⊷\n\n`;

  categories.forEach(cat => {
    menuText += `╭─────「 ${cat} 」───┈⊷\n`;
    menuText += commandList[cat].map(cmd => `││◦➛ ${cmd}`).join("\n");
    menuText += `\n╰──────────────┈⊷\n\n`;
  });

  return sendMenuCard(client, from, { text: menuText.trim(), botPic, sender, botname, quoted: conText.mek });
  try {
    const imgUrl = botPic || 'https://files.catbox.moe/placeholder.jpg';
    const rawBuf = (await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 60000 })).data;

    const resized = await sharp(Buffer.from(rawBuf))
      .resize(736, 1308, { fit: 'cover', position: 'center' }) // Match the original aspect ratio
      .jpeg({ quality: 90 })
      .toBuffer();

    const media = await prepareWAMessageMedia(
      { image: resized },
      { upload: client.waUploadToServer }
    );

    const payload = {
      extendedTextMessage: {
        endCardTiles: [],
        text: menuText.trim(),
        matchedText: "https://host.lukatech.co.ke",
        description: `Powered by ${botname || 'Silva'}`,
        title: botname || 'Menu',
        previewType: 0,
        jpegThumbnail: media.imageMessage.jpegThumbnail,
        thumbnailDirectPath: media.imageMessage.directPath,
        thumbnailSha256: media.imageMessage.fileSha256,
        thumbnailEncSha256: media.imageMessage.fileEncSha256,
        mediaKey: media.imageMessage.mediaKey,
        mediaKeyTimestamp: media.imageMessage.mediaKeyTimestamp,
        thumbnailHeight: 1308,
        thumbnailWidth: 736,
        inviteLinkGroupTypeV2: 0,
        contextInfo: {
          mentionedJid: [sender],
          groupMentions: [],
          statusAttributions: [],
          forwardingScore: 1,
          isForwarded: true
        }
      }
    };

    await client.relayMessage(from, payload, {});
  } catch (err) {
    console.error('menu2 error:', err);
    await reply(`❌ ${err.message}`);
  }
});

//========================================================================================================================
// MENU 3 (Interactive Number Reply)
//========================================================================================================================
keith({
  pattern: "menu3",
  category: "general",
  description: "Interactive category-based menu (reply with number)"
}, async (from, client, conText) => {
  const { sender, botname, botPic, expiryDisplay, pushName } = conText;
  const userId = sender;

  if (activeMenus.has(userId)) {
    const { handler } = activeMenus.get(userId);
    client.ev.off("messages.upsert", handler);
    activeMenus.delete(userId);
  }

  initializeCommands();
  const categories = Object.keys(commandList).sort((a, b) => a.localeCompare(b));

  const menuText = `╰►Hey, ${pushName || 'User'}
╭───〔  *${botname}* 〕──────┈⊷𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭𑲭
├──────────────
│✵│▸ 𝐓𝐎𝐓𝐀𝐋 𝐏𝐋𝐔𝐆𝐈𝐍𝐒: ${totalCommands}
╰──────────────────────⊷

╭───◇ *𝗖𝗔𝗧𝗘𝗚𝗢𝗥𝗜𝗘𝗦* ◇──────┈⊷
│「 Reply with a number below 」
${categories.map((cat, i) => `> │◦➛ ${i + 1}. ${cat}`).join("\n")}
╰─────────────────────┈⊷
`.trim();

  const quoted = locationQuoted(pushName);

  const sentMessage = await client.sendMessage(from, {
    text: menuText,
    mentions: [sender],
    contextInfo: {
      quotedMessage: quoted.message,
      participant: quoted.key.participant,
      stanzaId: 'status@broadcast'
    }
  });

  const replyHandler = async (update) => {
    const message = update.messages?.[0];
    if (!message?.message?.extendedTextMessage || message.key.remoteJid !== from) return;

    const response = message.message.extendedTextMessage;
    const isReplyToMenu = response.contextInfo?.stanzaId === sentMessage.key.id;
    const isReplyToCategory = activeMenus.get(userId)?.lastCategoryMessage === message.key.id;
    if (!isReplyToMenu && !isReplyToCategory) return;

    const userInput = response.text.trim();
    const selectedNumber = parseInt(userInput);

    if (userInput === "0") {
      const quotedMsg = locationQuoted(pushName);
      await sendMenuCard(client, from, { text: menuText, botPic, sender, botname, quoted: quotedMsg });
      activeMenus.set(userId, {
        sentMessage,
        handler: replyHandler,
        lastCategoryMessage: null
      });
      return;
    }

    if (isNaN(selectedNumber) || selectedNumber < 1 || selectedNumber > categories.length) {
      return;
    }

    const categoryName = categories[selectedNumber - 1];
    const commandsText = getCategoryText(categoryName);
    if (!commandsText) return;

    const quotedMsg = locationQuoted(pushName);
    const categoryMessage = await sendMenuCard(client, from, { text: commandsText, botPic, sender, botname, quoted: quotedMsg });

    activeMenus.set(userId, {
      sentMessage,
      handler: replyHandler,
      lastCategoryMessage: categoryMessage.key.id
    });
  };

  client.ev.on("messages.upsert", replyHandler);
  activeMenus.set(userId, {
    sentMessage,
    handler: replyHandler,
    lastCategoryMessage: null
  });

  setTimeout(() => {
    if (activeMenus.has(userId)) {
      client.ev.off("messages.upsert", activeMenus.get(userId).handler);
      activeMenus.delete(userId);
    }
  }, 600000);
});
