const axios = require('axios');
const sharp = require('sharp');

// Accept the same URL or embedded data URI saved by .botpic in Settings.js.
async function loadBotImage(botPic) {
  if (typeof botPic !== 'string' || !botPic.trim()) throw new Error('Bot picture is not set');
  const value = botPic.trim();
  let raw;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(value)) {
    raw = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
  } else if (/^https?:\/\//i.test(value)) {
    raw = Buffer.from((await axios.get(value, { responseType: 'arraybuffer', timeout: 20000 })).data);
  } else {
    throw new Error('Bot picture must be an HTTP URL or image data URI');
  }
  return sharp(raw).resize(500, 500, { fit: 'contain', background: '#000000' }).jpeg({ quality: 90 }).toBuffer();
}
module.exports = { loadBotImage };
