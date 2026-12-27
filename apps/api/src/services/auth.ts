import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { jwtVerify, SignJWT } from 'jose';
import type { ApiConfig } from '../config.js';
import type { CadenceRepository } from '../db/repository.js';

export interface VerifiedGoogleUser {
  sub: string;
  email: string;
  name: string;
}

export type GoogleTokenVerifier = (idToken: string) => Promise<VerifiedGoogleUser>;

export function createGoogleVerifier(config: ApiConfig): GoogleTokenVerifier {
  const client = new OAuth2Client();

  return async (idToken: string): Promise<VerifiedGoogleUser> => {
    if (config.allowDevAuthBypass && idToken.startsWith('dev:')) {
      const email = idToken.slice(4).trim() || 'dev@cadence.local';
      return {
        sub: `dev-${email}`,
        email,
        name: email.split('@')[0] || 'Developer',
      };
    }

    if (config.googleClientIds.length === 0) {
      throw new Error('GOOGLE_CLIENT_ID is not configured on the server.');
    }

    const ticket = await client.verifyIdToken({
      idToken,
      audience: config.googleClientIds,
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) {
      throw new Error('Invalid Google ID token payload.');
    }

    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name || payload.email.split('@')[0] || 'User',
    };
  };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export class AuthService {
  private readonly accessKey: Uint8Array;
  private readonly refreshKey: Uint8Array;

  constructor(
    private readonly config: ApiConfig,
    private readonly repo: CadenceRepository,
  ) {
    this.accessKey = new TextEncoder().encode(config.jwtAccessSecret);
    this.refreshKey = new TextEncoder().encode(config.jwtRefreshSecret);
  }

  async issueTokenPair(userId: string): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = await new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.accessKey);

    const tokenId = crypto.randomUUID();
    const refreshToken = await new SignJWT({ typ: 'refresh', jti: tokenId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(this.refreshKey);

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await this.repo.saveRefreshToken(tokenId, userId, hashToken(refreshToken), expiresAt);

    return { accessToken, refreshToken };
  }

  async verifyAccessToken(token: string): Promise<{ userId: string }> {
    const { payload } = await jwtVerify(token, this.accessKey);
    if (payload.typ !== 'access' || !payload.sub) {
      throw new Error('Invalid access token');
    }
    return { userId: payload.sub };
  }

  async rotateRefreshToken(rawRefreshToken: string): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
    const { payload } = await jwtVerify(rawRefreshToken, this.refreshKey);
    if (payload.typ !== 'refresh' || !payload.sub) {
      throw new Error('Invalid refresh token');
    }
    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.repo.findValidRefreshToken(tokenHash);
    if (!stored || stored.userId !== payload.sub) {
      throw new Error('Refresh token revoked or expired');
    }
    await this.repo.revokeRefreshToken(stored.id);
    const pair = await this.issueTokenPair(stored.userId);
    return { ...pair, userId: stored.userId };
  }
}
