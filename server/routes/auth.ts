import { Router, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { db, User } from '../db/database';
import { generateToken, generateResetToken, readResetTokenUserId, verifyResetToken } from '../utils/jwt';
import { isEmailConfigured, sendEmail } from '../utils/email';
import { isValidEmail } from '../utils/validation';
import { RateLimiter } from '../utils/rateLimit';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

const WINDOW_MS = 15 * 60_000;
// So the reset form cannot be used to flood an inbox.
const resetsPerEmail = new RateLimiter(3, WINDOW_MS);
const resetsPerIp = new RateLimiter(10, WINDOW_MS);
// So passwords cannot be guessed. Counting per address and email together keeps
// a stranger from locking the real owner out. Successful logins are not counted.
const loginsPerAccount = new RateLimiter(10, WINDOW_MS);
const loginsPerIp = new RateLimiter(100, WINDOW_MS);

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role, phone, bio } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Name, email, password, and role are required.' });
    }

    if ([name, password, phone ?? '', bio ?? ''].some(value => typeof value !== 'string') || !name.trim()) {
      return res.status(400).json({ error: 'Name, password, phone, and bio must be text.' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (!['renter', 'landlord'].includes(role)) {
      return res.status(400).json({ error: 'Role must be either renter or landlord.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existingUser = await db.getUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const defaultAvatars = [
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=200&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=200&auto=format&fit=crop&q=80'
    ];
    const randomAvatar = defaultAvatars[Math.floor(Math.random() * defaultAvatars.length)];

    const newUser: User = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      role,
      phone: phone ? phone.trim() : '',
      avatar: randomAvatar,
      bio: bio ? bio.trim() : '',
      isVerified: false,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await db.createUser(newUser);

    const token = generateToken({
      id: newUser.id,
      email: newUser.email,
      role: newUser.role
    });

    const { passwordHash: _, ...safeUser } = newUser;
    return res.status(201).json({
      message: 'Account created successfully',
      token,
      user: safeUser
    });
  } catch (error: any) {
    // Two sign-ups with the same email racing each other (PostgreSQL unique constraint).
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error('Register error:', error);
    return res.status(500).json({ error: 'Failed to create account. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password must be text.' });
    }

    // Counted before the password check, so parallel guesses cannot slip past.
    const ip = String(req.ip);
    const accountKey = `${ip}|${email.trim().toLowerCase()}`;
    if (!loginsPerAccount.allow(accountKey) || !loginsPerIp.allow(ip)) {
      return res.status(429).json({ error: 'Too many failed sign-in attempts. Please wait 15 minutes, or reset your password.' });
    }

    const user = await db.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    loginsPerAccount.reset(accountKey);
    loginsPerIp.undo(ip);

    const token = generateToken({
      id: user.id,
      email: user.email,
      role: user.role
    });

    const { passwordHash: _, ...safeUser } = user;
    return res.json({
      message: 'Logged in successfully',
      token,
      user: safeUser
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error during login.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const { passwordHash: _, ...safeUser } = req.user;
  return res.json({ user: safeUser });
});

// PUT /api/auth/profile
router.put('/profile', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const { name, phone, bio, avatar } = req.body;
    const updates: Partial<User> = {};
    if (name) updates.name = name.trim();
    if (phone !== undefined) updates.phone = phone.trim();
    if (bio !== undefined) updates.bio = bio.trim();
    if (avatar !== undefined) updates.avatar = avatar.trim();

    const updatedUser = await db.updateUser(req.user.id, updates);
    if (!updatedUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { passwordHash: _, ...safeUser } = updatedUser;
    return res.json({ message: 'Profile updated successfully', user: safeUser });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/change-password
router.post('/change-password', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password does not match.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await db.updateUser(req.user.id, { passwordHash });
    return res.json({ message: 'Password updated successfully' });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email is required' });
    }

    // The link is built from configuration only, never from request headers.
    const production = process.env.NODE_ENV === 'production';
    const appUrl = (process.env.FRONTEND_URL || (production ? '' : `http://localhost:${process.env.PORT || 5000}`)).replace(/\/$/, '');
    if (production && (!isEmailConfigured() || !appUrl)) {
      console.error('Password reset requested but BREVO_API_KEY, EMAIL_FROM or FRONTEND_URL is not set.');
      return res.status(503).json({ error: "Password reset by email isn't available yet." });
    }

    const address = email.trim().toLowerCase();
    if (!resetsPerEmail.allow(address) || !resetsPerIp.allow(String(req.ip))) {
      return res.status(429).json({ error: 'Too many reset requests. Please wait 15 minutes and try again.' });
    }

    const user = await db.getUserByEmail(address);
    if (user) {
      const link = `${appUrl}/reset-password#token=${generateResetToken(user.id, user.passwordHash)}`;
      if (isEmailConfigured()) {
        // Not awaited: the response must not take longer for addresses that exist.
        sendEmail(
          user.email,
          'Reset your RentHub password',
          `Hello ${user.name},\n\nOpen this link to choose a new password. It works for 1 hour.\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.`
        ).catch(error => console.error('Password reset email failed:', error));
      } else {
        console.log(`[RentHub] Email is not configured. Password reset link for ${user.email}: ${link}`);
      }
    }

    // Same answer whether or not the account exists.
    return res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const userId = typeof token === 'string' ? readResetTokenUserId(token) : null;
    const user = userId ? await db.getUserById(userId) : undefined;
    if (!user || !verifyResetToken(token, user.passwordHash)) {
      return res.status(400).json({ error: 'This reset link has expired or was already used.' });
    }

    const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
    await db.updateUser(user.id, { passwordHash });
    return res.json({ message: 'Password updated. You can sign in now.' });
  } catch (error) {
    return next(error);
  }
});

export default router;
