import { EmailShell, Paragraph, PrimaryButton, SecurityNotice } from './kit'

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({ siteName, confirmationUrl }: RecoveryEmailProps) => (
  <EmailShell preview={`Reset your password for ${siteName}`} heading="Reset your password" icon="lock">
    <Paragraph>
      We received a request to reset your password for {siteName}. Use the button below to choose a new password.
    </Paragraph>
    <PrimaryButton href={confirmationUrl}>Reset Password</PrimaryButton>
    <SecurityNotice>
      If you didn't request a password reset, you can safely ignore this email. Your password will not be changed.
    </SecurityNotice>
  </EmailShell>
)

export default RecoveryEmail
