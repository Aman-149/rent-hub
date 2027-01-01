import { Router, Response } from 'express';
import { db } from '../db/database';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { listingVisibility } from '../utils/visibility';

const router = Router();

// GET /api/favorites
router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

    const favorites = await db.getFavorites(req.user.id);
    const canView = await listingVisibility(req.user);
    const properties = (await Promise.all(favorites.map(async fav => {
      const prop = await db.getPropertyById(fav.propertyId);
      if (!prop || !canView(prop)) return null;
      const landlord = await db.getUserById(prop.landlordId);
      return {
        ...prop,
        isFavorite: true,
        favoritedAt: fav.createdAt,
        landlord: landlord ? {
          id: landlord.id,
          name: landlord.name,
          avatar: landlord.avatar,
          phone: landlord.phone,
          isVerified: landlord.isVerified
        } : null
      };
    }))).filter(Boolean);

    return res.json({ favorites: properties });
  } catch (error) {
    console.error('Get favorites error:', error);
    return res.status(500).json({ error: 'Failed to retrieve favorites.' });
  }
});

// POST /api/favorites/:propertyId
router.post('/:propertyId', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

    const { propertyId } = req.params;
    const property = await db.getPropertyById(propertyId);

    if (!property) {
      return res.status(404).json({ error: 'Property not found.' });
    }

    const isFav = await db.isFavorite(req.user.id, propertyId);
    if (isFav) {
      await db.removeFavorite(req.user.id, propertyId);
      return res.json({ isFavorite: false, message: 'Removed from favorites' });
    } else if (!(await listingVisibility(req.user))(property)) {
      return res.status(404).json({ error: 'Property not found.' });
    } else {
      await db.addFavorite(req.user.id, propertyId);
      return res.json({ isFavorite: true, message: 'Added to favorites' });
    }
  } catch (error) {
    console.error('Toggle favorite error:', error);
    return res.status(500).json({ error: 'Failed to update favorite status.' });
  }
});

// DELETE /api/favorites/:propertyId
router.delete('/:propertyId', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

    const { propertyId } = req.params;
    const removed = await db.removeFavorite(req.user.id, propertyId);

    return res.json({ isFavorite: false, message: removed ? 'Removed from favorites' : 'Property was not in favorites' });
  } catch (error) {
    console.error('Delete favorite error:', error);
    return res.status(500).json({ error: 'Failed to remove favorite.' });
  }
});

export default router;
