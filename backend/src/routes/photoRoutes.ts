import { Router, Response, NextFunction } from 'express';
import { authMiddleware, requireRole, AuthenticatedRequest } from '../middlewares/authMiddleware';
import { id, registrationRoles } from '../services/OperationalService';
import { readPhoto } from '../services/PhotoStorage';
import { saveCollaboratorPhoto } from '../services/CollaboratorPhotoService';
export { photoFolder } from '../services/PhotoStorage';
const router = Router();
router.use(authMiddleware);
router.get('/:file', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!/^[a-f0-9-]{36}\.jpg$/.test(req.params.file)) return res.sendStatus(404);
  res.setHeader('Cache-Control', 'private, no-store');
  try { res.type('image/jpeg').send(await readPhoto(req.params.file)); }
  catch (error: any) { if (error.code === 'ENOENT') res.sendStatus(404); else next(error); }
});
router.post('/:colaboradorId', requireRole(registrationRoles), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await saveCollaboratorPhoto(id(req.params.colaboradorId), req.body.imagem, req.user!.id));
  } catch (error) { next(error); }
});
export default router;
