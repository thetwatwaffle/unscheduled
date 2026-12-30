import { DetailsTable, EmailShell, Paragraph } from './kit'
import type { TemplateEntry } from './registry'
import type { ApplicationInput } from '../application-schema'

export const APPLICATION_RECIPIENT = 'Admin@trshub.info'

export const applicationFields = [
  ['preferredName', 'Preferred name'],
  ['discordUsername', 'Discord username'],
  ['email', 'Email address'],
  ['age', 'Age'],
  ['invitedBy', 'Who invited you to the server?'],
  ['discordExperience', 'How long have you used Discord?'],
  ['reason', 'Why do you want to join TRS?'],
  ['contribution', 'What would you like to learn or contribute?'],
  ['opsecMeaning', 'What does OPSEC mean?'],
  ['rcMeaning', 'What does RC stand for?'],
  ['rcPurchasingExperience', 'Do you have experience purchasing RCs from the CN or DW?'],
  ['dbgAccount', 'Do you have an account on DBG? If yes, what is your username?'],
  ['vendorAffiliation', 'Are you affiliated with any vendors? (On the DW or CN)'],
  ['onlyRule', 'What was the only rule for this server?'],
  ['ruleImportance', 'Do you understand how important that rule is?'],
  ['exposureRiskUnderstanding', 'Do you understand that violating that rule and exposing the community to Discord could cause people to lose access to sources and risk encountering dangerous substances?'],
  ['noSharingAgreement', 'Do you agree not to share the server name, founder’s username or invite link without Admin Team approval?'],
  ['offensiveLanguageComfort', 'Are you comfortable with language that could be deemed offensive or hate speech?'],
  ['threeWarnPolicyAgreement', 'Do you understand and agree to the 3-warn policy (24hr mute, 7 day mute, permanent ban; appeals available)?'],
  ['staffAuthorityUnderstanding', 'Do you understand staff can permanently ban and bypass the 3-warn policy?'],
  ['agreementStatement', 'Typed membership agreement'],
  ['acknowledgment', 'Community purpose and responsible information acknowledgment'],
] as const satisfies ReadonlyArray<readonly [keyof ApplicationInput, string]>

export function applicationAnswers(application: Partial<ApplicationInput>) {
  return applicationFields.map(([key, question]) => ({
    key, question, answer: typeof application[key] === 'boolean'
      ? (application[key] ? 'Yes' : 'No')
      : String(application[key] || 'Not provided'),
  }))
}

function ApplicationReceived({ application = {}, submittedAt = '' }: { application?: Partial<ApplicationInput>; submittedAt?: string }) {
  return <EmailShell preview="A completed TRS membership application is ready for review." heading="New membership application" greeting={false} signature={false}>
    <DetailsTable rows={[
      { label: 'Submitted', value: submittedAt || 'Not provided' },
      { label: 'Application reference', value: application.requestId || 'Not provided' },
      ...applicationAnswers(application).map(({ question, answer }) => ({ label: question, value: answer })),
    ]} />
    <Paragraph muted>The application is also saved privately for administrative review. This notification does not grant membership.</Paragraph>
  </EmailShell>
}

export const template = {
  component: ApplicationReceived,
  subject: 'New membership application — The Reference Standard',
  displayName: 'Completed membership application',
  to: APPLICATION_RECIPIENT,
  previewData: { application: { preferredName: 'Sample applicant', discordUsername: 'sample.applicant', email: 'applicant@example.com', reason: 'I would like to learn and support the community.', acknowledgment: true }, submittedAt: 'December 1, 2026, 14:38 UTC' },
} satisfies TemplateEntry
