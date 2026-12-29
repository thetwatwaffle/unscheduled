import { EmailShell, Paragraph, TamperNotice, VerificationCode } from './kit'

interface ReauthenticationEmailProps {
  token: string
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <EmailShell preview="Your verification code" heading="Verify your identity" icon="lock">
    <Paragraph>Use the code below to confirm your identity.</Paragraph>
    <VerificationCode code={token} expires="This code will expire shortly." />
    <TamperNotice lead="If you didn't request this code:" />
  </EmailShell>
)

export default ReauthenticationEmail
