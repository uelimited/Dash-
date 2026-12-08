import { forwardToPython } from "@/lib/python-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function handle(request: Request) {
  return forwardToPython(request, "trackers/procurement");
}

export {handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE};
