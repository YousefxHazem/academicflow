require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./app');

async function main() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see .env.example)');
  await mongoose.connect(process.env.MONGODB_URI);
  // SEED_DEMO=1 (used by docker-compose): load the demo data into an empty database, and keep its dates fresh.
  if (process.env.SEED_DEMO === '1') {
    const { User } = require('./models');
    if ((await User.countDocuments()) === 0) await require('./seedData').seedDatabase();
    await require('./seedExtras').keepDemoFresh({ log: console.log });
    await require('./seedTerm').keepTermFresh({ log: console.log });
    await require('./savedAi').applyToLibrary({ log: console.log });
  }
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`AcademicFlow API on http://localhost:${port}`));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
