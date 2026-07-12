import { Router } from 'express';
import { login, logout, session } from '../controllers/authController.js';

const router = Router();

router.post('/api/login.php', login);
router.post('/api/logout.php', logout);
router.all('/api/session.php', session);

export default router;
