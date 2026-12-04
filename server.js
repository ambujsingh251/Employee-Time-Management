require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  department: { type: String, default: 'General', trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['admin', 'employee'], default: 'employee' }
}, { timestamps: true });

const entrySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clockIn: { type: Date, required: true },
  clockOut: { type: Date, default: null },
  durationMinutes: { type: Number, default: 0 }
}, { timestamps: true });

entrySchema.index({ user: 1, clockIn: -1 });
entrySchema.index({ user: 1, clockOut: 1 });
entrySchema.index({ user: 1 }, { unique: true, partialFilterExpression: { clockOut: null } });

const User = mongoose.model('User', userSchema);
const TimeEntry = mongoose.model('TimeEntry', entrySchema);

function createToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, JWT_SECRET, { expiresIn: '8h' });
}

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    department: user.department,
    role: user.role
  };
}

function auth(requiredRole) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ message: 'Please log in first.' });

    try {
      const payload = jwt.verify(header.slice(7), JWT_SECRET);
      const user = await User.findById(payload.id);
      if (!user) return res.status(401).json({ message: 'Account not found.' });
      if (requiredRole && user.role !== requiredRole) return res.status(403).json({ message: 'Admin access required.' });
      req.user = user;
      next();
    } catch (error) {
      return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
    }
  };
}

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { name, email, password, department } = req.body;
    if (!name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ message: 'Name, email and password are required.' });
    }
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters.' });

    const existing = await User.findOne({ email: email.trim().toLowerCase() });
    if (existing) return res.status(409).json({ message: 'An account with this email already exists.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, department: department || 'General', passwordHash });
    res.status(201).json({ token: createToken(user), user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required.' });
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Incorrect email or password.' });
    }
    res.json({ token: createToken(user), user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/me', auth(), (req, res) => res.json({ user: publicUser(req.user) }));

app.get('/api/time/status', auth(), async (req, res, next) => {
  try {
    const active = await TimeEntry.findOne({ user: req.user._id, clockOut: null }).sort({ clockIn: -1 });
    res.json({ active });
  } catch (error) { next(error); }
});

app.post('/api/time/clock-in', auth(), async (req, res, next) => {
  try {
    const active = await TimeEntry.findOne({ user: req.user._id, clockOut: null });
    if (active) return res.status(409).json({ message: 'You are already clocked in.' });
    const entry = await TimeEntry.create({ user: req.user._id, clockIn: new Date() });
    res.status(201).json({ entry });
  } catch (error) { next(error); }
});

app.post('/api/time/clock-out', auth(), async (req, res, next) => {
  try {
    const entry = await TimeEntry.findOne({ user: req.user._id, clockOut: null }).sort({ clockIn: -1 });
    if (!entry) return res.status(409).json({ message: 'You are not clocked in.' });
    entry.clockOut = new Date();
    entry.durationMinutes = Math.max(0, Math.floor((entry.clockOut - entry.clockIn) / 60000));
    await entry.save();
    res.json({ entry });
  } catch (error) { next(error); }
});

app.get('/api/time/entries', auth(), async (req, res, next) => {
  try {
    const entries = await TimeEntry.find({ user: req.user._id }).sort({ clockIn: -1 }).limit(100);
    res.json({ entries });
  } catch (error) { next(error); }
});

app.get('/api/admin/employees', auth('admin'), async (req, res, next) => {
  try {
    const employees = await User.find({ role: 'employee' }).select('-passwordHash').sort({ name: 1 });
    res.json({ employees });
  } catch (error) { next(error); }
});

app.post('/api/admin/employees', auth('admin'), async (req, res, next) => {
  try {
    const { name, email, department, password } = req.body;
    if (!name?.trim() || !email?.trim() || !password) return res.status(400).json({ message: 'Name, email and temporary password are required.' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const employee = await User.create({ name, email, department: department || 'General', passwordHash, role: 'employee' });
    res.status(201).json({ employee: publicUser(employee) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This email is already registered.' });
    next(error);
  }
});

app.delete('/api/admin/employees/:id', auth('admin'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid employee ID.' });
    const employee = await User.findOneAndDelete({ _id: req.params.id, role: 'employee' });
    if (!employee) return res.status(404).json({ message: 'Employee not found.' });
    await TimeEntry.deleteMany({ user: employee._id });
    res.json({ message: 'Employee removed.' });
  } catch (error) { next(error); }
});

app.get('/api/admin/entries', auth('admin'), async (req, res, next) => {
  try {
    const entries = await TimeEntry.find().populate('user', 'name email department').sort({ clockIn: -1 }).limit(250);
    res.json({ entries });
  } catch (error) { next(error); }
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found.' }));

app.use((error, req, res, next) => {
  if (error.code === 11000) return res.status(409).json({ message: 'That email is already in use.' });
  console.error(error);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

async function start() {
  if (!process.env.MONGO_URI || !JWT_SECRET) {
    throw new Error('MONGO_URI and JWT_SECRET must be set in the .env file.');
  }
  await mongoose.connect(process.env.MONGO_URI);

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.toLowerCase();
    const admin = await User.findOne({ email });
    if (!admin) {
      const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
      await User.create({ name: process.env.ADMIN_NAME || 'Admin', email, passwordHash, role: 'admin' });
      console.log('Admin account created.');
    }
  }

  app.listen(PORT, () => console.log(`TimeTrack Pro is running at http://localhost:${PORT}`));
}

if (require.main === module) {
  start().catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = app;
