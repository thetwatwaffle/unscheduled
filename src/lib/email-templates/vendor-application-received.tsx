import type { TemplateEntry } from './registry'
import { EmailShell, Notice, Paragraph, SupportBlock } from './kit'

/** Confirms a vendor application arrived. Carries none of its answers or evidence. */
function VendorApplicationReceived({ name }: { name?: string }) {
  return <EmailShell preview="We received your vendor application." heading="Vendor application received" name={name ?? null}>
    <Notice kind="info" title="We've got it">Your application to become a vendor on TRS Markets has been received.</Notice>
    <Paragraph>The admin team will review it. You'll get another email once a decision has been made, so there's nothing more you need to do for now.</Paragraph>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: VendorApplicationReceived,
  subject: 'TRS — We received your vendor application',
  displayName: 'Vendor application received',
  previewData: { name: 'SampleMember' },
} satisfies TemplateEntry
