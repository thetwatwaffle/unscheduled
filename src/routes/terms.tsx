import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [
    { title: "Website Terms of Service & Membership Agreement — The Reference Standard" },
    { name: "description", content: "The Reference Standard website terms and membership agreement, effective December 1, 2026. Membership, conduct, privacy, and administrative policies." },
    { property: "og:title", content: "TRS — Website Terms of Service & Membership Agreement" },
    { property: "og:description", content: "Read The Reference Standard’s website terms and membership agreement, effective December 1, 2026." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: TermsPage,
});

type TermsSection = { title: string; paragraphs: string[]; bullets?: string[]; after?: string[] };

const sections: TermsSection[] = [
  {
    title: "Acceptance of Terms",
    paragraphs: [
      'By accessing, submitting an application to, or using The Reference Standard website ("TRS" or "the Platform"), you acknowledge that you have read, understood, and agree to these Terms of Service and Membership Agreement.',
      "If you do not agree to these terms, you must discontinue use of the Platform.",
      "These terms apply to all website visitors, applicants, approved members, and individuals accessing Platform resources.",
    ],
  },
  {
    title: "Organizational Purpose",
    paragraphs: [
      "The Reference Standard is an independently operated, private community established around harm reduction, sobriety, personal accountability, education, and mutual support.",
      "The Platform exists to provide access to educational resources, community discussions, informational materials, and other services consistent with the organization's mission.",
    ],
  },
  {
    title: "Eligibility and Membership Applications",
    paragraphs: [
      "TRS operates as a private, invitation-only organization. Access to membership and restricted website resources is subject to application review and administrative approval.",
      "Submitting an application does not guarantee acceptance.",
      "Applicants agree to:",
    ],
    bullets: [
      "Provide accurate and truthful information.",
      "Submit information voluntarily and in good faith.",
      "Refrain from impersonating another individual or misrepresenting their identity.",
      "Respect the organization's membership requirements and administrative decisions.",
    ],
    after: [
      "TRS reserves the right to approve, deny, or decline any membership application at its discretion, subject to applicable law.",
      "Membership is a privilege and does not establish ownership, administrative authority, or an entitlement to continued access.",
    ],
  },
  {
    title: "Application Information and Data Collection",
    paragraphs: [
      "The TRS website collects information voluntarily submitted through its membership application process.",
      "This information is used for purposes including:",
    ],
    bullets: [
      "Reviewing and evaluating membership applications.",
      "Determining eligibility for membership.",
      "Communicating with applicants regarding their applications.",
      "Maintaining necessary administrative membership records.",
      "Protecting the integrity and security of the organization.",
    ],
    after: [
      "Login Information: TRS does not collect login credentials or account passwords through its website application process.",
      "Applicants should not submit passwords, financial account credentials, or other sensitive authentication information through application forms.",
      "Information submitted through the application process should be accurate and limited to what is reasonably necessary for membership consideration.",
      "Additional information concerning the collection, handling, storage, retention, and disclosure of personal information should be addressed in the TRS Privacy Policy.",
    ],
  },
  {
    title: "Acceptable Use and Member Conduct",
    paragraphs: ["Members are expected to conduct themselves responsibly and respectfully.", "The following standards apply throughout the Platform:"],
    bullets: [
      "Treat other members with respect and dignity.",
      "Engage in discussions constructively and in good faith.",
      "Respect differing experiences, perspectives, and opinions.",
      "Avoid deliberately disruptive, hostile, or antagonistic behavior.",
      "Contribute information responsibly and distinguish personal experience from established information.",
      "Respect the organization's mission, resources, and established policies.",
    ],
  },
  {
    title: "Prohibited Activities",
    paragraphs: ["The following activities are prohibited:"],
    bullets: [
      "Harassment, intimidation, threats, or targeted abuse.",
      "Doxxing or unauthorized disclosure of another person's private information.",
      "Fraud, scams, theft, or deliberate financial deception.",
      "Impersonation or misrepresentation.",
      "Unauthorized access attempts, exploitation, or interference with Platform infrastructure.",
      "Distribution of malicious software, phishing links, or harmful code.",
      "Scraping, harvesting, or collecting member information without authorization.",
      "Circumventing access restrictions or sharing restricted materials with unauthorized individuals.",
      "Using the Platform to facilitate unlawful activity.",
      "Deliberately misrepresenting information in a manner that could cause harm to other members.",
    ],
  },
  {
    title: "Privacy and Confidentiality",
    paragraphs: [
      "TRS recognizes the importance of member privacy, particularly given the personal nature of some community discussions.",
      "Members are expected to respect the privacy of other participants.",
      "Without authorization, members must not:",
    ],
    bullets: [
      "Distribute private conversations or communications outside their intended audience.",
      "Publish screenshots or recordings containing identifiable member information.",
      "Disclose another member's personal information.",
      "Share restricted documents, resources, or membership-only materials with unauthorized individuals.",
    ],
    after: [
      "These expectations do not prohibit disclosures required by law or necessary to address legitimate safety concerns.",
      "TRS makes reasonable efforts to protect information under its control but does not guarantee absolute confidentiality, anonymity, or immunity from unauthorized access, technical failures, or third-party service incidents.",
      "Applicants and members should exercise discretion when sharing sensitive personal information.",
    ],
  },
  {
    title: "Educational Content and Harm Reduction Disclaimer",
    paragraphs: [
      "TRS provides educational materials, informational resources, and peer discussions intended to support informed decision-making and harm reduction.",
      "All information provided through the Platform is for general educational and informational purposes only.",
      "TRS is not a medical institution, healthcare provider, pharmacy, or emergency service.",
      "Nothing on the Platform should be interpreted as medical advice, professional diagnosis, or a substitute for consultation with a qualified healthcare professional.",
      "Members are responsible for their own decisions and should seek appropriate professional assistance when necessary.",
    ],
  },
  {
    title: "User-Submitted Content",
    paragraphs: ["Members may contribute written materials, discussions, resources, images, and other content to the Platform.", "By submitting content, you:"],
    bullets: [
      "Retain ownership of content you create, subject to applicable law.",
      "Confirm that you have the necessary rights and permissions to submit it.",
      "Grant TRS a non-exclusive, royalty-free license to host, display, reproduce, and distribute that content as reasonably necessary to operate and maintain the Platform.",
      "Accept responsibility for the content you submit.",
    ],
    after: ["TRS reserves the right to remove, restrict, or moderate submitted content that violates these terms or conflicts with organizational policies."],
  },
  {
    title: "Administrative Authority and Enforcement",
    paragraphs: [
      "The Reference Standard is independently operated and administered.",
      "Authorized administrators retain responsibility for managing the Platform, maintaining organizational standards, reviewing applications, and enforcing established policies.",
      "Depending on the nature and severity of a violation, administrative action may include:",
    ],
    bullets: ["Informal guidance or warnings.", "Removal of individual content.", "Temporary restrictions or suspension.", "Revocation of membership.", "Permanent termination of website access."],
    after: ["TRS reserves the right to take immediate action when circumstances warrant, including situations involving security threats, harassment, exploitation, or conduct that could jeopardize members or the organization."],
  },
  {
    title: "Donations and Financial Contributions",
    paragraphs: [
      "TRS may accept voluntary financial contributions to support organizational operations, website maintenance, subscriptions, community events, prizes, and other mission-related expenses.",
      "Unless expressly stated otherwise:",
    ],
    bullets: [
      "Contributions are voluntary.",
      "Donations do not purchase ownership, membership rights, or administrative privileges.",
      "Financial contributions do not guarantee membership approval or continued access.",
      "TRS retains discretion over the allocation of organizational funds consistent with its stated purpose and applicable policies.",
    ],
    after: ["Separately advertised events, raffles, or promotional activities may be subject to additional terms and conditions."],
  },
  {
    title: "Third-Party Services and External Links",
    paragraphs: [
      "The Platform may incorporate or reference third-party services, websites, applications, or resources.",
      "TRS does not control and is not responsible for the availability, security, accuracy, or policies of external services.",
      "Individuals accessing third-party services do so at their own discretion and are subject to the applicable terms and privacy policies of those providers.",
    ],
  },
  {
    title: "Platform Availability and Limitation of Liability",
    paragraphs: [
      "TRS makes reasonable efforts to maintain the availability, functionality, and security of the Platform.",
      "However, uninterrupted access cannot be guaranteed.",
      'The Platform is provided on an "as available" basis, to the extent permitted by applicable law.',
      "To the maximum extent permitted by law, TRS and its operators disclaim liability for indirect, incidental, consequential, or punitive damages arising from the use of, inability to access, or reliance upon the Platform or its content.",
      "Nothing in these terms excludes liability that cannot legally be excluded or limited.",
    ],
  },
  {
    title: "Suspension and Termination",
    paragraphs: ["TRS reserves the right to suspend, restrict, or terminate website access or membership when:"],
    bullets: [
      "A member violates these terms or associated policies.",
      "Continued access presents a security or operational risk.",
      "Membership is being used to undermine the organization's purpose.",
      "An individual engages in fraudulent, abusive, or otherwise prohibited activity.",
      "Continued access is inconsistent with organizational requirements.",
    ],
    after: ["Individuals may discontinue their participation at any time.", "Termination does not automatically eliminate obligations or responsibilities that arose before termination."],
  },
  {
    title: "Changes to These Terms",
    paragraphs: [
      "TRS reserves the right to modify, update, or replace these terms as the organization and Platform evolve.",
      "Updated versions will be published on the website with a revised effective or last-updated date.",
      "Continued use of the Platform following the effective date of revised terms constitutes acceptance of those changes to the extent permitted by applicable law.",
    ],
  },
  {
    title: "Governing Law and Jurisdiction",
    paragraphs: [
      "These Terms of Service shall be governed by and interpreted in accordance with the laws of the State of New Jersey, United States, without regard to conflict-of-law principles, together with applicable federal laws of the United States.",
      "Any legal proceedings arising from these terms shall be brought before a court of competent jurisdiction in New Jersey, subject to applicable law.",
      "If any provision is determined to be invalid or unenforceable, the remaining provisions shall continue in effect to the extent legally permissible.",
    ],
  },
  {
    title: "Contact and Administrative Inquiries",
    paragraphs: ["Questions, concerns, or requests regarding these Terms of Service may be directed to the authorized administration of The Reference Standard through the official communication channels provided on the website."],
  },
];

function TermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 border-b border-border px-5 py-4 md:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-3 font-mono text-xs uppercase">
          <img src={emblem.url} alt="" className="h-9 w-12 shrink-0 object-contain" /> The Reference Standard
        </Link>
        <Button asChild variant="ghost" size="icon" className="shrink-0"><Link to="/" aria-label="Back to home" title="Back to home"><ArrowLeft /></Link></Button>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-20">
        <div className="max-w-3xl">
          <p className="font-mono text-xs uppercase text-primary">The Reference Standard</p>
          <h1 className="mt-4 font-display text-3xl font-semibold leading-tight md:text-5xl">Website Terms of Service &amp; Membership Agreement</h1>
          <dl className="mt-8 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <div><dt className="inline font-medium text-foreground">Effective Date: </dt><dd className="inline"><time dateTime="2026-12-01">December 1, 2026</time></dd></div>
            <div><dt className="inline font-medium text-foreground">Organization: </dt><dd className="inline">The Reference Standard (TRS)</dd></div>
            <div><dt className="inline font-medium text-foreground">Website: </dt><dd className="inline">https://trshub.info</dd></div>
          </dl>
        </div>
        <div className="mt-12 grid items-start gap-12 border-t border-border pt-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-16">
          <nav aria-label="Agreement contents" className="lg:sticky lg:top-8">
            <h2 className="font-mono text-xs uppercase text-primary">Contents</h2>
            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
              {sections.map((section, index) => <li key={section.title}><a href={`#section-${index + 1}`} className="transition-colors hover:text-primary">{index + 1}. {section.title}</a></li>)}
              <li><a href="#website-data" className="hover:text-primary">Website data &amp; hosting notice</a></li>
            </ol>
          </nav>
          <article className="min-w-0 max-w-3xl space-y-12 text-base leading-relaxed text-muted-foreground">
            {sections.map((section, index) => (
              <section key={section.title} id={`section-${index + 1}`} aria-labelledby={`heading-${index + 1}`} className="scroll-mt-8">
                <h2 id={`heading-${index + 1}`} className="mb-5 font-display text-2xl font-semibold leading-snug text-foreground">{index + 1}. {section.title}</h2>
                <div className="space-y-4">
                  {section.paragraphs.map(text => <p key={text}>{text}</p>)}
                  {section.bullets ? <ul className="list-disc space-y-2 pl-5 marker:text-primary">{section.bullets.map(text => <li key={text}>{text}</li>)}</ul> : null}
                  {section.after?.map(text => <p key={text}>{text}</p>)}
                  {index === 16 ? <p><a href="mailto:Admin@trshub.info" className="text-primary underline underline-offset-4">Admin@trshub.info</a></p> : null}
                </div>
              </section>
            ))}
            <section id="website-data" aria-labelledby="website-data-heading" className="scroll-mt-8 border-t border-border pt-8">
              <h2 id="website-data-heading" className="mb-5 font-display text-2xl font-semibold text-foreground">Website data &amp; hosting notice</h2>
              <div className="space-y-4">
                <p>This notice supplements section 4 and describes the tools currently used on this website.</p>
                <h3 className="font-medium text-foreground">Membership applications and email</h3>
                <p>The application collects your preferred name, Discord username, email address, age, inviter, Discord experience, reasons for applying, optional contributions, and your answers about knowledge, experience, affiliations, and community rules. A request identifier prevents duplicate submissions. TRS administrators receive these answers for private membership review; Lovable Cloud provides the database that stores them. They are not publicly displayed. The application does not request passwords or create a website login.</p>
                <p>If you email Admin@trshub.info, your email address, message, and any attachments are received by the TRS administration and processed by the email providers involved in delivery. Do not send passwords or financial account credentials.</p>
                <h3 className="font-medium text-foreground">Member accounts and access enforcement</h3>
                <p>Member profiles share your display name, chosen profile picture and banner, bio, and favorite vendor and product with other signed-in members. Email addresses and login credentials are not included. Your friend list is private to your account and does not create a reciprocal connection or notify the other member. A recent heartbeat from a visible members-only page shows you as active; the indicator may take up to a minute to go offline after a lost connection. Profile records and friend lists are removed from the live database when the account is deleted.</p>
                <p>Staff-created accounts store your display name, login name, optional Discord username, linked email, and security level. Passwords are handled by Lovable Cloud authentication, not displayed to staff. Signed-in sessions are stored in your browser. For moderation and site access enforcement, TRS privately records IP addresses observed during sign-in and account access, mute expiry times, and ban records. Admins can block recorded IP addresses; Staff and Mods do not receive those IP values. IP blocks can affect other people sharing a connection. Deleting an account removes its live login credentials and member content; hosting backups may retain records under the provider's retention practices.</p>
                <h3 className="font-medium text-foreground">Visitor analytics</h3>
                <p>When anyone opens the home page, TRS privately records the visit for site security: the IP address, the browser and device type, and basic device details the browser reports, such as screen size, language and time zone. These records are not linked to an account, can be viewed only by the site owner and the security officer, and are deleted after 30 days.</p>
                <p>Separately from anonymous visitor analytics, TRS records cumulative time spent on visible members-only pages while you are signed in, linked to your member account. Only active admins can view these per-member totals for community administration. Hidden tabs and public pages are not counted, overlapping tabs are counted once, and interrupted connections or closing a browser may leave a short interval unrecorded. Tracking begins when this feature is enabled; earlier activity is not reconstructed. Totals are retained while your account exists and removed from the live database when your account is deleted.</p>
                <p>On the published website, Lovable's analytics uses no cookies, stores nothing on your device, doesn't keep IP addresses, and doesn't identify visitors. It records the pages visited, where visitors came from, their country, browser, operating system and device type, how long they stay, how fast pages load, errors, and clicks on buttons and links. Detailed data is kept for 90 days and daily summaries for a year.</p>
                <p>We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control signal.</p>
                <p>We count basic visit statistics for every visitor: pages visited, time on page, page speed and errors. This uses no cookies and doesn't identify you.</p>
                <p>Lovable collects this data for us. <a href="https://lovable.dev/privacy" className="text-primary underline underline-offset-4">Lovable's privacy policy</a> explains how it handles it.</p>
                <h3 className="font-medium text-foreground">Hosting and fonts</h3>
                <p>Vendor profile and listing photos are stored in private Lovable Cloud storage and made available to signed-in members through temporary links. A private file inventory tracks whether each photo is used by a store or listing. Photos continuously unused for seven days become eligible for automatic daily removal; photos still in use are retained. Cleanup does not erase copies already downloaded by members or retained in hosting backups.</p>
                <p>Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the same version of the site. It holds no information about you and expires within 7 days.</p>
                <p>The website loads fonts from Google Fonts. When your browser requests them, Google receives your IP address and browser request information. Google handles that information under <a href="https://policies.google.com/privacy" className="text-primary underline underline-offset-4">Google's privacy policy</a>.</p>
              </div>
            </section>
            <div className="border-t border-border pt-8">
              <p className="font-mono text-xs uppercase text-primary">The Reference Standard</p>
              <p className="mt-4">An independent community built on harm reduction, personal accountability, education, and mutual support.</p>
              <p className="mt-4 text-foreground">By submitting a membership application or using restricted areas of trshub.info, you acknowledge that you have read and agree to these Terms of Service and Membership Agreement.</p>
              <Button asChild variant="outline" className="mt-6"><Link to="/apply">Apply to TRS <ArrowUpRight aria-hidden /></Link></Button>
            </div>
          </article>
        </div>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 border-t border-border px-5 py-8 font-mono text-xs uppercase text-muted-foreground md:px-6">
        <span>© {new Date().getFullYear()} The Reference Standard</span>
        <Link to="/contact" className="hover:text-foreground">Contact</Link>
      </footer>
    </div>
  );
}