import type { TemplateEntry } from './registry'
import { EmailShell, Paragraph, SupportBlock } from './kit'

/** Fixed wording: never the reviewer, the reasons or anything from the application. */
function VendorApplicationDeclined({ name }: { name?: string }) {
  return <EmailShell preview="An update on your vendor application." heading="Your vendor application" name={name ?? null}>
    <Paragraph>Thank you for applying to become a vendor on TRS Markets. After reviewing your application, the admin team has decided not to approve it at this time.</Paragraph>
    <Paragraph>This doesn't affect your membership, and you're welcome to apply again in the future.</Paragraph>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: VendorApplicationDeclined,
  subject: 'TRS — An update on your vendor application',
  displayName: 'Vendor application not approved',
  previewData: { name: 'SampleMember' },
} satisfies TemplateEntry
