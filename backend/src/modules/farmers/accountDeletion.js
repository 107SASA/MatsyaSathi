import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { runWithRlsContext } from '../../db/rlsContext.js';
import { notFound } from '../../lib/httpError.js';
import { deletePublicObjectByUrl } from '../../lib/spaces.js';
import { toWhatsAppNumber } from '../broadcasts/broadcasts.templates.js';
import { resolveFarmerFromToken } from './farmers.service.js';

/** Spellings a phone number may be stored under (Farmer / roster / WhatsApp). */
function phoneVariants(phone) {
  const digits = toWhatsAppNumber(phone);
  const variants = new Set([String(phone)]);
  if (digits) {
    variants.add(digits);
    variants.add(`+${digits}`);
    if (digits.startsWith('91') && digits.length === 12) {
      variants.add(digits.slice(2));
      variants.add(`0${digits.slice(2)}`);
    }
  }
  return { all: [...variants], digits };
}

/**
 * Farmer self-service account deletion (Google Play requires an in-app path).
 * Removes the profile and its cascaded activity (enquiries, notification
 * reads, issues, learning progress), the farmer's WhatsApp threads, broadcast
 * delivery records, pre-registered roster entry, OTP codes and profile photo.
 *
 * The farmer is resolved from their own verified token, so a caller can only
 * ever delete themselves; the cleanup then runs as SERVICE because inbox and
 * broadcast tables are admin-only under row-level security.
 */
export async function deleteOwnAccount(user) {
  const farmer = await resolveFarmerFromToken(user);
  const phone = farmer?.phone ?? user.phone;
  if (!phone) throw notFound('No account found for this login.');

  const { all, digits } = phoneVariants(phone);

  await runWithRlsContext({ role: 'SERVICE' }, () =>
    prisma.$transaction(async (tx) => {
      await tx.whatsAppBroadcastRecipient.deleteMany({
        where: { OR: [...(farmer ? [{ farmerId: farmer.id }] : []), ...(digits ? [{ phone: digits }] : [])] },
      });
      // Messages and read receipts cascade with the conversation.
      await tx.conversation.deleteMany({
        where: {
          OR: [...(farmer ? [{ farmerId: farmer.id }] : []), ...(digits ? [{ waContactId: `+${digits}` }] : [])],
        },
      });
      await tx.farmerContact.deleteMany({
        where: { OR: [...(farmer ? [{ convertedFarmerId: farmer.id }] : []), { phone: { in: all } }] },
      });
      await tx.otpCode.deleteMany({ where: { phone: { in: all } } });
      if (farmer) await tx.farmer.delete({ where: { id: farmer.id } });
    }),
  );

  // Best effort: the account is already gone even if the bucket call fails.
  if (farmer?.photoUrl) {
    await deletePublicObjectByUrl(farmer.photoUrl).catch((err) => {
      logger.warn('farmer.delete.photo_failed', { farmerId: farmer.id, err: err.message });
    });
  }

  logger.info('farmer.account_deleted', { farmerId: farmer?.id ?? null });
  return { deleted: true, farmerId: farmer?.id ?? null };
}

export default { deleteOwnAccount };
