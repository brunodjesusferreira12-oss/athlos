import {createServerClient} from '@supabase/ssr';

export function authConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export const privateCache = 'private, no-store, max-age=0, must-revalidate';

export function createAuthClient(cookies: Parameters<typeof createServerClient>[2]['cookies']) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies,
      cookieOptions: {path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production'},
      global: {fetch: (input, init) => fetch(input, {...init, cache: 'no-store'})},
    },
  );
}
