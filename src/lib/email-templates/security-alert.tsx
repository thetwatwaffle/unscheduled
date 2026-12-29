import type { TemplateEntry } from './registry'
import { EmailShell, Notice, Paragraph, PrimaryButton, SecurityNotice, SITE_URL, SupportBlock } from './kit'

/** Fixed wording per alert. Never an address, a location, a device or anything the caller typed. */
const ALERTS = {
  password_changed: {
    subject: 'TRS — Your password was changed',
    heading: 'Your password was changed',
    kind: 'critical',
    notice: 'The password for your TRS account was just changed.',
    ifNotYou: 'If you didn\'t change it, use "Forgot password" on the login page right away to set a new one, then tell the admin team.',
  },
  email_change_requested: {
    subject: 'TRS — Email change requested',
    heading: 'Email change requested',
    kind: 'warning',
    notice: 'Someone asked to change the email address on your TRS account. Nothing changes until the new address is confirmed.',
    ifNotYou: 'If this wasn\'t you, log in and change your password right away, then tell the admin team.',
  },
  new_sign_in: {
    subject: 'TRS — New sign-in to your account',
    heading: 'New sign-in to your account',
    kind: 'warning',
    notice: 'Your TRS account was just signed in to from a network and device we haven\'t seen you use before.',
    ifNotYou: 'If this wasn\'t you, log in and change your password right away, then tell the admin team.',
  },
} as const
export type SecurityAlert = keyof typeof ALERTS

function pick(alert: unknown) {
  return typeof alert === 'string' && Object.hasOwn(ALERTS, alert) ? ALERTS[alert as SecurityAlert] : ALERTS.new_sign_in
}

function SecurityAlertEmail({ alert, name }: { alert?: string; name?: string }) {
  const a = pick(alert)
  return <EmailShell preview={a.notice} heading={a.heading} name={name ?? null}>
    <Notice kind={a.kind} title="Security alert">{a.notice}</Notice>
    <Paragraph>If this was you, there is nothing you need to do.</Paragraph>
    <SecurityNotice>{a.ifNotYou}</SecurityNotice>
    <PrimaryButton href={`${SITE_URL}/auth`}>Go to TRS</PrimaryButton>
    <SupportBlock />
  </EmailShell>
}

export const template = {
  component: SecurityAlertEmail,
  subject: (data: Record<string, any>) => pick(data['alert']).subject,
  displayName: 'Security alert',
  previewData: { alert: 'password_changed', name: 'SampleMember' },
} satisfies TemplateEntry
