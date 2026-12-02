import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { TriangleAlert, Send } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { vendorApplicationSchema, vendorPaymentMethods, vendorQuestionLabels } from "@/lib/vendor-application-schema";
import { prepareVendorEvidence } from "@/lib/vendor-evidence";
import { submitVendorApplication } from "@/lib/vendor-applications.functions";

export const Route = createFileRoute("/_authenticated/vendor-apply")({
  head: () => ({ meta: [
    { title: "Apply for Vendor Account — The Reference Vault" }, { name: "description", content: "Private member application for a TRS vendor account." },
    { property: "og:title", content: "TRS Vendor Application" }, { property: "og:description", content: "Member-only vendor applications." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }), component: VendorApplyPage,
});

function VendorApplyPage() {
  const submit = useServerFn(submitVendorApplication);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [done, setDone] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [previews, setPreviews] = useState<string[]>([]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const files = form.getAll("evidence").filter((file): file is File => file instanceof File && file.size > 0);
    try {
      if (files.length < 1 || files.length > 5) throw new Error("Upload 1–5 screenshots of supporting evidence.");
      const id = requestId || crypto.randomUUID(); setRequestId(id);
      const evidence = await Promise.all(files.map(prepareVendorEvidence));
      setPreviews(evidence.map((image) => `data:image/png;base64,${image}`));
      const get = (name: string) => String(form.get(name) ?? "");
      const parsed = vendorApplicationSchema.safeParse({ requestId: id, evidence, answers: {
        hasStoreName: get("hasStoreName"), storeName: get("storeName"), hasProfilePicture: get("hasProfilePicture"), previousSales: get("previousSales"), approximateSales: Number(get("approximateSales")),
        products: get("products"), salesHistory: get("salesHistory"), paymentMethods: form.getAll("paymentMethods"), otherPaymentMethod: get("otherPaymentMethod"),
        shipping: get("shipping"), handlingTime: get("handlingTime"), disputes: get("disputes"), safety: get("safety"), redacted: form.get("redacted") === "on",
      } });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check your answers.");
      await submit({ data: parsed.data }); setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Your application could not be submitted."); }
    finally { setBusy(false); }
  }
  return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">The Reference Vault · Vendor access</p>
    <h1 className="mt-3 font-display text-4xl">Apply for Vendor Account</h1>
    {done ? <section className="mt-8 border-t border-border pt-6"><h2 className="font-display text-2xl">Application submitted</h2><p className="mt-3 text-muted-foreground">Your application and evidence are ready for private admin review. Submission does not activate a vendor account.</p><Button asChild className="mt-6"><Link to="/vault">Return to the Vault</Link></Button></section> :
      <form onSubmit={send} className="mt-8 space-y-7">
        <fieldset disabled={busy} className="space-y-7">
          {(["hasStoreName", "hasProfilePicture", "previousSales"] as const).map((key) => <fieldset key={key}><legend className="text-sm font-medium">{vendorQuestionLabels[key]}</legend><div className="mt-3 flex gap-6">{["Yes", "No"].map((choice) => <label key={choice} className="flex items-center gap-2 text-sm"><input required type="radio" name={key} value={choice} />{choice}</label>)}</div></fieldset>)}
          <div><label htmlFor="storeName" className="text-sm">Store name (if you have one)</label><Input id="storeName" name="storeName" maxLength={80} className="mt-2" /></div>
          <div><label htmlFor="approximateSales" className="text-sm">{vendorQuestionLabels.approximateSales}</label><Input id="approximateSales" name="approximateSales" type="number" min={0} max={10000000} step={1} required className="mt-2 max-w-xs" /></div>
          {(["products", "salesHistory", "shipping", "handlingTime", "disputes", "safety"] as const).map((key) => <div key={key}><label htmlFor={key} className="text-sm">{vendorQuestionLabels[key]}</label><Textarea id={key} name={key} required maxLength={2000} rows={3} className="mt-2" /></div>)}
          <fieldset><legend className="text-sm font-medium">What payment methods do you use?</legend><div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">{vendorPaymentMethods.map((method) => <label key={method} className="flex items-center gap-2 text-sm"><input type="checkbox" name="paymentMethods" value={method} />{method}</label>)}</div><Input name="otherPaymentMethod" aria-label="Other payment method" placeholder="Other payment method, if selected" maxLength={100} className="mt-3" /></fieldset>
          <section className="border-y border-border py-6"><h2 className="font-display text-2xl">Supporting evidence</h2>
            <p className="mt-3 text-sm text-muted-foreground">Upload 1–5 screenshots: product listings, customer reviews, or redacted shipping labels. If you have no previous sales, show your proposed listings and explain this in your sales history.</p>
            <p className="mt-4 flex gap-2 text-sm text-destructive"><TriangleAlert className="h-5 w-5 shrink-0" aria-hidden />Do not send unredacted shipping labels. Hide real names, addresses, phone numbers, tracking numbers, and barcodes before uploading.</p>
            <p className="mt-3 text-sm text-muted-foreground">Remove EXIF data if possible. Uploaded screenshots are reprocessed to remove image metadata; this does not redact visible personal information.</p>
            <Input type="file" name="evidence" aria-label="Supporting evidence screenshots" accept="image/png,image/jpeg,image/webp" multiple required className="mt-4" />
            <p className="mt-2 text-xs text-muted-foreground">PNG, JPEG, or WebP · Up to 10 MB per original image · Private admin review only</p>
            <label className="mt-5 flex items-start gap-3 text-sm"><input type="checkbox" name="redacted" required className="mt-1" />I have redacted all personal information and checked that my evidence accurately represents my experience.</label>
            {previews.length > 0 && <div className="mt-4 grid grid-cols-2 gap-3">{previews.map((url, index) => <img key={index} src={url} alt={`Processed evidence ${index + 1}`} className="w-full border border-border" />)}</div>}
          </section>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}><Send />{busy ? "Submitting…" : "Submit vendor application"}</Button>
        </fieldset>
      </form>}
  </main></AccountFrame>;
}