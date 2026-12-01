import { NextResponse } from "next/server";

export async function GET() {
  const publicKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? "";
  const serverKey = process.env.GEMINI_API_KEY ?? "";
  const hasKey = Boolean(publicKey.trim() || serverKey.trim());

  return NextResponse.json({
    liveApiAvailable: Boolean(publicKey.trim()),
    hasServerKey: Boolean(serverKey.trim()),
    configured: hasKey,
    model: "models/gemini-2.5-flash-native-audio-preview-09-2025",
    endpoint:
      "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
  });
}
