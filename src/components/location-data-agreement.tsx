import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  LOCATION_AGREEMENT_ADMIN_EMAIL, LOCATION_AGREEMENT_ADMIN_HREF, LOCATION_AGREEMENT_BODY, LOCATION_AGREEMENT_INTRO,
  LOCATION_AGREEMENT_QUESTIONS, LOCATION_AGREEMENT_QUOTE, LOCATION_AGREEMENT_SIGN_OFF, LOCATION_AGREEMENT_SUBJECT,
  LOCATION_AGREEMENT_SUPPORT_EMAIL, LOCATION_AGREEMENT_SUPPORT_HREF, LOCATION_AGREEMENT_TITLE,
} from "@/lib/location-data-agreement";

/** Small link on the login card that opens the agreement in a dialog; never navigates or submits the form. */
export function LocationDataAgreement() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="text-[10px] leading-none text-muted-foreground/80 underline-offset-2 hover:text-foreground hover:underline focus-visible:underline focus-visible:outline-hidden">{LOCATION_AGREEMENT_TITLE}</button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{LOCATION_AGREEMENT_TITLE}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-4 pt-2 text-left text-sm leading-6 text-muted-foreground">
              {LOCATION_AGREEMENT_INTRO.map((text) => <p key={text}>{text}</p>)}
              <p>Contact: <a href={LOCATION_AGREEMENT_ADMIN_HREF} className="break-all text-primary underline-offset-2 hover:underline">{LOCATION_AGREEMENT_ADMIN_EMAIL}</a><br />Subject line: {LOCATION_AGREEMENT_SUBJECT}</p>
              {LOCATION_AGREEMENT_BODY.map((text) => <p key={text}>{text}</p>)}
              <p>{LOCATION_AGREEMENT_QUOTE}<br />{LOCATION_AGREEMENT_SIGN_OFF}</p>
              <p>{LOCATION_AGREEMENT_QUESTIONS} <a href={LOCATION_AGREEMENT_SUPPORT_HREF} className="break-all text-primary underline-offset-2 hover:underline">{LOCATION_AGREEMENT_SUPPORT_EMAIL}</a></p>
            </div>
          </DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  </>;
}
