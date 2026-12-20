// Runs the whole API with a temporary in-memory MongoDB and demo data.
// No Atlas account or .env needed: `npm run dev:memory`.
require('dotenv').config();
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { seedDatabase } = require('./seedData');

(async () => {
  process.env.JWT_SECRET ||= 'dev-only-secret-change-me';
  process.env.BCRYPT_ROUNDS ||= '10';
  const mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri('academicflow'));
  await seedDatabase();
  const app = require('./app');
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`\nAcademicFlow API (in-memory DB) on http://localhost:${port}`));
})().catch((e) => { console.error(e); process.exit(1); });
