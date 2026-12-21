import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { shopItemSchema, redemptionStatusSchema } from '../schemas/shop.schema';
import {
  listShopItems,
  listMyRedemptions,
  redeemItem,
  listShopItemsAdmin,
  createShopItem,
  updateShopItem,
  deleteShopItem,
  listRedemptions,
  setRedemptionStatus,
} from '../services/shop.service';

export const shopRouter = Router();
shopRouter.use(requireAuth);
const ADMIN = requireRole('ADMIN');

// ── Student / all ──
shopRouter.get('/', asyncHandler(async (_req, res) => res.json(await listShopItems())));
shopRouter.get('/my-redemptions', asyncHandler(async (req, res) => res.json(await listMyRedemptions(req.user!.id))));
shopRouter.post(
  '/redeem/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await redeemItem(req.user!.id, req.params.id))),
);

// ── Admin ──
shopRouter.get('/items', ADMIN, asyncHandler(async (_req, res) => res.json(await listShopItemsAdmin())));
shopRouter.post(
  '/items',
  ADMIN,
  csrfProtection,
  validate({ body: shopItemSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createShopItem(req.body))),
);
shopRouter.put(
  '/items/:id',
  ADMIN,
  csrfProtection,
  validate({ params: idParamSchema, body: shopItemSchema }),
  asyncHandler(async (req, res) => res.json(await updateShopItem(req.params.id, req.body))),
);
shopRouter.delete(
  '/items/:id',
  ADMIN,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteShopItem(req.params.id))),
);
shopRouter.get('/redemptions', ADMIN, asyncHandler(async (_req, res) => res.json(await listRedemptions())));
shopRouter.patch(
  '/redemptions/:id',
  ADMIN,
  csrfProtection,
  validate({ params: idParamSchema, body: redemptionStatusSchema }),
  asyncHandler(async (req, res) => res.json(await setRedemptionStatus(req.params.id, req.body))),
);
