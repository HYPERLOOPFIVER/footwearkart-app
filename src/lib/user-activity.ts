import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export type UserInteraction = {
  action: string;
  targetType?: string;
  targetId?: string;
  route?: string;
};

type StoredInteraction = UserInteraction & { at: number };

const MAX_RECENT_INTERACTIONS = 100;
const FLUSH_DELAY_MS = 700;
const pendingByUser = new Map<string, StoredInteraction[]>();
const timersByUser = new Map<string, ReturnType<typeof setTimeout>>();

/** Records recent authenticated browsing actions without saving typed search text. */
export function recordUserInteraction(interaction: UserInteraction) {
  const user = auth?.currentUser;
  if (!db || !user || user.isAnonymous) return;

  const pending = pendingByUser.get(user.uid) ?? [];
  pending.push({ ...interaction, at: Date.now() });
  pendingByUser.set(user.uid, pending.slice(-MAX_RECENT_INTERACTIONS));

  const previousTimer = timersByUser.get(user.uid);
  if (previousTimer) clearTimeout(previousTimer);
  timersByUser.set(user.uid, setTimeout(() => { void flushUserInteractions(user.uid); }, FLUSH_DELAY_MS));
}

async function flushUserInteractions(userId: string) {
  const firestore = db;
  const interactions = pendingByUser.get(userId);
  if (!firestore || !interactions?.length) return;

  pendingByUser.delete(userId);
  const timer = timersByUser.get(userId);
  if (timer) clearTimeout(timer);
  timersByUser.delete(userId);

  const profileRef = doc(collection(firestore, 'users'), userId);
  try {
    await runTransaction(firestore, async (transaction) => {
      const snapshot = await transaction.get(profileRef);
      const profile = snapshot.data();
      const oldEvents = Array.isArray(profile?.recentInteractions)
        ? profile.recentInteractions.filter(isStoredInteraction)
        : [];
      const oldCounts = profile?.interactionCounts && typeof profile.interactionCounts === 'object'
        ? profile.interactionCounts as Record<string, unknown>
        : {};
      const interactionCounts: Record<string, number> = {};
      for (const [action, count] of Object.entries(oldCounts)) {
        if (typeof count === 'number' && Number.isFinite(count)) interactionCounts[action] = count;
      }
      for (const event of interactions) interactionCounts[event.action] = (interactionCounts[event.action] || 0) + 1;

      transaction.set(profileRef, {
        recentInteractions: [...oldEvents, ...interactions].slice(-MAX_RECENT_INTERACTIONS),
        interactionCounts,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    });
  } catch {
    // Browsing remains responsive when analytics cannot be written.
  }
}

function isStoredInteraction(value: unknown): value is StoredInteraction {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<StoredInteraction>;
  return typeof event.action === 'string' && typeof event.at === 'number';
}
