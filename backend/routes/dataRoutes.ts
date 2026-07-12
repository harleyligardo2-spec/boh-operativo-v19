import { Router } from 'express';
import { proxyHandler } from '../controllers/dataController.js';

const router = Router();

router.post('/api/proxy.php', proxyHandler);

export default router;
