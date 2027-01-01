import { db, Property, User } from '../db/database';

/**
 * Returns a check for which listings `viewer` may see. Hidden from everyone but
 * admins and the owner: listings an administrator took down after a report
 * ("pending_approval"), and all listings of a suspended landlord.
 */
export async function listingVisibility(viewer?: User): Promise<(property: Property) => boolean> {
  const suspended = new Set((await db.getUsers({ status: 'suspended' })).map(u => u.id));
  return property =>
    viewer?.role === 'admin' ||
    viewer?.id === property.landlordId ||
    (property.status !== 'pending_approval' && !suspended.has(property.landlordId));
}
