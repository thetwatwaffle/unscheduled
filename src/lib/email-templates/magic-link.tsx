import { EmailShell, ExpirationNotice, Paragraph, PrimaryButton, TamperNotice } from './kit'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <EmailShell preview={`Your login link for ${siteName}`} heading="Your login link" icon="lock">
    <Paragraph>Use the button below to log in to your TRS Hub Marketplace account.</Paragraph>
    <PrimaryButton href={confirmationUrl}>Log In</PrimaryButton>
    <ExpirationNotice>This link will expire shortly.</ExpirationNotice>
    <TamperNotice lead="If you didn't request this link:" />
  </EmailShell>
)

export default MagicLinkEmail
