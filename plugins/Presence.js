const { keith } = require('../luka/commandHandler');
const { getPresenceSettings, updatePresenceSettings } = require('../luka/database/presence');

for (const mode of ['typing', 'recording']) {
  keith({
    pattern: mode,
    category: 'Settings',
    description: `Set ${mode} presence for private or group chats`
  }, async (from, client, conText) => {
    const { reply, q, isSuperUser } = conText;
    if (!isSuperUser) return reply('❌ Owner Only Command!');
    const args = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!args.length) {
      const s = await getPresenceSettings();
      return reply(`*Presence*\nPrivate: ${s.privateChat}\nGroup: ${s.groupChat}\n\nUsage: .${mode} private|group|all on|off`);
    }
    const [scope, action] = args;
    if (!['private','group','all'].includes(scope) || !['on','off'].includes(action) || args.length !== 2) {
      return reply(`Usage: .${mode} private|group|all on|off`);
    }
    try {
      const s = await getPresenceSettings();
      const changes = {};
      for (const key of scope === 'all' ? ['privateChat','groupChat'] : [scope === 'private' ? 'privateChat' : 'groupChat']) {
        if (action === 'on') changes[key] = mode;
        else if (s[key] === mode) changes[key] = 'off';
      }
      if (Object.keys(changes).length && !await updatePresenceSettings(changes)) throw new Error('Database update failed');
      return reply(`✅ ${mode}: ${scope} ${action}`);
    } catch (err) {
      return reply(`❌ ${err.message}`);
    }
  });
}
