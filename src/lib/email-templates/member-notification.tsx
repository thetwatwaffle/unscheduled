import type { TemplateEntry } from './registry'
import { type EmailIcon, EmailShell, Paragraph, PrimaryButton } from './kit'

/** Fixed wording only: never who sent something, what it says, or any order or member detail. */
function MemberNotification({ title = 'TRS notification', body = 'Something needs your attention on TRS.', url = 'https://trshub.info', icon }: { title?: string; body?: string; url?: string; icon?: EmailIcon }) {
  return <EmailShell preview={body} heading={title} {...(icon ? { icon } : {})}>
    <Paragraph>{body}</Paragraph>
    <PrimaryButton href={url}>Open TRS</PrimaryButton>
    <Paragraph muted>You get these emails because you turned on email notifications in your TRS Hub Marketplace account. Log in and open My account to turn them off.</Paragraph>
  </EmailShell>
}

export const template = {
  component: MemberNotification,
  subject: (data: Record<string, any>) => `${typeof data['title'] === 'string' ? data['title'] : 'Notification'} — The Reference Standard`,
  displayName: 'Member notification',
  previewData: { title: 'You were mentioned', body: 'Someone tagged you in group chat.', url: 'https://trshub.info/chat' },
} satisfies TemplateEntry
