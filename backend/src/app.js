const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { authenticate } = require('./middleware/auth');
const { HttpError } = require('./utils');

const app = express();
app.use(helmet());
app.use(express.json({ limit: '200kb' }));

// Product photos. The file names are random, and they are only pictures of shoes, so no sign-in is needed to load them.
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { maxAge: '7d', index: false }));
app.use('/uploads', (req, res) => res.status(404).end());

app.use('/api/auth', require('./routes/auth'));
app.use('/api/stock', authenticate, require('./routes/stock'));
app.use('/api/invoices', authenticate, require('./routes/invoices'));
app.use('/api/reports', authenticate, require('./routes/reports'));
app.use('/api/users', authenticate, require('./routes/users'));
app.use('/api/roles', authenticate, require('./routes/roles'));
app.use('/api/settings', authenticate, require('./routes/settings'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// In production the built React app is served by this same server.
const dist = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That name or email is already in use' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too big' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

module.exports = app;
