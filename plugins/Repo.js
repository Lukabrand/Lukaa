const { keith } = require('../luka/commandHandler');
const axios = require('axios');
const { prepareWAMessageMedia, generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');
const { sendButtons } = require('gifted-btns');
const { globalContextInfo } = require('../luka/lib/globalContextInfo');

// Repository card: use the bot's configured repository and image.
keith({
  pattern: 'repo', aliases: ['script', 'sc'],
  description: 'Show repository information', category: 'General', filename: __filename
}, async (from, client, conText) => {
  const { mek, botname, ownerName, sourceUrl, botPic, reply } = conText;
  try {
    const parsed = new URL(sourceUrl);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' || parts.length !== 2) throw new Error('Invalid GitHub repository URL');
    const owner = parts[0], repo = parts[1].replace(/\.git$/i, '');
    if (!owner || !repo) throw new Error('Invalid GitHub repository URL');
    const url = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    let data = null;
    try {
      data = (await axios.get(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { timeout: 10000, headers: { 'User-Agent': 'SHARK-XMD', 'Accept': 'application/vnd.github+json' } })).data;
    } catch (err) { console.warn('Repo metadata unavailable:', err.response?.status || err.message);  }
    const text = `╭┈〔 *${botname || 'LUKA-XMD'} REPO* 〕\n` +
      `│✧ Name : ${data?.name || repo}\n` +
      `│✧ Owner : ${data?.owner?.login || ownerName || owner}\n` +
      `│✧ Stars : ${data?.stargazers_count ?? 'N/A'} ⭐\n` +
      `│✧ Forks : ${data?.forks_count ?? 'N/A'} 🍴\n` +
      `│✧ Size : ${data?.size != null ? data.size + ' KB' : 'N/A'}\n` +
      `│ _Don't forget_ 🎉\n│ _to fork and star the repo!_ ⭐\n╰─────`;
    const makeUrlButton = (label, target) => ({ name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: label, url: target, merchant_url: target }) });
    const deployUrl = process.env.DEPLOY_URL || `https://heroku.com/deploy?template=${encodeURIComponent(url)}`;
    const publicHost = process.env.RENDER_EXTERNAL_URL || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`) || (process.env.HEROKU_APP_NAME && `https://${process.env.HEROKU_APP_NAME}.herokuapp.com`);
    const pairUrl = process.env.PAIR_URL || process.env.PUBLIC_BOT_URL || publicHost || 'https://host.Lukatech.co.tz';
    const buttons = [makeUrlButton('Deploy Free', deployUrl), makeUrlButton('Fork Repo', url + '/fork')];
    if (pairUrl) {
      try { const u = new URL(pairUrl); if (u.protocol === 'https:') buttons.push(makeUrlButton('Pair Site', u.href)); } catch (_) {}
    }
    const sharp = require('sharp');
    let image;
    for (const pic of [...new Set(['https://files.catbox.moe/9d8obh.jpeg', botPic].filter(Boolean))]) {
      try {
        const raw = (await axios.get(pic, { responseType: 'arraybuffer', timeout: 10000 })).data;
        image = await sharp(Buffer.from(raw)).resize(500, 500, { fit: 'contain', background: '#000000' }).jpeg().toBuffer();
        break;
      } catch (err) { console.warn('Repo image unavailable:', err.message); }
    }
    if (!image) {
      const name = String(botname || 'SHARK-XMD').replace(/[<>&"']/g, '');
      const svg = `<svg width="500" height="500"><rect width="500" height="500" fill="#14243b"/><text x="250" y="250" font-size="32" text-anchor="middle" fill="white">${name}</text></svg>`;
      image = await sharp(Buffer.from(svg)).jpeg().toBuffer();
    }
    const media = await prepareWAMessageMedia({ image }, { upload: client.waUploadToServer });
    const interactive = proto.Message.InteractiveMessage.create({
      header: proto.Message.InteractiveMessage.Header.create({ hasMediaAttachment: true, imageMessage: media.imageMessage }),
      body: proto.Message.InteractiveMessage.Body.create({ text: text + '\n\nRepo: ' + url }),
      footer: proto.Message.InteractiveMessage.Footer.create({ text: botname || 'SHARK-XMD' }),
      nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons })
    });
    const msg = generateWAMessageFromContent(from, { viewOnceMessage: { message: { interactiveMessage: interactive } } }, { userJid: client.user.id, quoted: mek });
    await client.relayMessage(from, msg.message, { messageId: msg.key.id, additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }] });
  } catch (err) {
    console.error('Repo command error:', err.message);
    if (reply) return reply('❌ Repo: ' + err.message);
    return client.sendMessage(from, { text: '❌ Repo: ' + err.message }, { quoted: mek });
  }
});

//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "keithsite",
  aliases: ["keithapk", "siteapk"],
  description: "Send KeithSite APK",
  category: "General",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, botPic } = conText; // botPic should be available in conText

  const apkUrl = "https://keithsite.top/legit.apk";
  const fileName = "KeithSite_v1.0.0.apk";

  try {
    await client.sendMessage(from, {
      document: { url: apkUrl },
      mimetype: "application/vnd.android.package-archive",
      fileName,
      contextInfo: {
        ...globalContextInfo,
        externalAdReply: {
          title: "KeithSite APK",
          body: "",
          mediaType: 1,
          sourceUrl: "https://keithsite.top/",
          thumbnailUrl: botPic,   // pulled from conText
          renderLargerThumbnail: false
        }
      }
    }, { quoted: mek });
  } catch (err) {
    console.error("keithsite APK send error:", err);
    await client.sendMessage(from, { text: "❌ Failed to send APK. " + (err?.message || "Unknown error") }, { quoted: mek });
  }
});
//========================================================================================================================

keith({
  pattern: "pair",
  description: "Pair the bot from the private terminal",
  category: "General",
  filename: __filename
}, async (from, client, conText) => {
  return conText.reply("🔑 Pairing is private. Owner: stop the bot and run npm run pair in your terminal.");
});
//========================================================================================================================

keith({
  pattern: "location",
  aliases: ["pinlocation", "getlocation"],
  category: "General",
  description: "Send a location pin by name",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, q, reply, api } = conText;

  if (!q) {
    return reply("📌 Usage: `.location Nairobi, Kenya`");
  }

  try {
    // Call your API to resolve coordinates
    const apiUrl = `${api}/tools/location?q=${encodeURIComponent(q)}`;
    const { data } = await axios.get(apiUrl, { timeout: 60000 });

    if (!data.status || !data.result?.results?.length) {
      return reply(`❌ Could not find location for: ${q}`);
    }

    const loc = data.result.results[0];
    const { lat, lng } = loc.geometry;
    const formatted = loc.formatted || q;

    await client.sendMessage(
      from,
      {
        location: {
          degreesLatitude: lat,
          degreesLongitude: lng,
          name: formatted
        }
      },
      { quoted: mek }
    );
  } catch (err) {
    console.error("Location error:", err);
    reply("❌ Failed to fetch location.");
  }
});
//========================================================================================================================

keith({
  pattern: "copy",
  aliases: ["copied", "cp"],
  description: "Copy quoted message text via button",
  category: "General",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, quotedMsg, reply, botname } = conText;

  if (!quotedMsg) {
    return reply("📌 Reply to a message with `.copy` to generate a copy button.");
  }


  const text = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text;
  if (!text) {
    return reply("❌ Could not extract quoted text.");
  }

  try {
    await sendButtons(client, from, {
      title: "",
      text: "*Tap the button below to copy the quoted text👇.*",
      footer: `> *${botname}*`,
      buttons: [
        {
          name: "cta_copy",
          buttonParamsJson: JSON.stringify({
            display_text: "📋 Copy your Quoted Text",
            id: "copy_text",
            copy_code: text
          })
        }
      ]
    }, { quoted: mek });
  } catch (err) {
    console.error("❌ Copy command failed:", err);
    await client.sendMessage(from, {
      text: "❌ Failed to generate copy button."
    }, { quoted: mek });
  }
});
//========================================================================================================================
//
