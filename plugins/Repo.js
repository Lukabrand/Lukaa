const { keith } = require('../luka/commandHandler');
const axios = require('axios');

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
    } catch (err) { console.warn('[REPO] GitHub metadata:', err.response?.status || err.message); }

    const text = `╭┈〔 *${botname || 'SHARK-XMD'} REPO* 〕\n` +
      `│✧ Name : ${data?.name || repo}\n` +
      `│✧ Owner : ${data?.owner?.login || ownerName || owner}\n` +
      `│✧ Stars : ${data?.stargazers_count ?? 'N/A'} ⭐\n` +
      `│✧ Forks : ${data?.forks_count ?? 'N/A'} 🍴\n` +
      `│✧ Size : ${data?.size != null ? data.size + ' KB' : 'N/A'}\n` +
      `│ _Don't forget_ 🎉\n│ _to fork and star the repo!_ ⭐\n╰─────`;

    const makeUrlButton = (label, target) => ({ name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: label, url: target, merchant_url: target }) });
    const deployUrl = process.env.DEPLOY_URL || `https://heroku.com/deploy?template=${encodeURIComponent(url)}`;
    const publicHost = process.env.RENDER_EXTERNAL_URL || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`) || (process.env.HEROKU_APP_NAME && `https://${process.env.HEROKU_APP_NAME}.herokuapp.com`);
    const pairUrl = process.env.PAIR_URL || process.env.PUBLIC_BOT_URL || publicHost || 'https://host.lukatech.co.tz';
    const buttons = [makeUrlButton('Deploy Free', deployUrl), makeUrlButton('Fork Repo', url + '/fork')];
    try { const u = new URL(pairUrl); if (u.protocol === 'https:') buttons.push(makeUrlButton('Pair Site', u.href)); } catch (_) {}

    const { generateWAMessageFromContent, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
    const interactive = {
      header: { title: botname || 'SHARK-XMD', hasMediaAttachment: false },
      body: { text }, footer: { text: botname || 'SHARK-XMD' },
      nativeFlowMessage: { buttons }
    };

    // Try the configured picture first, then the default picture from settings.
    const defaultPic = require('../luka/settings').botUrl;
    const candidates = [...new Set([botPic, defaultPic, 'https://files.catbox.moe/9d8obh.jpeg'].filter(Boolean))];
    let imageSentSeparately = false;
    for (const imageUrl of candidates) {
      try {
        const response = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 20000, maxContentLength: 12 * 1024 * 1024 });
        const contentType = String(response.headers['content-type'] || '');
        if (!contentType.startsWith('image/')) throw new Error(`URL did not return an image (${contentType || 'unknown content type'})`);
        const media = await prepareWAMessageMedia({ image: Buffer.from(response.data) }, { upload: client.waUploadToServer });
        if (!media?.imageMessage) throw new Error('WhatsApp did not return imageMessage');
        interactive.header = { title: botname || 'SHARK-XMD', hasMediaAttachment: true, imageMessage: media.imageMessage };
        break;
      } catch (err) {
        console.warn('[REPO] Header image failed:', imageUrl, err.message);
        // Keep a visible image even if interactive-message media upload fails.
        if (!imageSentSeparately) {
          try {
            await client.sendMessage(from, { image: { url: imageUrl } }, { quoted: mek });
            imageSentSeparately = true;
          } catch (sendErr) { console.warn('[REPO] Separate image failed:', sendErr.message); }
        }
      }
    }

    const msg = generateWAMessageFromContent(from, {
      viewOnceMessage: { message: {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage: interactive
      } }
    }, { quoted: mek, userJid: client.user?.id });
    await client.relayMessage(from, msg.message, { messageId: msg.key.id });
  } catch (err) {
    console.error('[REPO] Command error:', err);
    if (reply) return reply('❌ Repo: ' + err.message);
    return client.sendMessage(from, { text: '❌ Repo: ' + err.message }, { quoted: mek });
  }
});
