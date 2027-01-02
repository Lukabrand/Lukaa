const axios = require('axios');
const { keith } = require('../luka/commandHandler');
const { globalContextInfo } = require('../luka/lib/globalContextInfo');

// ---- Obed Tech API music fallback (apis.obedtech.co.ke) ----
// Fallback only: primary Silva API is always tried first. Obed has no
// key/SLA, so every call is timed out and the audio is size/type checked
// before sending. Note: Obed stream_audio returns an HTML player page,
// not audio, so only the download_audio link from search results is used.
const OBED_API = 'https://apis.obedtech.co.ke/api/v1';
const OBED_MAX_BYTES = 64 * 1024 * 1024; // WhatsApp document-safe ceiling

async function obedSearchFirst(query) {
  const res = await axios.get(`${OBED_API}/youtube/search?q=${encodeURIComponent(query)}`, { timeout: 20000 });
  const results = res.data?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  return results;
}

async function obedAudio(query) {
  // Returns { buffer, title } or null. Throws only on unexpected errors.
  let searchQuery = query;
  const ytId = String(query).match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i)?.[1];
  if (ytId) searchQuery = ytId;
  const results = await obedSearchFirst(searchQuery);
  if (!results) return null;
  const ordered = ytId
    ? [...results.filter(r => r.id === ytId), ...results.filter(r => r.id !== ytId)]
    : results;
  for (const item of ordered.slice(0, 3)) {
    const link = item.download_audio;
    if (!link || !/^https:\/\//i.test(link)) continue;
    try {
      const dl = await axios.get(link, {
        timeout: 90000,
        responseType: 'arraybuffer',
        maxContentLength: OBED_MAX_BYTES,
        maxBodyLength: OBED_MAX_BYTES,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      const type = String(dl.headers?.['content-type'] || '');
      const buffer = Buffer.from(dl.data);
      if (!/audio\/|octet-stream/i.test(type)) continue;
      if (buffer.length < 100 * 1024 || buffer.length > OBED_MAX_BYTES) continue;
      return { buffer, title: item.title || query };
    } catch (e) {
      console.error('Obed fallback download failed:', e.message);
    }
  }
  return null;
}

async function obedSpotifyAudio(query) {
  // Spotify fallback: Obed spotify search -> track title/artist ->
  // Obed YouTube search download_audio (its spotify stream is a player page).
  const res = await axios.get(`${OBED_API}/spotify/search?q=${encodeURIComponent(query)}`, { timeout: 20000 });
  const track = res.data?.results?.[0];
  if (!track) return null;
  const artists = Array.isArray(track.artists) ? track.artists.join(' ') : (track.artist || '');
  const label = `${track.title || track.name || query} ${artists}`.trim();
  const audio = await obedAudio(label);
  if (!audio) return null;
  return { ...audio, title: label, cover: track.cover || track.thumbnail || null, url: track.url || null };
}
// ---- end Obed fallback ----


//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "soundcloud",
  aliases: ["sc", "scdl", "scplay"],
  category: "Downloader",
  description: "Download audio from SoundCloud"
}, async (from, client, conText) => {
  const { q, api, reply, contactMessage } = conText;

  if (!q) return reply("❌ Please provide a song name or SoundCloud link.");

  try {
    let downloadUrl, videoTitle, artistName;

    if (q.includes("soundcloud.com")) {
      // Direct link download
      const dlResponse = await axios.get(`${api}/download/soundcloud?url=${encodeURIComponent(q)}`);
      const result = dlResponse.data;

      if (!result || !result.download) {
        return reply("❌ SoundCloud track not found or no download link available.");
      }

      downloadUrl = result.download; // ✅ Correct key is 'download', not 'stream'
      videoTitle = result.title;
      artistName = result.artist;
    } else {
      // Search flow
      const searchResponse = await axios.get(`${api}/search/soundcloud?q=${encodeURIComponent(q)}`);
      const result = searchResponse.data?.result;

      if (!result || !result.result || result.result.length === 0) {
        return reply("❌ No results found.");
      }

      const topSong = result.result[0];
      videoTitle = topSong.title;
      artistName = topSong.artist;

      const dlResponse = await axios.get(`${api}/download/soundcloud?url=${encodeURIComponent(topSong.url)}`);
      const dlResult = dlResponse.data;

      if (!dlResult || !dlResult.download) {
        return reply("❌ Failed to get download link.");
      }

      downloadUrl = dlResult.download; // ✅ Correct key is 'download'
    }

    if (!downloadUrl) return reply("❌ Failed to extract download link.");

    const fileName = `${videoTitle} - ${artistName}.mp3`.replace(/[^\w\s.-]/gi, '');

    await client.sendMessage(from, {
      audio: { url: downloadUrl },
      mimetype: "audio/mpeg",
      fileName: fileName,
      ptt: false
    }, { quoted: contactMessage });

  } catch (error) {
    console.error("Error during download process:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================

//========================================================================================================================


keith({
  pattern: "apple",
  aliases: ["applemusic", "amsong"],
  category: "Downloader",
}, async (from, client, conText) => {
  const { q, api, reply, contactMessage } = conText;

  if (!q) return reply("❌ Please provide a song name or Apple Music link.");

  try {
    let downloadUrl, videoTitle;

    if (q.includes("music.apple.com") || q.includes("apple.co")) {
      const dlResponse = await axios.get(`${api}/download/apple?url=${encodeURIComponent(q)}`);
      const result = dlResponse.data?.result;

      if (!result || !result.results || result.results.length === 0) {
        return reply("❌ Apple Music track not found.");
      }

      const track = result.results[0];
      downloadUrl = track.download.mp3;
      videoTitle = `${track.title} - ${track.artist}`;
    } else {
      const searchResponse = await axios.get(`${api}/search/apple?q=${encodeURIComponent(q)}`);
      const result = searchResponse.data?.result;

      if (!result || !result.songs || result.songs.length === 0) {
        return reply("❌ No results found.");
      }

      const topSong = result.songs[0];
      videoTitle = `${topSong.name} - ${topSong.artistName}`;

      const dlResponse = await axios.get(`${api}/download/apple?url=${encodeURIComponent(topSong.url)}`);
      const dlResult = dlResponse.data?.result;

      if (!dlResult || !dlResult.results || dlResult.results.length === 0) {
        return reply("❌ Failed to get download link.");
      }

      downloadUrl = dlResult.results[0].download.mp3;
    }

    if (!downloadUrl) return reply("❌ Failed to extract download link.");

    const fileName = `${videoTitle}.mp3`.replace(/[^\w\s.-]/gi, '');

    await client.sendMessage(from, {
      audio: { url: downloadUrl },
      mimetype: "audio/mpeg",
      fileName: fileName,
      ptt: false
    }, { quoted: contactMessage });

  } catch (error) {
    console.error("Error during download process:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================

//========================================================================================================================

//========================================================================================================================


keith({
  pattern: "play",
  aliases: ["ytmp3", "ytmp3doc", "audiodoc", "yta", "song"],
  category: "Downloader",
  description: "Download Video from Youtube"
},
async (from, client, conText) => {
   const { q, mek, api, contactMessage, reply} = conText;

  if (!q) return reply("❌ Provide a song name or YouTube link.\nExample: .play Sauti Sol Sura Yako");

  try {
    let videoUrl;
    let videoTitle;

    if (q.match(/(youtube\.com|youtu\.be)/i)) {
      videoUrl = q;
      const videoId = videoUrl.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i)?.[1];
      if (!videoId) throw new Error("Invalid YouTube link");
      videoTitle = "YouTube Audio";
    } else {
      const searchResponse = await axios.get(`${api}/search/yts?query=${encodeURIComponent(q)}`, { timeout: 30000 });
      const videos = searchResponse.data?.result;
      if (!Array.isArray(videos) || videos.length === 0) throw new Error("No results from primary search");

      const firstVideo = videos[0];
      videoUrl = firstVideo.url;
      videoTitle = firstVideo.title;
    }

    const downloadResponse = await axios.get(`${api}/download/audio?url=${encodeURIComponent(videoUrl)}`, { timeout: 60000 });
    const downloadUrl = downloadResponse.data?.result;
    if (!downloadUrl) throw new Error("Primary download gave no link");

    const fileName = `${videoTitle}.mp3`.replace(/[^\w\s.-]/gi, '');

    await client.sendMessage(from, {
      audio: { url: downloadUrl },
      mimetype: "audio/mpeg",
      fileName
    }, { quoted: contactMessage });

    await client.sendMessage(from, {
      document: { url: downloadUrl },
      mimetype: "audio/mpeg",
      fileName
    }, { quoted: contactMessage });

  } catch (primaryError) {
    console.error("play primary failed, trying Obed fallback:", primaryError.message);
    try {
      const fallback = await obedAudio(q);
      if (!fallback) return reply("❌ Song download failed on both sources. Try another song name or link.");
      const fileName = `${fallback.title}.mp3`.replace(/[^\w\s.-]/gi, '');
      await client.sendMessage(from, {
        audio: fallback.buffer,
        mimetype: "audio/mpeg",
        fileName
      }, { quoted: contactMessage });
      await client.sendMessage(from, {
        document: fallback.buffer,
        mimetype: "audio/mpeg",
        fileName
      }, { quoted: contactMessage });
    } catch (fallbackError) {
      console.error("play Obed fallback failed:", fallbackError.message);
      return reply("❌ Song download failed on both sources. Try again later.");
    }
  }
});

//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================

//========================================================================================================================

//========================================================================================================================


keith({
  pattern: "video",
  aliases: ["ytmp4", "ytmp4doc", "videodoc", "ytv"],
  category: "Downloader",
  description: "Download Video from Youtube"
},
async (from, client, conText) => {
  const { q, mek, api, reply } = conText;

  if (!q) return reply("❌ Tumia: .video jina au link ya YouTube");

  try {
    let videoUrl;
    let videoTitle;

    if (q.match(/(youtube\.com|youtu\.be)/i)) {
      videoUrl = q;
      const videoId = videoUrl.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i)?.[1];
      if (!videoId) return reply("❌ Link ya YouTube si sahihi.");
      videoTitle = "YouTube Video";
    } else {
      const searchResponse = await axios.get(`${api}/search/yts?query=${encodeURIComponent(q)}`);
      const videos = searchResponse.data?.result;
      if (!Array.isArray(videos) || videos.length === 0) return reply("❌ Hakuna video iliyopatikana.");

      const firstVideo = videos[0];
      videoUrl = firstVideo.url;
      videoTitle = firstVideo.title;
    }

    const downloadResponse = await axios.get(`${api}/download/video?url=${encodeURIComponent(videoUrl)}`, { timeout: 60000 });
    const downloadUrl = downloadResponse.data?.result;
    if (!downloadUrl) return reply("❌ API haijatoa link ya video.");

    const fileName = `${videoTitle}.mp4`.replace(/[^\w\s.-]/gi, '');

    await client.sendMessage(from, {
      video: { url: downloadUrl },
      mimetype: "video/mp4",
      fileName
    }, { quoted: mek });

    await client.sendMessage(from, {
      document: { url: downloadUrl },
      mimetype: "video/mp4",
      fileName
    }, { quoted: mek });

  } catch (error) {
    console.error("Video download error:", error.message);
    return reply("❌ Video imeshindikana: " + error.message);
  }
});

//========================================================================================================================

keith({
  pattern: "xxx",
  aliases: ["xnxxvideo", "xnxx"],
  category: "18+",
  description: "Download video from nxx.com (High Quality)"
},
async (from, client, conText) => {
  const { q, mek, reply, api } = conText;

  if (!q) {
    return reply("❌ Provide a video URL or search term.\n\nExample: .nxxvideo https://www.xnxx.com/video-xxx\n.nxxvideo babe");
  }

  try {
    let videoUrl, videoTitle, videoThumbnail, duration, videoInfo;

    if (q.startsWith("http")) {
      const apiUrl = `${api}/download/xnxx?url=${encodeURIComponent(q)}`;
      const response = await axios.get(apiUrl);

      const result = response.data?.result;
      if (!result || !result.files) {
        return reply("❌ Failed to get video data.");
      }

      videoUrl = result.files.high;
      videoTitle = result.title;
      videoThumbnail = result.image;
      duration = result.duration;
      videoInfo = result.info;
    } else {
      const searchUrl = `${api}/search/xnxx?q=${encodeURIComponent(q)}`;
      const searchRes = await axios.get(searchUrl);

      const firstResult = searchRes.data?.result?.[0];
      if (!firstResult) {
        return reply("❌ No videos found for your search.");
      }

      const downloadApi = `${api}/download/xnxx?url=${encodeURIComponent(firstResult.link)}`;
      const downloadRes = await axios.get(downloadApi);

      const result = downloadRes.data?.result;
      if (!result || !result.files) {
        return reply("❌ Failed to get video data.");
      }

      videoUrl = result.files.high;
      videoTitle = result.title;
      videoThumbnail = result.image;
      duration = result.duration;
      videoInfo = result.info;
    }

    if (!videoUrl) {
      return reply("❌ Failed to get video download link.");
    }

    const durationMin = Math.floor(duration / 60);
    const durationSec = duration % 60;
    const durationReadable = `${durationMin}:${durationSec.toString().padStart(2, '0')}`;

    await client.sendMessage(from, {
      video: { url: videoUrl },
      mimetype: "video/mp4",
      fileName: `${videoTitle || "nxx_video"}.mp4`

    }, { quoted: mek });

  } catch (error) {
    console.error("NXX video error:", error);
    reply("❌ Failed to process video request.");
  }
});

//========================================================================================================================

keith({
  pattern: "xvideo",
  aliases: ["porn", "xvideodl"],
  category: "18+",
  description: "Download video from xvideos.com"
},
async (from, client, conText) => {
  const { q, mek, reply, api } = conText;

  if (!q) {
    return reply("❌ Provide a video URL or search term.\n\nExample: .porn porn\n.porn https://www.xvideos.com/video/xxx");
  }

  try {
    let videoUrl, videoTitle, videoThumbnail, duration;

    if (q.startsWith("http")) {

      const apiUrl = `${api}/download/xvideos?url=${encodeURIComponent(q)}`;
      const response = await axios.get(apiUrl);

      videoUrl = response.data?.result?.download_url;
      videoTitle = response.data?.result?.title;
      videoThumbnail = response.data?.result?.thumbnail;
      duration = "Unknown";
    } else {

      const searchUrl = `${api}/search/xvideos?q=${encodeURIComponent(q)}`;
      const searchRes = await axios.get(searchUrl);

      const firstResult = searchRes.data?.result?.[0];
      if (!firstResult) {
        return reply("❌ No videos found for your search.");
      }

      videoTitle = firstResult.title;
      duration = firstResult.duration;
      videoThumbnail = firstResult.thumb;

      const downloadApi = `${api}/download/xvideos?url=${encodeURIComponent(firstResult.url)}`;
      const downloadRes = await axios.get(downloadApi);
      videoUrl = downloadRes.data?.result?.download_url;
    }

    if (!videoUrl) {
      return reply("❌ Failed to get video download link.");
    }

    await client.sendMessage(from, {
      video: { url: videoUrl },
      mimetype: "video/mp4",
      fileName: `${videoTitle || "video"}.mp4`

    }, { quoted: mek });

  } catch (error) {
    console.error("Video error:", error);
    reply("❌ Failed to process video request.");
  }
});

//========================================================================================================================

keith({
  pattern: "hentaivid",
  aliases: ["nsfwvideo", "nsfwvid"],
  category: "18+",
  description: "Download a random video from the list"
},
async (from, client, conText) => {
  const { mek, api } = conText;

  try {
    const response = await axios.get(`${api}/dl/hentaivid`, { timeout: 100000 });
    const videos = response.data?.result;
    if (!Array.isArray(videos) || videos.length === 0) return;

    const pick = videos[Math.floor(Math.random() * videos.length)];
    const videoUrl = pick.media?.video_url || pick.media?.fallback_url;
    if (!videoUrl) return;

    const fileName = `${pick.title}.mp4`.replace(/[^\w\s.-]/gi, '');
    const caption = `🎬 *${pick.title}*\n📁 Category: ${pick.category}\n👁️ Views: ${pick.views_count}\n🔁 Shares: ${pick.share_count}`;

    const contextInfo = {
      ...globalContextInfo,
      externalAdReply: {
        title: pick.title,
        body: `${pick.category} • ${pick.views_count} views`,
        mediaType: 1,
        sourceUrl: pick.link,
        thumbnailUrl: "https://sfmcompile.club/favicon.ico",
        renderLargerThumbnail: false
      }
    };

    await client.sendMessage(from, {
      video: { url: videoUrl },
      mimetype: "video/mp4",
      fileName,
      caption

    }, { quoted: mek });

  } catch (error) {
    console.error("Random video download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "facebook",
  aliases: ["fbdl", "fb"],
  category: "Downloader",
  description: "Download video from Facebook"
},
async (from, client, conText) => {
  const { q, mek, api } = conText;

  if (!q || !q.startsWith("http")) return;

  try {
    const apiUrl = `${api}/download/fbdown?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });
    const result = response.data?.result;

    if (!result?.media?.sd) return;

    await client.sendMessage(from, {
      video: { url: result.media.sd },
      mimetype: "video/mp4"
    }, { quoted: mek });

  } catch (error) {
    console.error("Facebook download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "apk",
  aliases: ["aptoide", "apkdl"],
  category: "Downloader",
  description: "Download APK from Aptoide"
},
async (from, client, conText) => {
  const { q, mek, api } = conText;

  const { reply } = conText;
  if (!q?.trim()) return reply("❌ Tumia: .apk jina la app");

  try {
    // Query Aptoide directly instead of relying on the bot's old proxy.
    const response = await axios.get("https://ws75.aptoide.com/api/7/apps/search", {
      params: { query: q.trim(), limit: 10 }, timeout: 25000
    });
    const apps = response.data?.datalist?.list;
    if (!Array.isArray(apps) || !apps.length) return reply("❌ Hakuna app iliyopatikana.");
    const app = apps.find(item => /^https:\/\//i.test(item.file?.path || ""));
    if (!app) return reply("❌ Link ya APK haijapatikana.");
    const file = app.file;
    const fileName = `${app.name || "app"}.apk`.replace(/[^\w\s.-]/g, "_");
    const caption = `📦 *${app.name || "App"}*\n📦 Package: ${app.package || "N/A"}\n📏 Size: ${file.filesize ? (file.filesize / 1024 / 1024).toFixed(2) + " MB" : "N/A"}\n🔢 Version: ${file.vername || "N/A"}`;
    await client.sendMessage(from, {
      document: { url: file.path },
      mimetype: "application/vnd.android.package-archive", fileName, caption
    }, { quoted: mek });
  } catch (error) {
    console.error("APK download error:", error);
    return reply("❌ Imeshindikana kupakua APK. Jaribu tena baadaye.");
  }
});

//========================================================================================================================

keith({
  pattern: "pinterest",
  aliases: ["pindl"],
  category: "downloader",
  description: "Download media from Pinterest"
},
async (from, client, conText) => {
  const { q, mek, api } = conText;

  if (!q || !q.startsWith("http")) return;

  try {
    const apiUrl = `${api}/download/pindl2?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });
    const result = response.data?.result;

    if (!result?.success || !Array.isArray(result.medias)) return;

    const title = result.title || "Pinterest Media";

    for (const media of result.medias) {
      const { url, extension, videoAvailable } = media;
      if (!url) continue;

      const fileName = `${title}.${extension}`.replace(/[^\w\s.-]/gi, '');
      const mimetype = extension === "mp4" ? "video/mp4" : "image/jpeg";

      await client.sendMessage(from, {
        [videoAvailable ? "video" : "image"]: { url },
        mimetype,
        fileName
      }, { quoted: mek });
    }

  } catch (error) {
    console.error("Pinterest download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "spotify",
  aliases: ["spot", "spdl"],
  category: "Downloader",
  description: "Download track from Spotify"
},
async (from, client, conText) => {
  const { q, mek, api, reply } = conText;

  if (!q) return reply("❌ Provide a song name.\nExample: .spotify Sauti Sol Suzanna");

  try {
    const apiUrl = `${api}/download/spotify?q=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });
    const track = response.data?.result?.track;

    if (!track?.downloadLink) throw new Error("Primary Spotify download gave no link");

    const fileName = `${track.title}.mp3`.replace(/[^\w\s.-]/gi, '');
    const contextInfo = {
      ...globalContextInfo,
      externalAdReply: {
        title: track.title,
        body: `${track.artist} • ${track.duration}`,
        mediaType: 1,
        sourceUrl: track.url,
        thumbnailUrl: track.thumbnail,
        renderLargerThumbnail: false
      }
    };

    await client.sendMessage(from, {
      audio: { url: track.downloadLink },
      mimetype: "audio/mpeg",
      fileName,
      contextInfo
    }, { quoted: mek });

    await client.sendMessage(from, {
      document: { url: track.downloadLink },
      mimetype: "audio/mpeg",
      fileName,
      contextInfo: {
        ...contextInfo,
        externalAdReply: {
          ...contextInfo.externalAdReply,
          body: "Document version - Powered by Silva API"
        }
      }
    }, { quoted: mek });

  } catch (primaryError) {
    console.error("spotify primary failed, trying Obed fallback:", primaryError.message);
    try {
      if (/open\.spotify\.com/i.test(q)) return reply("❌ Spotify link download failed. Try the song name instead: .spotify <song name>");
      const fallback = await obedSpotifyAudio(q);
      if (!fallback) return reply("❌ Spotify download failed on both sources. Try another song name.");
      const fileName = `${fallback.title}.mp3`.replace(/[^\w\s.-]/gi, '');
      await client.sendMessage(from, {
        audio: fallback.buffer,
        mimetype: "audio/mpeg",
        fileName
      }, { quoted: mek });
      await client.sendMessage(from, {
        document: fallback.buffer,
        mimetype: "audio/mpeg",
        fileName
      }, { quoted: mek });
    } catch (fallbackError) {
      console.error("spotify Obed fallback failed:", fallbackError.message);
      return reply("❌ Spotify download failed on both sources. Try again later.");
    }
  }
});

//========================================================================================================================

keith({
  pattern: "mfire",
  aliases: ["mediafire", "mf"],
  category: "Downloader",
  description: "Download file from MediaFire"
},
async (from, client, conText) => {
  const { q, mek, url, api } = conText;

  if (!q || !q.startsWith("http")) return;

  try {
    const apiUrl = `${api}/download/mfire?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });
    const result = response.data?.result;

    if (!result?.dl_link || !result?.fileName) return;

    const fileName = result.fileName.replace(/[^\w\s.-]/gi, '');
    const contextInfo = {
      ...globalContextInfo,
      externalAdReply: {
        title: "MediaFire Download",
        body: `${fileName} • ${result.size}`,
        mediaType: 1,
        sourceUrl: q,
        thumbnailUrl: url,
        renderLargerThumbnail: false
      }
    };

    await client.sendMessage(from, {
      document: { url: result.dl_link },
      mimetype: result.fileType || "application/octet-stream",
      fileName,
      contextInfo
    }, { quoted: mek });

  } catch (error) {
    console.error("MediaFire download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "twitter",
  aliases: ["tw", "twt"],
  category: "Downloader",
  description: "Download video from Twitter"
},
async (from, client, conText) => {
  const { q, mek, api } = conText;

  if (!q || !q.startsWith("http")) return;

  try {
    const apiUrl = `${api}/download/twitter?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });
    const result = response.data?.result;

    await client.sendMessage(from, {
      video: { url: result },
      mimetype: "video/mp4"
    }, { quoted: mek });

  } catch (error) {
    console.error("Twitter download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "soundcloud",
  aliases: ["scdl"],
  category: "Downloader",
  description: "Download track from SoundCloud"
},
async (from, client, conText) => {
  const { q, mek, api } = conText;

  if (!q) return;

  try {
    let trackUrl = q;

    if (!/^https?:\/\/(m\.)?soundcloud\.com\//i.test(q)) {
      const searchRes = await axios.get(`${api}/search/soundcloud?q=${encodeURIComponent(q)}`);
      const topTrack = searchRes.data?.result?.result?.find(x => x.url?.includes("soundcloud.com") && x.timestamp);
      if (!topTrack?.url) return;
      trackUrl = topTrack.url;
    }

    const dlRes = await axios.get(`${api}/download/soundcloud?url=${encodeURIComponent(trackUrl)}`);
    const media = dlRes.data?.data?.medias?.find(m => m.audioAvailable && m.url);
    const track = dlRes.data?.data;

    if (!media?.url) return;

    const fileName = `${track.title}.mp3`.replace(/[^\w\s.-]/gi, '');
    const contextInfo = {
      ...globalContextInfo,
      externalAdReply: {
        title: track.title,
        body: `${track.duration} • SoundCloud`,
        mediaType: 1,
        sourceUrl: track.url,
        thumbnailUrl: track.thumbnail,
        renderLargerThumbnail: false
      }
    };

    await client.sendMessage(from, {
      audio: { url: media.url },
      mimetype: "audio/mpeg",
      fileName,
      contextInfo
    }, { quoted: mek });

    await client.sendMessage(from, {
      document: { url: media.url },
      mimetype: "audio/mpeg",
      fileName,
      contextInfo: {
        ...contextInfo,
        externalAdReply: {
          ...contextInfo.externalAdReply,
          body: "Document version - Powered by Silva API"
        }
      }
    }, { quoted: mek });

  } catch (error) {
    console.error("SoundCloud download error:", error);
  }
});

//========================================================================================================================

keith({
  pattern: "tiktok",
  aliases: ["ttdl", "tt"],
  category: "Downloader",
  description: "Download video from TikTok"
},
async (from, client, conText) => {
  const { q, mek, reply, api } = conText;

  if (!q || !q.startsWith("http")) {
    return reply("❌ Provide a valid TikTok URL.");
  }

  try {
    const apiUrl = `${api}/download/tiktokdl3?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });

    const videoUrl = response.data?.result;
    if (!videoUrl) {
      return reply("❌ No video found for this TikTok link.");
    }

    await client.sendMessage(
      from,
      {
        video: { url: videoUrl },
        mimetype: "video/mp4"
      },
      { quoted: mek }
    );
  } catch (error) {
    console.error("TikTok download error:", error);
    reply("❌ Failed to download TikTok video.");
  }
});

//========================================================================================================================

keith({
  pattern: "instagram",
  aliases: ["insta", "igdl", "ig"],
  category: "Downloader",
  description: "Download video from TikTok"
},
async (from, client, conText) => {
  const { q, mek, reply, api } = conText;

  if (!q || !q.startsWith("http")) {
    return reply("❌ Provide a valid TikTok URL.");
  }

  try {
    const apiUrl = `${api}/download/instagramdl?url=${encodeURIComponent(q)}`;
    const response = await axios.get(apiUrl, { timeout: 100000 });

    const videoUrl = response.data?.result;
    if (!videoUrl) {
      return reply("❌ No video found for this TikTok link.");
    }

    await client.sendMessage(
      from,
      {
        video: { url: videoUrl },
        mimetype: "video/mp4"
      },
      { quoted: mek }
    );
  } catch (error) {
    console.error("TikTok download error:", error);
    reply("❌ Failed to download TikTok video.");
  }
});
//========================================================================================================================

keith({
  pattern: "trailer",
  aliases: ["movietrailer", "filmtrailer", "preview"],
  category: "Movie",
  description: "Search for a movie and send its trailer video"
},
async (from, client, conText) => {
  const { q, mek, reply, api } = conText;

  if (!q) {
    return reply("📌 Usage: trailer <movie name>\nExample: trailer As Good As Dead");
  }

  try {
    // Step 1: Search for movie
    const { data: search } = await axios.get(
      `${api}/moviebox/search?q=${encodeURIComponent(q)}`
    );

    if (!search.status || !search.result?.results?.length) {
      return reply("❌ No movies found for that query.");
    }

    // Pick the first result
    const movie = search.result.results[0];

    // Step 2: Fetch trailer info
    const { data: trailer } = await axios.get(
      `${api}/movie/trailer?q=${encodeURIComponent(movie.url)}`
    );

    if (!trailer.status || !trailer.result?.trailerUrl) {
      return reply("❌ Trailer not available.");
    }

    // Step 3: Send trailer video with rating and type
    await client.sendMessage(from, {
      video: { url: trailer.result.trailerUrl },
      caption: `🎬 *${movie.title}*\n⭐ Rating: ${movie.rating}\n🎞️ Type: ${movie.type}\n\n${trailer.result.description}`
    }, { quoted: mek });

  } catch (err) {
    reply("⚠️ An error occurred while fetching the trailer.");
  }
});
//=====================================================================================================================
