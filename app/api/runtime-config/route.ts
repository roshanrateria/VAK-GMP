import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export async function GET() {
  const httpUrl = trimTrailingSlash(
    process.env.BACKEND_HTTP_URL ||
      process.env.NEXT_PUBLIC_BACKEND_HTTP_URL ||
      "http://127.0.0.1:8000"
  );
  const wsUrl = trimTrailingSlash(
    process.env.BACKEND_WS_URL ||
      process.env.NEXT_PUBLIC_BACKEND_WS_URL ||
      "ws://127.0.0.1:8000/ws/live"
  );

  return NextResponse.json(
    { httpUrl, wsUrl },
    { headers: { "Cache-Control": "no-store" } }
  );
}
