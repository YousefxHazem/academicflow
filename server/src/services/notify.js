// Automatic notices to a teacher. Never stops the action that caused them.
const { Notification } = require('../models');

async function notify({ school, to, kind, title, body = '', link }) {
  try {
    const ids = (Array.isArray(to) ? to : [to]).filter(Boolean);
    if (!ids.length) return null;
    return await Notification.create({ school, kind, title, body, link, recipients: ids.map((user) => ({ user })) });
  } catch { return null; }
}

module.exports = { notify };
