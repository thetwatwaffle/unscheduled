import { EmailShell, Paragraph, PrimaryButton, SecurityNotice, TextLink } from './kit'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({ siteName, siteUrl, recipient, confirmationUrl }: SignupEmailProps) => (
  <EmailShell preview={`Confirm your email for ${siteName}`} heading="Confirm your email" icon="lock">
    <Paragraph>
      Thanks for signing up for <TextLink href={siteUrl}><strong>{siteName}</strong></TextLink>.
    </Paragraph>
    <Paragraph>
      Please confirm your email address (<strong>{recipient}</strong>) with the button below.
    </Paragraph>
    <PrimaryButton href={confirmationUrl}>Verify Email</PrimaryButton>
    <SecurityNotice>If you didn't create an account, you can safely ignore this email.</SecurityNotice>
  </EmailShell>
)

export default SignupEmail
