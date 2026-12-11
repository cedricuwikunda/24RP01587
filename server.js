const path = require('path');
const express = require('express');
const session = require('express-session');
const dotenv = require('dotenv');

dotenv.config();

const { testConnection } = require('./config/db');
const { UPLOAD_ROOT } = require('./middleware/upload');

const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const interactionRoutes = require('./routes/interactions');
const adminRoutes = require('./routes/admin');
const supervisorRoutes = require('./routes/supervisor');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'rp-musanze-fyp-24RP01587-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 8 // 8 hours
    }
  })
);

// Serve uploaded dissertations, source code archives, and attachments
app.use('/uploads', express.static(UPLOAD_ROOT));
app.use('/uploads', (req, res) => {
  res.status(404).json({ error: 'Uploaded file not found.' });
});

// Serve static Web UI
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
app.get('/api/health', async (req, res) => {
  try {
    await testConnection();
    res.json({ ok: true, database: 'connected', project: '24RP01587 - RP/FYP PORTAL' });
  } catch (err) {
    res.status(500).json({ ok: false, database: 'disconnected', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects', interactionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/supervisor', supervisorRoutes);

// Fallback to index.html for browser navigation
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: `File upload error: ${err.message}` });
  }
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error.'
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`RP Musanze FYP Portal (24RP01587) running on http://localhost:${PORT}`);
  });
}

module.exports = app;
