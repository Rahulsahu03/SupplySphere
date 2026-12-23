import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { authenticate, requirePermission } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/profile', async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        approvalLimit: true,
        createdAt: true,
        role: { select: { name: true, description: true, approvalLimit: true } },
        supplier: { select: { id: true, code: true, name: true } },
        scopes: {
          include: {
            plant: { select: { id: true, code: true, name: true } },
            warehouse: { select: { id: true, code: true, name: true } },
            department: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
    res.json({ success: true, data: user, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        approvalLimit: true,
        role: { select: { name: true } },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, data: users, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
