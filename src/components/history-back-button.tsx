import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Return to the prior in-app history entry, or the member hub on a direct visit. */
export function HistoryBackButton() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const label = <><ArrowLeft aria-hidden /><span className="hidden lg:inline">Back</span><span className="sr-only lg:hidden">Back</span></>;

  if (!canGoBack) {
    return <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
      <Link to="/vault" aria-label="Back" title="Back to the Vault">{label}</Link>
    </Button>;
  }

  return <Button type="button" variant="ghost" size="sm" className="px-2 sm:px-3" aria-label="Back" title="Back to the previous page" onClick={() => router.history.back()}>
    {label}
  </Button>;
}
