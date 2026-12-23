import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { loginSchema, refreshTokenSchema } from '@supplysphere/validation';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { validateBody } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { UnauthorizedError } from '../lib/errors';
import { recordAudit } from '../services/auditService';

const router = Router();

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(userId: string, email: string, role: string) {
  return jwt.sign({ sub: userId, email, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function signRefreshToken(userId: string, email: string, role: string, familyId: string) {
  return jwt.sign({ sub: userId, email, role, familyId, type: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        role: { include: { rolePermissions: { include: { permission: true } } } },
        scopes: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const familyId = crypto.randomUUID();
    const accessToken = signAccessToken(user.id, user.email, user.role.name);
    const refreshToken = signRefreshToken(user.id, user.email, user.role.name, familyId);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt: new Date(Date.now() + 7 * 86400 * 1000),
      },
    });

    await recordAudit({
      userId: user.id,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      requestId: req.requestId,
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 86400 * 1000,
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role.name,
          supplierId: user.supplierId,
          approvalLimit: (user.approvalLimit ?? user.role.approvalLimit)?.toString() ?? null,
          permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
        },
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', validateBody(refreshTokenSchema), async (req, res, next) => {
  try {
    const rawToken = req.body.refreshToken || req.cookies?.refreshToken;
    if (!rawToken) throw new UnauthorizedError('Refresh token required');

    let decoded: { sub: string; email: string; role: string; familyId: string; type: string };
    try {
      decoded = jwt.verify(rawToken, env.JWT_REFRESH_SECRET) as typeof decoded;
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    if (decoded.type !== 'refresh') throw new UnauthorizedError('Invalid token type');

    const tokenHash = hashToken(rawToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { role: true } } },
    });

    if (!existing) throw new UnauthorizedError('Refresh token not recognized');

    // Reuse detection: if already revoked, revoke entire family
    if (existing.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedError('Refresh token reuse detected; session family revoked');
    }

    if (existing.expiresAt < new Date()) {
      throw new UnauthorizedError('Refresh token expired');
    }

    const newAccessToken = signAccessToken(existing.userId, existing.user.email, existing.user.role.name);
    const newRefreshToken = signRefreshToken(existing.userId, existing.user.email, existing.user.role.name, existing.familyId);

    const newRecord = await prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: hashToken(newRefreshToken),
          familyId: existing.familyId,
          expiresAt: new Date(Date.now() + 7 * 86400 * 1000),
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), replacedBy: created.id },
      });
      return created;
    });

    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 86400 * 1000,
    });

    res.json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        tokenId: newRecord.id,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const rawToken = req.body?.refreshToken || req.cookies?.refreshToken;
    if (rawToken) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(rawToken), userId: req.user!.id },
        data: { revokedAt: new Date() },
      });
    } else {
      // Revoke all active refresh tokens for user
      await prisma.refreshToken.updateMany({
        where: { userId: req.user!.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordAudit({
      userId: req.user!.id,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: req.user!.id,
      requestId: req.requestId,
    });

    res.clearCookie('refreshToken');
    res.json({ success: true, data: { revoked: true }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ success: true, data: req.user, requestId: req.requestId });
});

export default router;
