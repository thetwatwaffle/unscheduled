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

type TextFieldProps = {
  id: string;
  label: string;
  hint?: string | undefined;
  hintMono?: boolean | undefined;
  optional?: boolean | undefined;
  error?: string | undefined;
  type?: string | undefined;
  maxLength?: number | undefined;
  autoComplete?: string | undefined;
  inputMode?: "text" | "numeric" | undefined;
  placeholder?: string | undefined;
};

function TextField({ id, label, hint, hintMono, optional, error, type = "text", maxLength, autoComplete, inputMode, placeholder }: TextFieldProps) {
  return (
    <div>
      <Label htmlFor={id}>{label}{optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}</Label>
      {hint ? <p className={`mt-1 text-xs leading-relaxed text-muted-foreground${hintMono ? " font-mono" : ""}`}>{hint}</p> : null}
      <Input id={id} name={id} type={type} maxLength={maxLength} autoComplete={autoComplete} inputMode={inputMode} placeholder={placeholder} className="mt-2 h-11" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
      {error ? <p id={`${id}-error`} className="mt-2 text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

type TextareaFieldProps = {
  id: string;
  label: string;
  hint?: string | undefined;
  optional?: boolean | undefined;
  error?: string | undefined;
  maxLength?: number | undefined;
  minHeightClass?: string | undefined;
};

function TextareaField({ id, label, hint, optional, error, maxLength, minHeightClass = "min-h-32" }: TextareaFieldProps) {
  return (
    <div>
      <Label htmlFor={id}>{label}{optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}</Label>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
      <Textarea id={id} name={id} maxLength={maxLength} className={`mt-2 ${minHeightClass}`} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
      {error ? <p id={`${id}-error`} className="mt-2 text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

const YES_NO = [{ value: "yes", text: "Yes" }, { value: "no", text: "No" }] as const;

type YesNoFieldProps = {
  name: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

function YesNoField({ name, label, hint, error }: YesNoFieldProps) {
  return (
    <fieldset>
      <legend className="text-sm font-medium leading-relaxed">{label}</legend>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
      <div className="mt-3 flex gap-3">
        {YES_NO.map(option => (
          <label key={option.value} className="cursor-pointer">
            <input type="radio" name={name} value={option.value} className="peer sr-only" />
            <span className="inline-flex h-10 w-20 items-center justify-center rounded-sm border border-border font-mono text-xs uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground peer-checked:border-primary peer-checked:bg-primary/15 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
              {option.text}
            </span>
          </label>
        ))}
      </div>
      {error ? <p id={`${name}-error`} className="mt-2 text-sm text-destructive">{error}</p> : null}
    </fieldset>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="border-b border-border pb-3 font-display text-2xl font-semibold">{children}</h2>;
}

function fieldNameOf(target: EventTarget | null): string | undefined {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target.name : undefined;
}

function ApplyPage() {
  const submit = useServerFn(submitApplication);
  const requestId = useRef<string | null>(null);
  const [acknowledgment, setAcknowledgment] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState("");

  function clearError(name: string) {
    setErrors(prev => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    requestId.current ??= crypto.randomUUID();
    const parsed = applicationSchema.safeParse({
      requestId: requestId.current,
      preferredName: value("preferredName"),
      discordUsername: value("discordUsername"),
      email: value("email"),
      age: value("age"),
      invitedBy: value("invitedBy"),
      discordExperience: value("discordExperience"),
      reason: value("reason"),
      contribution: value("contribution"),
      opsecMeaning: value("opsecMeaning"),
      rcMeaning: value("rcMeaning"),
      rcPurchasingExperience: value("rcPurchasingExperience"),
      dbgAccount: value("dbgAccount"),
      vendorAffiliation: value("vendorAffiliation"),
      onlyRule: value("onlyRule"),
      ruleImportance: value("ruleImportance"),
      exposureRiskUnderstanding: value("exposureRiskUnderstanding"),
      noSharingAgreement: value("noSharingAgreement"),
      offensiveLanguageComfort: value("offensiveLanguageComfort"),
      threeWarnPolicyAgreement: value("threeWarnPolicyAgreement"),
      staffAuthorityUnderstanding: value("staffAuthorityUnderstanding"),
      agreementStatement: value("agreementStatement"),
      acknowledgment,
      website: value("website"),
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
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Every question is required unless it says optional. Take your time — this is the same set of questions we ask in our Discord application.</p>
            <form onSubmit={handleSubmit} onChange={event => { const name = fieldNameOf(event.target); if (name) clearError(name); }} noValidate className="mt-10 space-y-12 border-t border-border pt-8">
              <fieldset disabled={pending} className="space-y-12">
                <section className="space-y-6">
                  <SectionTitle>About you</SectionTitle>
                  <div className="grid gap-6 sm:grid-cols-2">
                    <TextField id="preferredName" label="Preferred name" autoComplete="nickname" maxLength={100} error={errors["preferredName"]} />
                    <TextField id="discordUsername" label="Discord username" hint="Your current Discord username, for example @yourname." maxLength={100} error={errors["discordUsername"]} />
                  </div>
                  <TextField id="email" label="Email address" type="email" autoComplete="email" maxLength={255} error={errors["email"]} />
                  <div className="grid gap-6 sm:grid-cols-2">
                    <TextField id="age" label="What is your age?" hint="Numbers only." inputMode="numeric" maxLength={3} error={errors["age"]} />
                    <TextField id="discordExperience" label="How long have you used Discord?" hint="For example: 6 yrs or 8 months." maxLength={100} error={errors["discordExperience"]} />
                  </div>
                  <TextField id="invitedBy" label="Who invited you to the server?" hint="If nobody did, write 'no one'." maxLength={200} error={errors["invitedBy"]} />
                </section>

                <section className="space-y-6">
                  <SectionTitle>Why you want to be here</SectionTitle>
                  <TextareaField id="reason" label="Why do you want to join TRS?" hint="No need for a novel — a simple explanation is fine." maxLength={2000} error={errors["reason"]} />
                  <TextareaField id="contribution" label="What would you like to learn or contribute?" optional maxLength={2000} minHeightClass="min-h-28" error={errors["contribution"]} />
                </section>

                <section className="space-y-6">
                  <SectionTitle>Knowledge &amp; experience</SectionTitle>
                  <TextField id="opsecMeaning" label="What does OPSEC mean?" maxLength={500} error={errors["opsecMeaning"]} />
                  <TextField id="rcMeaning" label="What does RC stand for?" maxLength={500} error={errors["rcMeaning"]} />
                  <TextareaField id="rcPurchasingExperience" label="Do you have experience purchasing RCs from the CN or DW?" maxLength={500} minHeightClass="min-h-24" error={errors["rcPurchasingExperience"]} />
                  <TextField id="dbgAccount" label="Do you have an account on DBG? If yes, what is your username?" maxLength={200} error={errors["dbgAccount"]} />
                  <TextareaField id="vendorAffiliation" label="Are you affiliated with any vendors? (On the DW or CN)" maxLength={500} minHeightClass="min-h-24" error={errors["vendorAffiliation"]} />
                </section>

                <section className="space-y-7">
                  <SectionTitle>Community rules</SectionTitle>
                  <TextareaField id="onlyRule" label="What was the only rule for this server?" maxLength={500} minHeightClass="min-h-24" error={errors["onlyRule"]} />
                  <YesNoField name="ruleImportance" label="Do you understand how important that rule is?" error={errors["ruleImportance"]} />
                  <YesNoField name="exposureRiskUnderstanding" label="Do you understand that if you choose to violate that rule and expose us to Discord, you will be the reason many people lose access to safe, legitimate sources — which could put many people at serious risk of coming into contact with dangerous substances?" error={errors["exposureRiskUnderstanding"]} />
                  <YesNoField name="noSharingAgreement" label="Do you agree to never share the name of this server, the server founder’s username, or its invite link on Reddit or other websites without the approval of the Admin Team?" error={errors["noSharingAgreement"]} />
                  <YesNoField name="offensiveLanguageComfort" label="Are you comfortable with language that could be deemed offensive or hate speech?" error={errors["offensiveLanguageComfort"]} />
                  <YesNoField name="threeWarnPolicyAgreement" label="We have a 3-warn policy. Do you understand and agree?" hint="1st warn = 24hr mute, 2nd warn = 7 day mute, 3rd warn = perma ban. Mutes and bans are DM’d a form to appeal." error={errors["threeWarnPolicyAgreement"]} />
                  <YesNoField name="staffAuthorityUnderstanding" label="Admin/Mods/Support Staff have full authority to perma ban and bypass the 3-warn policy. Understand?" error={errors["staffAuthorityUnderstanding"]} />
                  <TextField id="agreementStatement" label="Type the following:" hintMono hint="I, (Your username), understand and agree to all rules and follow all instructions I am given by Support Staff." maxLength={300} error={errors["agreementStatement"]} />
                </section>

                <div>
                  <div className="flex items-start gap-3"><Checkbox id="acknowledgment" checked={acknowledgment} onCheckedChange={value => { setAcknowledgment(value === true); clearError("acknowledgment"); }} className="mt-1" aria-invalid={Boolean(errors["acknowledgment"])} aria-describedby="acknowledgment-error" /><Label htmlFor="acknowledgment" className="text-sm font-normal leading-relaxed">I understand TRS’s purpose and that information shared in the community should be approached thoughtfully and checked against reliable sources.</Label></div>
                  {errors["acknowledgment"] ? <p id="acknowledgment-error" className="mt-2 text-sm text-destructive">{errors["acknowledgment"]}</p> : null}
                </div>
              </fieldset>
              <div className="hidden" aria-hidden="true"><Label htmlFor="website">Website</Label><Input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
              <p className="text-xs leading-relaxed text-muted-foreground">Your answers are submitted for membership review and are not publicly visible. Please do not include sensitive medical details.</p>
              <p className="text-sm leading-relaxed text-muted-foreground">By submitting a membership application, you acknowledge that you have read and agree to the <Link to="/terms" target="_blank" rel="noopener" className="text-primary underline underline-offset-4">Website Terms of Service &amp; Membership Agreement</Link>.</p>
              {failure ? <p role="alert" className="text-sm text-destructive">{failure}</p> : null}
              <Button type="submit" size="lg" disabled={pending} className="h-12 w-full rounded-sm sm:w-auto">{pending ? <><LoaderCircle className="animate-spin motion-reduce:animate-none" /> Submitting…</> : <>Submit application <ArrowUpRight /></>}</Button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
