import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, CheckCircle2, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import emblem from "@/assets/trs-emblem.png.asset.json";
import { applicationSchema } from "@/lib/application-schema";
import { submitApplication } from "@/lib/applications.functions";

export const Route = createFileRoute("/apply")({
  head: () => ({ meta: [
    { title: "Apply to The Reference Standard — Membership Application" },
    { name: "description", content: "Apply to join TRS, an independent community for harm reduction, sobriety, personal accountability, and mutual support." },
    { property: "og:title", content: "Apply to The Reference Standard" },
    { property: "og:description", content: "Submit your membership application to the TRS community." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ApplyPage,
});

function ApplyPage() {
  const submit = useServerFn(submitApplication);
  const requestId = useRef<string | null>(null);
  const [acknowledgment, setAcknowledgment] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    requestId.current ??= crypto.randomUUID();
    const parsed = applicationSchema.safeParse({
      requestId: requestId.current,
      preferredName: form.get("preferredName"), discordUsername: form.get("discordUsername"),
      email: form.get("email"), reason: form.get("reason"), contribution: form.get("contribution"),
      acknowledgment, website: form.get("website"),
    });
    setFailure("");
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] = issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const result = await submit({ data: parsed.data });
      if (result.success) setSubmitted(true);
      else setFailure(result.message);
    } catch {
      setFailure("Your application could not be saved. Please try again; your answers are still here.");
    } finally { setPending(false); }
  }

  const errorFor = (field: string) => errors[field] ? <p id={`${field}-error`} className="mt-2 text-sm text-destructive">{errors[field]}</p> : null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 md:px-6">
        <Link to="/" className="flex items-center gap-3 font-mono text-xs uppercase"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> The Reference Standard</Link>
        <Button asChild variant="ghost" size="icon"><Link to="/" aria-label="Back to home" title="Back to home"><ArrowLeft /></Link></Button>
      </header>
      <main className="mx-auto max-w-2xl px-6 py-12 md:py-20">
        {submitted ? (
          <section aria-live="polite" className="py-12">
            <CheckCircle2 className="mb-6 size-12 text-primary" aria-hidden />
            <h1 className="font-display text-4xl font-semibold">Application received.</h1>
            <p className="mt-5 leading-relaxed text-muted-foreground">Thank you for applying to The Reference Standard. Your application has been saved for review. Submitting an application does not automatically grant membership.</p>
            <Button asChild variant="outline" className="mt-8"><Link to="/"><ArrowLeft /> Back to TRS</Link></Button>
          </section>
        ) : (
          <>
            <p className="font-mono text-xs uppercase text-primary">Membership application</p>
            <h1 className="mt-4 font-display text-4xl font-semibold md:text-5xl">Apply to join TRS.</h1>
            <p className="mt-5 leading-relaxed text-muted-foreground">Harm reduction. Sobriety. Personal accountability. Mutual support.</p>
            <form onSubmit={handleSubmit} noValidate className="mt-10 space-y-7 border-t border-border pt-8">
              <fieldset disabled={pending} className="space-y-7">
                <div className="grid gap-7 sm:grid-cols-2">
                  <div><Label htmlFor="preferredName">Preferred name</Label><Input id="preferredName" name="preferredName" autoComplete="nickname" maxLength={100} required className="mt-2 h-11" aria-invalid={Boolean(errors['preferredName'])} aria-describedby="preferredName-error" />{errorFor('preferredName')}</div>
                  <div><Label htmlFor="discordUsername">Discord username</Label><Input id="discordUsername" name="discordUsername" maxLength={100} required className="mt-2 h-11" aria-invalid={Boolean(errors['discordUsername'])} aria-describedby="discordUsername-error" />{errorFor('discordUsername')}</div>
                </div>
                <div><Label htmlFor="email">Email address</Label><Input id="email" name="email" type="email" autoComplete="email" maxLength={255} required className="mt-2 h-11" aria-invalid={Boolean(errors['email'])} aria-describedby="email-error" />{errorFor('email')}</div>
                <div><Label htmlFor="reason">Why would you like to join TRS?</Label><Textarea id="reason" name="reason" maxLength={2000} required className="mt-2 min-h-32" aria-invalid={Boolean(errors['reason'])} aria-describedby="reason-error" />{errorFor('reason')}</div>
                <div><Label htmlFor="contribution">What would you like to learn or contribute? <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="contribution" name="contribution" maxLength={2000} className="mt-2 min-h-28" />{errorFor('contribution')}</div>
                <div className="hidden" aria-hidden="true"><Label htmlFor="website">Website</Label><Input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
                <div>
                  <div className="flex items-start gap-3"><Checkbox id="acknowledgment" checked={acknowledgment} onCheckedChange={value => setAcknowledgment(value === true)} className="mt-1" aria-invalid={Boolean(errors['acknowledgment'])} aria-describedby="acknowledgment-error" /><Label htmlFor="acknowledgment" className="text-sm font-normal leading-relaxed">I understand TRS’s purpose and that information shared in the community should be approached thoughtfully and checked against reliable sources.</Label></div>
                  {errorFor('acknowledgment')}
                </div>
              </fieldset>
              <p className="text-xs leading-relaxed text-muted-foreground">Your answers are submitted for membership review and are not publicly visible. Please do not include sensitive medical details.</p>
              {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
              <Button type="submit" size="lg" disabled={pending} className="h-12 w-full rounded-sm sm:w-auto">{pending ? <><LoaderCircle className="animate-spin motion-reduce:animate-none" /> Submitting…</> : <>Submit application <ArrowUpRight /></>}</Button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}