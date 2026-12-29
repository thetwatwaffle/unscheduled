import { DetailsTable, EmailShell, Paragraph, PrimaryButton, SecurityNotice } from './kit'

interface EmailChangeEmailProps {
  siteName: string
  // oldEmail is the user's current address (HookData.OldEmail). For the
  // NEW-recipient half of a secure email_change fanout, `email` equals the
  // recipient (NEW), so the "from" line must render oldEmail to read
  // "from OLD to NEW" instead of "from NEW to NEW".
  oldEmail: string
  email: string
  newEmail: string
  confirmationUrl: string
}

export const EmailChangeEmail = ({ siteName, oldEmail, newEmail, confirmationUrl }: EmailChangeEmailProps) => (
  <EmailShell preview={`Confirm your email change for ${siteName}`} heading="Confirm your email change" icon="lock">
    <Paragraph>You asked to change the email address on your TRS Hub Marketplace account.</Paragraph>
    <DetailsTable rows={[
      ...(oldEmail ? [{ label: 'Current address', value: oldEmail }] : []),
      ...(newEmail ? [{ label: 'New address', value: newEmail }] : []),
    ]} />
    <Paragraph>Use the button below to confirm this change.</Paragraph>
    <PrimaryButton href={confirmationUrl}>Confirm Email Change</PrimaryButton>
    <SecurityNotice>If you didn't request this change, please secure your account immediately.</SecurityNotice>
  </EmailShell>
)

export default EmailChangeEmail
