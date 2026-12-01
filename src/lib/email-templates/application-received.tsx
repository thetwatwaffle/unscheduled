import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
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
  return <Html lang="en"><Head /><Preview>A completed TRS membership application is ready for review.</Preview>
    <Body style={styles.body}><Container style={styles.container}>
      <Text style={styles.brand}>THE REFERENCE STANDARD</Text>
      <Heading style={styles.heading}>New membership application</Heading>
      <Text>Submitted: {submittedAt || 'Not provided'}</Text>
      <Text>Application reference: {application.requestId || 'Not provided'}</Text>
      {applicationAnswers(application).map(({ key, question, answer }) => <Section key={key} style={styles.section}>
        <Text style={styles.question}>{question}</Text><Text style={styles.answer}>{answer}</Text>
      </Section>)}
      <Text>The application is also saved privately for administrative review. This notification does not grant membership.</Text>
    </Container></Body>
  </Html>
}

export const template = {
  component: ApplicationReceived,
  subject: 'New membership application — The Reference Standard',
  displayName: 'Completed membership application',
  to: APPLICATION_RECIPIENT,
  previewData: { application: { preferredName: 'Sample applicant', discordUsername: 'sample.applicant', email: 'applicant@example.com', reason: 'I would like to learn and support the community.', acknowledgment: true }, submittedAt: 'December 1, 2026, 14:38 UTC' },
} satisfies TemplateEntry

const styles = {
  body: { backgroundColor: '#ffffff', color: '#17141b', fontFamily: 'Arial, sans-serif' },
  container: { padding: '32px 24px', maxWidth: '640px' },
  brand: { color: '#74409a', fontWeight: 700 },
  heading: { fontSize: '26px' },
  section: { borderTop: '1px solid #d8d5dd', padding: '12px 0' },
  question: { fontWeight: 700, margin: '0 0 8px' },
  answer: { whiteSpace: 'pre-wrap' as const, overflowWrap: 'anywhere' as const, margin: '0', lineHeight: '24px' },
}