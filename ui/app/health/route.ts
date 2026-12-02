// Liveness probe for the UI container (Docker HEALTHCHECK); does not call the API.
export const dynamic = "force-static";

export function GET() {
  return Response.json({ status: "ok" });
}
