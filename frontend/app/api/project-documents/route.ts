import { forwardToPython } from "@/lib/python-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return forwardToPython(request, "project-documents");
}

export const POST = GET;
export const DELETE = GET;
