// The captioning service (Gladia, United States region), reached through the Lovable connector gateway. Server only: the keys never leave here.
import { captionSessionRequest, readCaptionSessionUrl } from "./voice-captions";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_gladia_us";

/** Starts one member's captioning session and returns the address their browser sends its voice to. Null when the service refuses or cannot be reached. */
export async function openCaptionSession(sampleRate: number, room: string): Promise<string | null> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["UDC_GLADIA_US_API_KEY"];
  if (!lovableKey || !connectionKey) throw new Error("Captioning service is not connected.");
  const response = await fetch(`${GATEWAY_URL}/v2/live`, {
    method: "POST",
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" },
    body: JSON.stringify(captionSessionRequest(sampleRate, room)),
  });
  const text = await response.text();
  if (!response.ok) {
    console.error(`Captioning service request failed [${response.status}]: ${text.slice(0, 300)}`);
    return null;
  }
  try { return readCaptionSessionUrl(JSON.parse(text)); } catch { return null; }
}
