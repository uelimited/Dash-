import { forwardToPython } from "@/lib/python-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Endpoint = Parameters<typeof forwardToPython>[1];
type Context = { params: Promise<{ endpoint: string[] }> };

const readOnly = ["GET", "HEAD"];
const trackerMethods = [...readOnly, "POST", "PUT", "PATCH", "DELETE"];
const endpoints = new Map<string, readonly string[]>([
  ["workspace", trackerMethods],
  ["tds-import", [...readOnly, "POST"]],
  ["drawing-files", ["GET", "POST"]],
  ["project-documents", [...readOnly, "POST", "DELETE"]],
  ["employee-directory", readOnly],
  ["trackers/tds", trackerMethods],
  ["trackers/procurement", trackerMethods],
  ["trackers/drawing", trackerMethods],
  ["trackers/wms", trackerMethods],
]);

async function handle(request: Request, { params }: Context) {
  const endpoint = (await params).endpoint.join("/");
  const methods = endpoints.get(endpoint);
  if (!methods) return new Response(null, { status: 404 });

  const headers = { Allow: [...methods, "OPTIONS"].join(", ") };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!methods.includes(request.method)) return new Response(null, { status: 405, headers });
  return forwardToPython(request, endpoint as Endpoint);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as OPTIONS };
