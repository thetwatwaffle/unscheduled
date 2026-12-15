import { useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { locationCheckPaused } from "@/lib/location-failsafe";
import {
  hasSeenLoginNotice, isPlainSameTabClick, markLoginNoticeSeen, startLoginLocationWatch,
} from "@/lib/login-location-warmup";

// Owner's rule: this wording stays vague. Never give a reason, a distance or mention a check.
export const LOGIN_NOTICE_TITLE = "Location access";
export const LOGIN_NOTICE_BODY = "This site needs access to your precise location to continue. Your browser may ask for permission.";
const RESPONSE_WAIT_MS = 15000;

export function LoginNoticeLink({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    // Paused check: a plain link, no notice and no location request.
    if (locationCheckPaused() || !isPlainSameTabClick(event)) return;
    if (hasSeenLoginNotice()) { startLoginLocationWatch(); return; }
    event.preventDefault();
    setOpen(true);
  }
  function allow() {
    let done = false;
    const proceed = () => {
      if (done) return;
      done = true;
      if (fallback.current) { clearTimeout(fallback.current); fallback.current = null; }
      setWaiting(false); setOpen(false);
      void navigate({ to: "/auth" });
    };
    markLoginNoticeSeen();
    setWaiting(true);
    // Must start inside this click so the browser accepts the request.
    if (!startLoginLocationWatch(proceed)) { proceed(); return; }
    fallback.current = setTimeout(proceed, RESPONSE_WAIT_MS);
  }

  return (
    <>
      <Link to="/auth" onClick={onClick} {...(className ? { className } : {})}>Log in</Link>
      <Dialog open={open} onOpenChange={(next) => { if (!waiting) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{LOGIN_NOTICE_TITLE}</DialogTitle>
            <DialogDescription>{LOGIN_NOTICE_BODY}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={waiting} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={waiting} onClick={allow}>{waiting ? "Please wait…" : "Allow & Continue"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
