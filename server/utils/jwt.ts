import jwt from 'jsonwebtoken';

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is not set. Refusing to start.');
}

const JWT_SECRET: string = process.env.JWT_SECRET;

export interface TokenPayload {
  id: string;
  email: string;
  role: 'renter' | 'landlord' | 'admin';
}

export function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

// Reset tokens are signed with the current password hash, so they cannot be used
// as a login session and stop working as soon as the password changes.
export function generateResetToken(userId: string, passwordHash: string): string {
  return jwt.sign({ id: userId }, JWT_SECRET + passwordHash, { expiresIn: '1h' });
}

/** The user a reset token claims to be for. Unverified until verifyResetToken passes. */
export function readResetTokenUserId(token: string): string | null {
  const payload = jwt.decode(token);
  return payload && typeof payload === 'object' && typeof payload.id === 'string' ? payload.id : null;
}

export function verifyResetToken(token: string, passwordHash: string): boolean {
  try {
    jwt.verify(token, JWT_SECRET + passwordHash);
    return true;
  } catch {
    return false;
  }
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch (err) {
    return null;
  }
}
