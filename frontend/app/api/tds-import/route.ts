import { forwardToPython } from '@/lib/python-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handle = (request: Request) => forwardToPython(request, 'tds-import');
export { handle as GET, handle as POST };
