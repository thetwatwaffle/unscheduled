import { EmailShell, ExpirationNotice, Paragraph, PrimaryButton, SecurityNotice } from './kit'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <EmailShell preview={`Your login link for ${siteName}`} heading="Your login link" icon="lock">
    <Paragraph>Use the button below to log in to {siteName}.</Paragraph>
    <PrimaryButton href={confirmationUrl}>Log In</PrimaryButton>
    <ExpirationNotice>This link will expire shortly.</ExpirationNotice>
    <SecurityNotice>If you didn't request this link, you can safely ignore this email.</SecurityNotice>
  </EmailShell>
)

export default MagicLinkEmail
