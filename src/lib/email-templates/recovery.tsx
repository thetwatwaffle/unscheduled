import { EmailShell, Paragraph, PrimaryButton, TamperNotice } from './kit'

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({ siteName, confirmationUrl }: RecoveryEmailProps) => (
  <EmailShell preview={`Reset your password for ${siteName}`} heading="Reset your password" icon="lock">
    <Paragraph>
      We received a request to reset the password on your TRS Hub Marketplace account. Use the button below to choose a new password.
    </Paragraph>
    <PrimaryButton href={confirmationUrl}>Reset Password</PrimaryButton>
    <TamperNotice lead="If you didn't request a password reset:" />
  </EmailShell>
)

export default RecoveryEmail
