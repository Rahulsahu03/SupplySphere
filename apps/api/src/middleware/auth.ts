import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  supplierId: string | null;
  approvalLimit: string | null;
  permissions: string[];
  plantIds: string[];
  warehouseIds: string[];
  departmentIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  type: 'access' | 'refresh';
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.accessToken;
    if (!token) {
      throw new UnauthorizedError('Missing access token');
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
    if (decoded.type !== 'access') {
      throw new UnauthorizedError('Invalid token type');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        role: {
          include: {
            rolePermissions: { include: { permission: true } },
          },
        },
        scopes: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account inactive or not found');
    }

    const effectiveLimit = user.approvalLimit ?? user.role.approvalLimit;

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      supplierId: user.supplierId,
      approvalLimit: effectiveLimit ? effectiveLimit.toString() : null,
      permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
      plantIds: user.scopes.map((s) => s.plantId).filter((v): v is string => Boolean(v)),
      warehouseIds: user.scopes.map((s) => s.warehouseId).filter((v): v is string => Boolean(v)),
      departmentIds: user.scopes.map((s) => s.departmentId).filter((v): v is string => Boolean(v)),
    };
    next();
  } catch (err) {
    if (err instanceof UnauthorizedError) return next(err);
    next(new UnauthorizedError('Invalid or expired access token'));
  }
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!req.user.permissions.includes(permission)) {
      return next(new ForbiddenError(`Missing required permission: ${permission}`));
    }
    next();
  };
}

export function requireRoles(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError(`Role ${req.user.role} is not permitted for this operation`));
    }
    next();
  };
}

export function assertWarehouseScope(user: AuthUser, warehouseId: string) {
  // Finance Officer has enterprise-wide read/approval; scoped operational roles must match assigned warehouses if scopes exist
  if (user.role === 'FINANCE_OFFICER') return;
  if (user.warehouseIds.length > 0 && !user.warehouseIds.includes(warehouseId)) {
    throw new ForbiddenError('Access denied for the requested warehouse scope');
  }
}

export function assertPlantScope(user: AuthUser, plantId: string) {
  if (user.role === 'FINANCE_OFFICER') return;
  if (user.plantIds.length > 0 && !user.plantIds.includes(plantId)) {
    throw new ForbiddenError('Access denied for the requested plant scope');
  }
}
