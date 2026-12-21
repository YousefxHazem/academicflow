// Live online demo (used by Dockerfile.render on Render's free plan).
// Starts a small MongoDB inside the same container, loads the demo data and serves the app.
// Nothing is kept between restarts, so every visitor starts from a clean demo.
require('dotenv').config();
const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  process.env.JWT_SECRET ||= crypto.randomBytes(32).toString('hex');
  process.env.BCRYPT_ROUNDS ||= '10';

  const mongo = await MongoMemoryServer.create({
    instance: { args: ['--wiredTigerCacheSizeGB', '0.25'] },
  });
  await mongoose.connect(mongo.getUri('academicflow'));

  await require('./seedData').seedDatabase();
  await require('./seedExtras').keepDemoFresh({ log: console.log });
  await require('./seedTerm').keepTermFresh({ log: console.log });
  await require('./savedAi').applyToLibrary({ log: console.log });

  const app = require('./app');
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`AcademicFlow live demo on port ${port}`));
})().catch((e) => { console.error(e); process.exit(1); });
