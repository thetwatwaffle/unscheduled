import type { TemplateEntry } from './registry'
import { BulletList, EmailShell, Notice, Paragraph, PrimaryButton, SITE_URL, SupportBlock } from './kit'

/** Sent once, when a member first confirms an email address of their own. */
function Welcome({ name }: { name?: string }) {
  return <EmailShell preview="Your email is confirmed. Welcome to TRS." heading="Welcome to TRS" name={name ?? null}>
    <Notice kind="success" title="Email confirmed">Your email address is confirmed, so "Forgot password" can now reach you.</Notice>
    <Paragraph>A few things worth doing next:</Paragraph>
    <BulletList items={[
      <><strong>The Vault</strong> is your home page, with a button for every part of TRS.</>,
      <><strong>Account settings</strong> is where you set your unlock code, password and notifications.</>,
      <><strong>Secure Messaging</strong> gives you PGP-encrypted private messages once you create your key.</>,
    ]} />
    <PrimaryButton href={`${SITE_URL}/vault`}>Open the Vault</PrimaryButton>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: Welcome,
  subject: 'Welcome to The Reference Standard',
  displayName: 'Welcome',
  previewData: { name: 'SampleMember' },
} satisfies TemplateEntry
