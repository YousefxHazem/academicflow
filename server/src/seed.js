require('dotenv').config();
const mongoose = require('mongoose');
const { seedDatabase } = require('./seedData');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await seedDatabase();
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
