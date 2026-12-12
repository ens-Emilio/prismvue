import PocketBase from 'pocketbase';

const pbUrl =
  (import.meta.env.VITE_POCKETBASE_URL as string | undefined) ||
  'http://127.0.0.1:8091';

export const pb = new PocketBase(pbUrl);

if (typeof document !== 'undefined') {
  pb.authStore.loadFromCookie(document.cookie);
  pb.authStore.onChange(() => {
    document.cookie = pb.authStore.exportToCookie({
      httpOnly: false,
      sameSite: 'Lax',
      path: '/',
    });
  });
}
