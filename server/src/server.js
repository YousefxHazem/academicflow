require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./app');

async function main() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see .env.example)');
  await mongoose.connect(process.env.MONGODB_URI);
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`AcademicFlow API on http://localhost:${port}`));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
