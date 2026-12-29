import type { TemplateEntry } from './registry'
import { EmailShell, Notice, Paragraph, SupportBlock } from './kit'

function VendorRemoved({ name }: { name?: string }) {
  return <EmailShell preview="Your vendor store on TRS Markets has been removed." heading="Your vendor status has ended" name={name ?? null}>
    <Notice kind="warning" title="Store removed">Your vendor store on TRS Markets has been removed, along with its listings.</Notice>
    <Paragraph>Your TRS membership is not affected, and you can still log in as usual.</Paragraph>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: VendorRemoved,
  subject: 'TRS — Your vendor status has ended',
  displayName: 'Vendor status removed',
  previewData: { name: 'SampleMember' },
} satisfies TemplateEntry
