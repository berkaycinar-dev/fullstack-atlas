// Hesap: profil özeti ve hesabın bütün verisiyle silinmesi.
import * as repo from '../db/repo.js';

export function createAccountService({ db }) {
  return {
    async profile(userId) {
      const [user, providers] = await Promise.all([repo.getUser(db, userId), repo.listProviders(db, userId)]);
      if (!user) return null;
      return { name: user.name, providers, createdAt: new Date(user.created_at).toISOString() };
    },
    /** Kullanıcı, kimlikleri, oturumları, bekleyen OAuth durumları ve sunucudaki ilerlemesi silinir. */
    async remove(userId) {
      await repo.deleteUser(db, userId);
    },
  };
}
