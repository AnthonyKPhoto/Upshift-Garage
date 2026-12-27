import { NextRequest, NextResponse } from "next/server";
import { loadConfig, llFetch, llJson, normaliseUrl, LubeLoggerConfig, LubeLoggerError, describeHtmlReply } from "@/lib/lubelogger";
import { requireAdmin } from "@/lib/auth/current-user";

// See src/app/api/health/route.ts for why this matters.
export const dynamic = "force-dynamic";

async function tryFetch(cfg: LubeLoggerConfig, path: string) {
  return llFetch(cfg, path);
}

async function tryFetchNoAuth(url: string, path: string): Promise<Response> {
  return fetch(`${normaliseUrl(url)}${path}`, { signal: AbortSignal.timeout(20_000) });
}

async function runTest(cfg: LubeLoggerConfig) {
  if (!cfg.url) return NextResponse.json({ error: "No URL configured" }, { status: 400 });

  try {
    const res = await tryFetch(cfg, "/api/vehicles");
    const contentType = res.headers.get("content-type") ?? "";

    if (!res.ok) {
      // Check if LubeLogger is accessible without auth (auth disabled)
      if (!res.ok) {
        const retry = await tryFetchNoAuth(cfg.url, "/api/vehicles").catch(() => null);
        if (retry?.ok) {
          const retryType = retry.headers.get("content-type") ?? "";
          if (!retryType.includes("text/html")) {
            const vehicles = await llJson(retry).catch(() => []);
            return NextResponse.json({
              ok: true,
              url: normaliseUrl(cfg.url),
              vehicleCount: Array.isArray(vehicles) ? vehicles.length : 0,
              note: "Connected without auth — LubeLogger appears to have authentication disabled",
            });
          }
        }
      }

      if (res.status === 401 || res.status === 403) {
        if (cfg.authType === "apikey") {
          return NextResponse.json(
            { error: "API key rejected. In LubeLogger click your username → Manage API Keys, create a key with Manager role, and paste the value here." },
            { status: 502 }
          );
        }
        return NextResponse.json(
          { error: "Incorrect username or password. Enter your LubeLogger login credentials." },
          { status: 502 }
        );
      }
      const text = await res.text().catch(() => "");
      if (contentType.includes("text/html") || /^\s*</.test(text)) {
        return NextResponse.json({ error: describeHtmlReply(res, text) }, { status: 502 });
      }
      return NextResponse.json(
        { error: `LubeLogger returned HTTP ${res.status}`, detail: text.slice(0, 200) },
        { status: 502 }
      );
    }

    const vehicles = await llJson(res);
    return NextResponse.json({
      ok: true,
      url: normaliseUrl(cfg.url),
      vehicleCount: Array.isArray(vehicles) ? vehicles.length : 0,
    });
  } catch (err) {
    if (err instanceof LubeLoggerError) return NextResponse.json({ error: err.message }, { status: 502 });
    const msg = err instanceof Error ? err.message : String(err);
    const friendly =
      msg.includes("fetch") || msg.includes("ECONNREFUSED") || msg.includes("ENOTFOUND")
        ? `Cannot reach ${normaliseUrl(cfg.url)} — check the URL and that LubeLogger is running`
        : msg;
    return NextResponse.json({ error: friendly }, { status: 502 });
  }
}

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req, true);
  if (denied) return denied;
  const cfg = await loadConfig();
  return runTest(cfg);
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req, true);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const stored = await loadConfig();

  // Never send STORED credentials to a URL the caller just supplied — that
  // would let whoever can hit this route point it at their own server and read
  // the saved API key/password off the incoming request.
  const urlChanged = !!body.url && normaliseUrl(body.url) !== normaliseUrl(stored.url);
  const cfg: LubeLoggerConfig = {
    ...stored,
    url:      body.url      ?? stored.url,
    authType: body.authType ?? stored.authType,
    username: body.username ?? stored.username,
    apiKey:   (body.apiKey   && body.apiKey   !== "••••••••") ? body.apiKey   : (urlChanged ? "" : stored.apiKey),
    password: (body.password && body.password !== "••••••••") ? body.password : (urlChanged ? "" : stored.password),
  };

  return runTest(cfg);
}
