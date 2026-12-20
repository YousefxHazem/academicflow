// Runs AcademicFlow on this computer only (http://localhost:5000) with a database
// saved in the "data" folder, so everything you create is still there next time.
// No MongoDB installation, no Atlas account and no publishing needed.
//
//   npm run local          start (demo data is loaded the first time only)
//   npm run local:reset    wipe the saved data and load fresh demo data
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { seedDatabase } = require('./seedData');

const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'db');
const RESET = process.argv.includes('--reset');

(async () => {
  process.env.JWT_SECRET ||= 'local-presentation-secret-' + require('os').hostname();
  process.env.BCRYPT_ROUNDS ||= '10';

  if (RESET && fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const mongo = await MongoMemoryServer.create({
    instance: { dbPath: DATA_DIR, storageEngine: 'wiredTiger', port: 27027 },
  });
  await mongoose.connect(mongo.getUri('academicflow'));

  const { User } = require('./models');
  if ((await User.countDocuments()) === 0) {
    console.log('First start: loading demo data...');
    await seedDatabase();
  } else {
    console.log('Using your saved data (run "npm run local:reset" for fresh demo data).');
    // Data saved before term planning existed gets the demo calendar, timetables and plans once.
    await require('./seedPlanning').ensurePlanningDemo({ log: console.log });
    await require('./seedTerm').ensureTermDemo({ log: console.log });
    await require('./seedNotices').ensureNoticesDemo({ log: console.log });
    await require('./seedExtras').ensureRichDemo({ log: console.log });
  }
  // Every start: attendance up to today and upcoming leave, so the demo never looks out of date.
  await require('./seedExtras').keepDemoFresh({ log: console.log });
  await require('./seedTerm').keepTermFresh({ log: console.log });
  await require('./savedAi').applyToLibrary({ log: console.log });

  const app = require('./app');
  const port = process.env.PORT || 5000;
  const url = `http://localhost:${port}`;
  const server = app.listen(port, () => {
    console.log(`\nAcademicFlow is running at ${url}`);
    const ai = require('./services/claude').provider();
    console.log({ claude: 'AI content: Claude API (needs internet).', gemini: 'AI content: Google Gemini API (needs internet).',
      offline: 'AI content: offline sample mode (no API key in server/.env).' }[ai]);
    console.log('Keep this window open. Press Ctrl+C to stop.\n');
    if (!process.argv.includes('--no-open')) {
      const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
      exec(`${cmd} ${url}`, () => {});
    }
  });

  const stop = async () => {
    server.close();
    await mongoose.disconnect();
    await mongo.stop({ doCleanup: false }); // keep the data folder
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
})().catch((e) => {
  if (String(e.message).includes('EADDRINUSE')) console.error('Port 5000 or 27027 is already in use. Close the other AcademicFlow window first.');
  else console.error(e);
  process.exit(1);
});
