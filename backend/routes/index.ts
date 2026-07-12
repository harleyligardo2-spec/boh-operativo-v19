import { Router } from 'express';
import authRoutes from './authRoutes.js';
import dataRoutes from './dataRoutes.js';

const router = Router();

router.use(authRoutes);
router.use(dataRoutes);

export default router;
