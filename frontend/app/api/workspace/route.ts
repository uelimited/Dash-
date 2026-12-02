import { forwardToPython } from '@/lib/python-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handle = (request: Request) => forwardToPython(request, 'workspace');
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
