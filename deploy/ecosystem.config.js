// pm2 start deploy/ecosystem.config.js
module.exports = {
  apps: [{ name: 'academicflow', cwd: './server', script: 'src/server.js', instances: 1, env: { NODE_ENV: 'production' } }],
};
