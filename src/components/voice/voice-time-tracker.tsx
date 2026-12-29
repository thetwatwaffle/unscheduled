import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useInVoiceCall } from "@/lib/voice-in-call";

const BEAT_MS = 60_000;

/** While this page is in a voice call, tells the site once a minute so voice-time badges can count it. The site keeps the clock. */
export function VoiceTimeTracker() {
  const inCall = useInVoiceCall();
  useEffect(() => {
    if (!inCall) return;
    const beat = () => { void supabase.rpc("voice_time_beat").then(() => undefined, () => undefined); };
    beat();
    const timer = window.setInterval(beat, BEAT_MS);
    return () => { window.clearInterval(timer); beat(); };
  }, [inCall]);
  return null;
}
