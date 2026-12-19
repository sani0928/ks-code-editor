import { NextResponse } from 'next/server';
import { documentRedirect } from './lib/publicSite';

export function proxy(request) {
  const target = documentRedirect(request.headers.get('host'), request.method, request.nextUrl);
  return target ? NextResponse.redirect(target, 308) : NextResponse.next();
}

export const config = {
  matcher: ['/about', '/features/:slug', '/guide', '/updates', '/updates/:version'],
};
