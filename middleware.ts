import {NextResponse, type NextRequest} from 'next/server';
import {authConfigured, createAuthClient, privateCache} from './src/auth/client';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({request});
  if (authConfigured() && request.nextUrl.pathname.startsWith('/area')) {
    const supabase = createAuthClient({
      getAll: () => request.cookies.getAll(),
      setAll: (updates, headers) => {
        updates.forEach(({name,value}) => request.cookies.set(name,value));
        response = NextResponse.next({request});
        updates.forEach(({name,value,options}) => response.cookies.set(name,value,options));
        Object.entries(headers).forEach(([name,value]) => response.headers.set(name,value));
      },
    });
    await supabase.auth.getClaims();
  }
  response.headers.set('Cache-Control', privateCache);
  return response;
}

export const config = {matcher: ['/', '/login/:path*', '/area/:path*']};
