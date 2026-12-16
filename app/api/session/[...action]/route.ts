import { NextRequest } from "next/server";
import { isCookieSessionPath } from "../../../lib/auth/browserSessionEndpoint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store, private" };
const cookieNames = new Set(["eleeveon_refresh", "eleeveon_schools_google"]);
function error(message: string, status: number) { return Response.json({ message }, { status, headers: noStore }); }

/** First-party cookies even when the Nest API is hosted on a different site. */
export async function POST(req: NextRequest) {
  const path = req.nextUrl.pathname.replace(/^\/api\/session/, "/auth");
  if (!isCookieSessionPath(path)) return error("Not found", 404);
  const origin = req.headers.get("origin");
  if (!origin) return error("Untrusted session origin", 403);
  try {
    const parsed = new URL(origin);
    const host = req.headers.get("host") || req.nextUrl.host;
    if (parsed.host !== host || (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") ||
        (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin")) return error("Untrusted session origin", 403);
  } catch { return error("Untrusted session origin", 403); }
  const base = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000").replace(/\/$/, "");
  const headers = new Headers({ Origin: origin, Accept: "application/json" });
  for (const name of ["content-type", "authorization", "user-agent"]) {
    const value = req.headers.get(name); if (value) headers.set(name, value);
  }
  const cookies = (req.headers.get("cookie") || "").split(";").map(x => x.trim()).filter(x => cookieNames.has(x.split("=")[0]));
  if (cookies.length) headers.set("cookie", cookies.join("; "));
  try {
    const body = await req.arrayBuffer();
    const upstream = await fetch(base + path, { method: "POST", headers, body: body.byteLength ? body : undefined, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(90_000) });
    const out = new Headers(noStore);
    out.set("Content-Type", upstream.headers.get("content-type") || "application/json");
    for (const raw of upstream.headers.getSetCookie()) {
      if (!cookieNames.has(raw.split("=")[0])) continue;
      // Host-only, scoped to this proxy. SameSite=Lax is sufficient on the first-party origin.
      let cookie = raw.replace(/;\s*Domain=[^;]*/gi, "").replace(/;\s*Path=[^;]*/gi, "").replace(/;\s*SameSite=[^;]*/gi, "").replace(/;\s*Secure(?=;|$)/gi, "");
      cookie += "; Path=/api/session; SameSite=Lax";
      if (process.env.NODE_ENV === "production" || req.nextUrl.protocol === "https:") cookie += "; Secure";
      out.append("Set-Cookie", cookie);
    }
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: out });
  } catch { return error("Authentication service temporarily unavailable. Try again when connected.", 503); }
}
