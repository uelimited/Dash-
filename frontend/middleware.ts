import { NextResponse, type NextRequest } from 'next/server';
import { authorizeHostedRequest, hostedAccessEnabled } from './lib/hosted-access';

export async function middleware(request: NextRequest) {
  if (!hostedAccessEnabled()) return NextResponse.next();
  return (await authorizeHostedRequest(request)) ?? NextResponse.next();
}
