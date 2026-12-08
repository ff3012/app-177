import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/auth.config';
import { buildLoginCallbackUrl } from '@/lib/auth/callback-url';

const PUBLIC_PATH_PREFIXES = [
  '/login',
  '/api/auth',
  '/api/health',
  '/kalender/ics',
  '/aktivieren',
  '/passwort-vergessen',
  '/passwort-zuruecksetzen',
  '/registrieren',
  '/datenschutz',
  '/app-installieren',
  '/drohnen-schnell',
  '/berichte-schnell',
  '/api/cron',
  '/dashboard',
  '/api/wastl',
  '/api/facebook/image',
  '/fahrzeug-reservierung',
  '/how-to.html',
  '/offline-kalender',
  '/.well-known',
  '/api/mcp',
  '/oauth/token',
  '/oauth/register',
  '/oauth/revoke',
  '/sw.js',
];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  // token.id wird im jwt()-Callback von auth.config.ts geleert, wenn der Benutzer nicht mehr existiert/aktiv ist.
  if (!req.auth?.user?.id && !isPublic) {
    const loginUrl = new URL('/login', req.nextUrl.origin);
    loginUrl.searchParams.set('callbackUrl', buildLoginCallbackUrl(pathname, req.nextUrl.search));
    return NextResponse.redirect(loginUrl);
  }
});

export const config = {
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|txt)$).*)'],
};
