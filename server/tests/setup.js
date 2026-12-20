const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mem;
async function start() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-secret';
  process.env.BCRYPT_ROUNDS = '4';
  delete process.env.ANTHROPIC_API_KEY; // always use the offline generator in tests
  delete process.env.GEMINI_API_KEY;
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri('test'));
}
async function stop() {
  await mongoose.disconnect();
  await mem.stop();
}
module.exports = { start, stop };
