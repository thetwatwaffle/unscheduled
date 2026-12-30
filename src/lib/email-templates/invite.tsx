import { EmailShell, Paragraph, PrimaryButton, SecurityNotice, TextLink } from './kit'

interface InviteEmailProps {
  siteName: string
  siteUrl: string
  confirmationUrl: string
}

export const InviteEmail = ({ siteName, siteUrl, confirmationUrl }: InviteEmailProps) => (
  <EmailShell preview={`You've been invited to join ${siteName}`} heading="You've been invited">
    <Paragraph>
      You've been invited to join <TextLink href={siteUrl}><strong>{siteName}</strong></TextLink>. Use the button
      below to accept the invitation and create your account.
    </Paragraph>
    <PrimaryButton href={confirmationUrl}>Accept Invitation</PrimaryButton>
    <SecurityNotice>If you weren't expecting this invitation, you can safely ignore this email.</SecurityNotice>
  </EmailShell>
)

export default InviteEmail
