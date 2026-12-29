import type { TemplateEntry } from './registry'
import { BulletList, EmailShell, Notice, Paragraph, PrimaryButton, SITE_URL, SupportBlock } from './kit'

/** Sent once when an admin turns a member into a vendor. Carries no store, order or application details. */
function VendorApproved({ name }: { name?: string }) {
  return <EmailShell preview="Congratulations! You've been approved to be a vendor on TRS." heading="You're approved as a vendor" name={name ?? null}>
    <Notice kind="success" title="Congratulations">You've been approved to be a vendor on TRS Markets.</Notice>
    <Paragraph>Your store is ready for you to set up. Log in to TRS and open <strong>My Store</strong> to get started:</Paragraph>
    <BulletList items={[
      'Add your store details and pictures',
      'Fill in your harm reduction information and store terms',
      'Post your first listings',
    ]} />
    <PrimaryButton href={`${SITE_URL}/vendor`}>Open My Store</PrimaryButton>
    <Paragraph>Welcome aboard. We're glad to have you selling with us.</Paragraph>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: VendorApproved,
  subject: "TRS — You've been approved as a vendor",
  displayName: 'Vendor approved',
  previewData: { name: 'SampleVendor' },
} satisfies TemplateEntry
