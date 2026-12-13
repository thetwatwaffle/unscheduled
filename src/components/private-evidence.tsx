import { useEffect, useState } from "react";
import { ExternalLink, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { privateFileKind, type PrivateFileKind } from "@/lib/private-files";

type PrivateBucket = "order-shipping" | "vendor-applications";
type FileState = { status: "idle" | "loading" | "error" } | { status: "ready"; url: string; kind: PrivateFileKind };

/**
 * Fetches a private file with the member's own session each time, so access is
 * re-checked on every open and no shareable link is ever created.
 */
function usePrivateFile(bucket: PrivateBucket, path: string, enabled: boolean, attempt = 0): FileState {
  const [state, setState] = useState<FileState>({ status: "idle" });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let url = "";
    setState({ status: "loading" });
    void supabase.storage.from(bucket).download(path).then(({ data, error }) => {
      if (cancelled) return;
      const kind = data ? privateFileKind(data.type) : null;
      if (error || !data || !kind) { setState({ status: "error" }); return; }
      url = URL.createObjectURL(data);
      setState({ status: "ready", url, kind });
    }).catch(() => { if (!cancelled) setState({ status: "error" }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [bucket, path, enabled, attempt]);
  return enabled ? state : { status: "idle" };
}

export function PrivateEvidenceFile({ path }: { path: string }) {
  const [attempt, setAttempt] = useState(0);
  const file = usePrivateFile("order-shipping", path, attempt > 0, attempt);
  return <div className="mt-4">
    {file.status === "ready" ? (file.kind === "image"
      ? <img src={file.url} alt="Private shipping evidence" className="h-auto max-h-[80vh] w-full border border-border object-contain" />
      : <a href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm text-primary">Open PDF evidence <ExternalLink className="size-4" /></a>)
      : <Button type="button" variant="outline" disabled={file.status === "loading"} onClick={() => setAttempt((value) => value + 1)}><FileCheck2 />{file.status === "loading" ? "Opening…" : "Open private evidence"}</Button>}
    {file.status === "error" && <p role="alert" className="mt-3 text-sm text-destructive">The evidence file could not be opened. Try again.</p>}
  </div>;
}

export function PrivateApplicationImage({ path, alt, enabled }: { path: string; alt: string; enabled: boolean }) {
  const file = usePrivateFile("vendor-applications", path, enabled);
  if (file.status === "ready" && file.kind === "image") return <img src={file.url} alt={alt} className="h-auto w-full border border-border" />;
  if (file.status === "error" || file.status === "ready") return <p role="alert" className="text-sm text-destructive">This screenshot is unavailable. Try refreshing.</p>;
  return <p className="text-sm text-muted-foreground">Loading screenshot…</p>;
}
