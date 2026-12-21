const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();
app.set('trust proxy', 1);
// On plain http://localhost (the presentation setup) Safari would follow the default
// "upgrade-insecure-requests" rule and try to load the scripts over https, leaving a blank page.
// Those two https-only protections are switched on only when the site is served over https.
const https = process.env.HTTPS === 'true';
app.use(helmet({
  contentSecurityPolicy: { directives: {
    upgradeInsecureRequests: https ? [] : null,
    // The PDF preview shows the generated file from a blob: address inside the page.
    frameSrc: ["'self'", 'blob:'],
    objectSrc: ["'self'", 'blob:'],
  } },
  hsts: https,
}));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
// Express 5 leaves req.body undefined when a request has no body; routes expect an object.
app.use((req, _res, next) => { if (req.body === undefined) req.body = {}; next(); });

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/schools', require('./routes/schools'));
app.use('/api/content', require('./routes/content'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/leave', require('./routes/leave'));
app.use('/api/problems', require('./routes/problems'));
app.use('/api/resources', require('./routes/resources'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/courses', require('./routes/courses'));
app.use('/api/timetables', require('./routes/timetables'));
app.use('/api/planning', require('./routes/planning'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/doc-templates', require('./routes/docTemplates'));
app.use('/api/suggestions', require('./routes/suggestions'));
app.use('/api/ask', require('./routes/ask'));
app.use('/api', notFound);

// In production the built React app is served from the same origin.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use(errorHandler);

module.exports = app;
