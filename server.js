// ============================================================
//  Laxman Kumar Singh — Portfolio Backend
//  Matches EXACTLY with portfolio.html and admin-panel.html
//  Database: Supabase | Host: Railway
// ============================================================

require('dotenv').config();

const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const jwt       = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { createClient } = require('@supabase/supabase-js');

const app  = express();
const PORT = process.env.PORT || 5000;

// Check required env variables
['SUPABASE_URL','SUPABASE_SERVICE_KEY','ADMIN_PASSWORD','JWT_SECRET'].forEach(k => {
  if (!process.env[k]) { console.error('Missing: ' + k); process.exit(1); }
});

// Supabase
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

// Middleware
app.use(helmet());
app.use(express.json({ limit: '10kb' }));
app.use(cors({ origin: '*', methods: ['GET','POST','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization'] }));

// Rate limits
const contactLimit = rateLimit({ windowMs: 60*60*1000, max: 5, message: { success: false, message: 'Too many messages. Try again after 1 hour.' } });
const loginLimit   = rateLimit({ windowMs: 15*60*1000, max: 10, message: { success: false, message: 'Too many attempts. Try again later.' } });

// JWT check
function checkToken(req, res, next) {
  const h = req.headers['authorization'];
  if (!h || !h.startsWith('Bearer ')) return res.status(401).json({ success: false, message: 'No token. Please login again.' });
  try { req.admin = jwt.verify(h.split(' ')[1], process.env.JWT_SECRET); next(); }
  catch { return res.status(401).json({ success: false, message: 'Session expired. Please login again.' }); }
}

// ── Health ────────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ success: true, message: 'Laxman Portfolio API is running!' }));

app.get('/api/health', async (req, res) => {
  const { error } = await supabase.from('messages').select('id').limit(1);
  res.json({ server: 'Running', database: error ? 'Error: '+error.message : 'Connected' });
});

// ── Contact Form ──────────────────────────────────────────────
// Matches: name, email, project, message fields in portfolio.html
app.post('/api/contact', contactLimit, async (req, res) => {
  try {
    const { name, email, project, message } = req.body;

    if (!name || !email || !message)
      return res.status(400).json({ success: false, message: 'Name, email and message are required.' });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });

    const { error } = await supabase.from('messages').insert([{
      name:       name.trim().slice(0,100),
      email:      email.trim().toLowerCase().slice(0,150),
      project:    (project||'').trim().slice(0,200),
      message:    message.trim().slice(0,2000),
      is_read:    false,
      created_at: new Date().toISOString()
    }]);

    if (error) throw error;

    console.log('New message from: ' + name);
    res.status(201).json({ success: true, message: 'Message sent successfully! I will get back to you soon.' });

  } catch(err) {
    console.error('Contact error:', err.message);
    res.status(500).json({ success: false, message: 'Server error. Please try WhatsApp instead.' });
  }
});

// ── Admin Login ───────────────────────────────────────────────
// Password = ADMIN_PASSWORD in .env = Laxman@2026
app.post('/api/admin/login', loginLimit, (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ success: false, message: 'Password is required.' });
  if (password !== process.env.ADMIN_PASSWORD) {
    console.warn('Wrong password from: ' + req.ip);
    return res.status(401).json({ success: false, message: 'Wrong password. Please try again.' });
  }
  const token = jwt.sign({ admin: true }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ success: true, token });
});

// ── Get All Messages ──────────────────────────────────────────
// Returns: id, name, email, project, message, is_read, created_at
app.get('/api/admin/messages', checkToken, async (req, res) => {
  try {
    const { data, error } = await supabase.from('messages')
      .select('id,name,email,project,message,is_read,created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ success: true, messages: data, total: data.length });
  } catch(err) {
    res.status(500).json({ success: false, message: 'Failed to load messages.' });
  }
});

// ── Stats ─────────────────────────────────────────────────────
// Returns: total, today, week, unread — matches admin-panel.html stats cards
app.get('/api/admin/stats', checkToken, async (req, res) => {
  try {
    const { data, error } = await supabase.from('messages').select('id,is_read,created_at');
    if (error) throw error;
    const now   = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const week  = new Date(today - 6*24*60*60*1000);
    res.json({
      success: true,
      total:   data.length,
      today:   data.filter(m => new Date(m.created_at) >= today).length,
      week:    data.filter(m => new Date(m.created_at) >= week).length,
      unread:  data.filter(m => !m.is_read).length
    });
  } catch(err) {
    res.status(500).json({ success: false, message: 'Failed to load stats.' });
  }
});

// ── Mark Read ─────────────────────────────────────────────────
app.patch('/api/admin/messages/:id/read', checkToken, async (req, res) => {
  try {
    const { error } = await supabase.from('messages').update({ is_read: true }).eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch { res.status(500).json({ success: false, message: 'Failed to mark as read.' }); }
});

// ── Delete One ────────────────────────────────────────────────
app.delete('/api/admin/messages/:id', checkToken, async (req, res) => {
  try {
    const { error } = await supabase.from('messages').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true, message: 'Message deleted.' });
  } catch { res.status(500).json({ success: false, message: 'Failed to delete.' }); }
});

// ── Delete All ────────────────────────────────────────────────
app.delete('/api/admin/messages', checkToken, async (req, res) => {
  try {
    const { error } = await supabase.from('messages').delete().neq('id', 0);
    if (error) throw error;
    res.json({ success: true, message: 'All messages deleted.' });
  } catch { res.status(500).json({ success: false, message: 'Failed to clear.' }); }
});

// Start
app.listen(PORT, () => {
  console.log('=========================================');
  console.log('  Laxman Portfolio API RUNNING!');
  console.log('  Port    : ' + PORT);
  console.log('  Database: Supabase (Online)');
  console.log('  Time    : ' + new Date().toLocaleString());
  console.log('=========================================');
});
