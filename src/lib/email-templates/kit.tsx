import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Img, Link, Preview, Text } from '@react-email/components'
// Pictures have see-through backgrounds. The older black-backed files stay on the CDN (unused pointers beside these) because emails already delivered still load them.
import logoAsset from '@/assets/email/email-logo-clear.png.asset.json'
import waffleAsset from '@/assets/email/email-waffle.gif.asset.json'
import lockAsset from '@/assets/email/email-lock-clear.gif.asset.json'
import successAsset from '@/assets/email/email-success-clear.gif.asset.json'
import warningAsset from '@/assets/email/email-warning-clear.gif.asset.json'
import criticalAsset from '@/assets/email/email-critical-clear.gif.asset.json'

/**
 * The TRS master email kit: every email is assembled from these blocks, so a change here
 * restyles all of them. Templates hold only their own wording and props.
 * Email clients ignore stylesheets and classes, so all styling is inline and table-based.
 */

/** Emails are read outside the site, so pictures need the full published address. */
const ASSET_ORIGIN = 'https://trshub.info'
const asset = (pointer: { url: string }) => `${ASSET_ORIGIN}${pointer.url}`

export const SITE_URL = 'https://trshub.info'
export const SUPPORT_URL = `${SITE_URL}/contact`

export const theme = {
  black: '#000000',
  panel: '#121212',
  purple: '#9b4dff',
  purpleDeep: '#74409a',
  magenta: '#ff3dcb',
  silver: '#e8e8ee',
  text: '#c9c9d1',
  muted: '#8d8d98',
  blue: '#3da5ff',
  green: '#39ff14',
  amber: '#ffab1a',
  red: '#ff2a2a',
  font: 'Arial, Helvetica, sans-serif',
  mono: '"Courier New", Courier, monospace',
  radius: '12px',
} as const

const reset = { margin: '0', padding: '0' }
const table = { width: '100%', borderCollapse: 'collapse' as const }

type Children = { children?: React.ReactNode }

function Table({ children, style }: Children & { style?: React.CSSProperties }) {
  return <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ ...table, ...style }}><tbody>{children}</tbody></table>
}

/** Thin purple line with a small diamond in the middle. */
export function Divider({ diamond = true, margin = '26px 0' }: { diamond?: boolean; margin?: string }) {
  const line = <td style={{ verticalAlign: 'middle' }}><div style={{ height: '1px', lineHeight: '1px', fontSize: '1px', backgroundColor: theme.purpleDeep }}>&nbsp;</div></td>
  return <Table style={{ margin }}><tr>
    {line}
    {diamond ? <td width={30} style={{ width: '30px', textAlign: 'center', color: theme.purple, fontSize: '11px', lineHeight: '11px', textShadow: `0 0 6px ${theme.purple}` }}>◆</td> : null}
    {diamond ? line : null}
  </tr></Table>
}

function BrandHeader() {
  return <>
    <Img src={asset(logoAsset)} alt="TRS — The Reference Standard" width={270} height={180} style={{ display: 'block', margin: '0 auto', border: '0', color: theme.silver, fontFamily: theme.font, fontSize: '20px', fontWeight: 700 }} />
    <Text style={{ ...reset, margin: '10px 0 0', textAlign: 'center', color: theme.purple, fontFamily: theme.font, fontSize: '12px', lineHeight: '20px', fontWeight: 700, letterSpacing: '3px', textShadow: `0 0 8px ${theme.purple}` }}>
      PRIVACY BY DESIGN.<br />SECURITY BY DEFAULT.
    </Text>
    <Divider />
  </>
}

const icons = {
  lock: { src: lockAsset, alt: 'Lock opening' },
  success: { src: successAsset, alt: 'Success' },
  warning: { src: warningAsset, alt: 'Warning' },
  critical: { src: criticalAsset, alt: 'Critical alert' },
} as const
export type EmailIcon = keyof typeof icons

export function Signature() {
  return <>
    <Text style={{ ...reset, margin: '0 0 10px', color: theme.text, fontFamily: theme.font, fontSize: '14px', lineHeight: '22px', fontStyle: 'italic' }}>Stay safe. Stay private. Stay Waffley.</Text>
    <table role="presentation" cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'collapse' }}><tbody><tr>
      <td style={{ verticalAlign: 'middle' }}>
        <Text style={{ ...reset, color: theme.silver, fontFamily: theme.font, fontSize: '22px', lineHeight: '26px', fontWeight: 700 }}>TheTwatWaffler™</Text>
      </td>
      <td style={{ verticalAlign: 'middle', paddingLeft: '8px' }}><Img src={asset(waffleAsset)} alt="Waving waffle" width={34} height={34} style={{ display: 'block', border: '0' }} /></td>
    </tr></tbody></table>
    <Text style={{ ...reset, margin: '4px 0 0', color: theme.muted, fontFamily: theme.font, fontSize: '13px', lineHeight: '20px' }}>The Reference Standard</Text>
  </>
}

function BrandFooter() {
  const line = { ...reset, textAlign: 'center' as const, fontFamily: theme.font, color: theme.muted, fontSize: '12px', lineHeight: '20px' }
  return <>
    <Divider />
    <Text style={{ ...line, color: theme.silver, fontWeight: 700, letterSpacing: '3px' }}>THE REFERENCE STANDARD</Text>
    <Text style={{ ...line, margin: '6px 0' }}>Privacy is not a privilege. It's the standard.</Text>
    <Text style={line}>© {new Date().getUTCFullYear()} The Reference Standard. All rights reserved.</Text>
  </>
}

export interface EmailShellProps extends Children {
  /** Short line mail apps show beside the subject. */
  preview: string
  heading: string
  /** Animated picture above the heading. */
  icon?: EmailIcon
  /** false hides the greeting; a name personalises it. */
  greeting?: boolean
  name?: string | null
  signature?: boolean
}

/** The master layout. Every TRS email renders inside it. */
export function EmailShell({ preview, heading, icon, greeting = true, name, signature = true, children }: EmailShellProps) {
  const picture = icon ? icons[icon] : null
  return <Html lang="en" dir="ltr">
    <Head>
      <meta name="color-scheme" content="dark" />
      <meta name="supported-color-schemes" content="dark" />
    </Head>
    <Preview>{preview}</Preview>
    <Body style={{ ...reset, backgroundColor: '#ffffff', fontFamily: theme.font }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} bgcolor={theme.black} style={{ ...table, backgroundColor: theme.black }}><tbody><tr>
        <td align="center" style={{ padding: '24px 12px', backgroundColor: theme.black }}>
          <Container style={{ maxWidth: '600px', width: '100%', margin: '0 auto' }}>
            <BrandHeader />
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} bgcolor={theme.panel} style={{ ...table, borderCollapse: 'separate', backgroundColor: theme.panel, border: `1px solid ${theme.purpleDeep}`, borderRadius: theme.radius, boxShadow: `0 0 18px rgba(155,77,255,0.35)` }}><tbody><tr>
              <td style={{ padding: '28px 24px' }}>
                {picture ? <Img src={asset(picture.src)} alt={picture.alt} width={72} height={72} style={{ display: 'block', margin: '0 auto 14px', border: '0' }} /> : null}
                <Heading as="h1" style={{ ...reset, margin: '0 0 20px', textAlign: 'center', color: theme.silver, fontFamily: theme.font, fontSize: '24px', lineHeight: '32px', fontWeight: 700 }}>{heading}</Heading>
                {greeting ? <Paragraph>{name ? `Hello ${name},` : 'Hello,'}</Paragraph> : null}
                {children}
                {signature ? <><Divider /><Signature /></> : null}
              </td>
            </tr></tbody></table>
            <BrandFooter />
          </Container>
        </td>
      </tr></tbody></table>
    </Body>
  </Html>
}

/** Body text. Use <strong> for bold and <BulletList> for lists. */
export function Paragraph({ children, muted = false }: Children & { muted?: boolean }) {
  return <Text style={{ ...reset, margin: '0 0 16px', color: muted ? theme.muted : theme.text, fontFamily: theme.font, fontSize: muted ? '13px' : '15px', lineHeight: muted ? '20px' : '24px' }}>{children}</Text>
}

export function BulletList({ items }: { items: React.ReactNode[] }) {
  return <ul style={{ margin: '0 0 16px', paddingLeft: '22px', color: theme.text, fontFamily: theme.font, fontSize: '15px', lineHeight: '24px' }}>
    {items.map((item, index) => <li key={index}>{item}</li>)}
  </ul>
}

export function TextLink({ href, children }: Children & { href: string }) {
  return <Link href={href} style={{ color: theme.magenta, textDecoration: 'underline' }}>{children}</Link>
}

const buttonBase = { display: 'inline-block', fontFamily: theme.font, fontSize: '15px', fontWeight: 700, borderRadius: '8px', padding: '14px 28px', textDecoration: 'none', textAlign: 'center' as const }

function ButtonRow({ children }: Children) {
  return <Table style={{ margin: '6px 0 20px' }}><tr><td align="center">{children}</td></tr></Table>
}

/** Main action: purple-to-pink gradient, solid pink where gradients are not drawn. */
export function PrimaryButton({ href, children }: Children & { href: string }) {
  return <ButtonRow><Button href={href} style={{ ...buttonBase, backgroundColor: '#c23bd6', backgroundImage: `linear-gradient(90deg, ${theme.purple}, ${theme.magenta})`, color: '#ffffff', boxShadow: '0 0 14px rgba(255,61,203,0.45)' }}>{children}</Button></ButtonRow>
}

export function SecondaryButton({ href, children }: Children & { href: string }) {
  return <ButtonRow><Button href={href} style={{ ...buttonBase, backgroundColor: theme.black, color: theme.silver, border: `1px solid ${theme.magenta}` }}>{children}</Button></ButtonRow>
}

function Panel({ children, color = theme.purpleDeep, background = theme.black }: Children & { color?: string; background?: string }) {
  return <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} bgcolor={background} style={{ ...table, borderCollapse: 'separate', margin: '0 0 18px', backgroundColor: background, border: `1px solid ${color}`, borderRadius: '10px' }}><tbody><tr>
    <td style={{ padding: '14px 16px' }}>{children}</td>
  </tr></tbody></table>
}

const panelTitle = (color: string) => ({ ...reset, margin: '0 0 4px', color, fontFamily: theme.font, fontSize: '13px', lineHeight: '20px', fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase' as const })
const panelText = { ...reset, color: theme.text, fontFamily: theme.font, fontSize: '14px', lineHeight: '22px' }

/** Dark container for a short, non-sensitive summary. */
export function InfoPanel({ title, children }: Children & { title?: string }) {
  return <Panel background="#1a1a1a" color="#2c2c33">
    {title ? <Text style={panelTitle(theme.silver)}>{title}</Text> : null}
    <Text style={panelText}>{children}</Text>
  </Panel>
}

const notices = {
  success: { color: theme.green, icon: 'success' },
  warning: { color: theme.magenta, icon: 'warning' },
  critical: { color: theme.red, icon: 'critical' },
  info: { color: theme.blue, icon: null },
} as const

/** Success, warning and critical notices carry the animated TRS icons; info uses a blue "i". */
export function Notice({ kind, title, children }: Children & { kind: keyof typeof notices; title?: string }) {
  const { color, icon } = notices[kind]
  return <Panel color={color}>
    <Table><tr>
      <td width={56} style={{ width: '56px', verticalAlign: 'middle', paddingRight: '12px' }}>
        {icon
          ? <Img src={asset(icons[icon].src)} alt={icons[icon].alt} width={52} height={52} style={{ display: 'block', border: '0' }} />
          : <div style={{ width: '36px', height: '36px', lineHeight: '36px', margin: '0 auto', borderRadius: '18px', border: `2px solid ${color}`, color, textAlign: 'center', fontFamily: 'Georgia, serif', fontSize: '20px', fontWeight: 700, fontStyle: 'italic' }}>i</div>}
      </td>
      <td style={{ verticalAlign: 'middle' }}>
        {title ? <Text style={panelTitle(color)}>{title}</Text> : null}
        <Text style={panelText}>{children}</Text>
      </td>
    </tr></Table>
  </Panel>
}

/** Large centred code with its time limit underneath. */
export function VerificationCode({ code, expires }: { code: string; expires?: string }) {
  return <Panel color={theme.purple}>
    <Text style={{ ...reset, textAlign: 'center', color: theme.silver, fontFamily: theme.mono, fontSize: '34px', lineHeight: '44px', fontWeight: 700, letterSpacing: '8px' }}>{code}</Text>
    {expires ? <Text style={{ ...reset, margin: '6px 0 0', textAlign: 'center', color: theme.muted, fontFamily: theme.font, fontSize: '13px', lineHeight: '20px' }}>{expires}</Text> : null}
  </Panel>
}

export function ExpirationNotice({ children }: Children) {
  return <Text style={{ ...reset, margin: '0 0 16px', textAlign: 'center', color: theme.amber, fontFamily: theme.font, fontSize: '13px', lineHeight: '20px' }}>⏳ {children}</Text>
}

const badgeColors = { positive: theme.green, pending: theme.amber, negative: theme.red, neutral: theme.purple } as const

export function StatusBadge({ tone = 'neutral', children }: Children & { tone?: keyof typeof badgeColors }) {
  const color = badgeColors[tone]
  return <span style={{ display: 'inline-block', padding: '3px 12px', borderRadius: '999px', border: `1px solid ${color}`, color, fontFamily: theme.font, fontSize: '12px', lineHeight: '18px', fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase' }}>{children}</span>
}

/** Label-and-value rows for non-sensitive details. Stacked, so long values wrap on phones. */
export function DetailsTable({ rows }: { rows: { label: string; value: React.ReactNode }[] }) {
  if (rows.length === 0) return null
  return <Table style={{ margin: '0 0 18px' }}>
    {rows.map((row, index) => <tr key={index}><td style={{ padding: '0 0 12px' }}>
      <Divider margin="0 0 12px" />
      <Text style={{ ...reset, margin: '0 0 4px', color: theme.purple, fontFamily: theme.font, fontSize: '12px', lineHeight: '18px', fontWeight: 700 }}>{row.label}</Text>
      <Text style={{ ...reset, color: theme.silver, fontFamily: theme.font, fontSize: '14px', lineHeight: '22px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.value}</Text>
    </td></tr>)}
  </Table>
}

export function AnnouncementPanel({ title, children }: Children & { title: string }) {
  return <Panel color={theme.magenta} background="#1a0a1c">
    <Text style={panelTitle(theme.magenta)}>{title}</Text>
    <Text style={panelText}>{children}</Text>
  </Panel>
}

/** What to do when the recipient did not ask for this email. */
export function SecurityNotice({ children }: Children) {
  return <Panel color="#2c2c33">
    <Text style={panelTitle(theme.purple)}>Security notice</Text>
    <Text style={{ ...panelText, fontSize: '13px', lineHeight: '20px' }}>{children}</Text>
  </Panel>
}

/** Owner's wording (29 Dec 2026) for every email about an existing account: staff match the reported time against sign-in records. */
export const TAMPER_STEPS = 'Please change your password immediately and immediately notify staff that your account has been tampered with. Please include the date and time this email was received when notifying staff so they can investigate.'

/** The security notice for emails about an existing account: a short "if this wasn't you" lead, then the owner's fixed steps. */
export function TamperNotice({ lead }: { lead: string }) {
  return <SecurityNotice>{lead} {TAMPER_STEPS}</SecurityNotice>
}

/** Help lives behind the login; the email only points there. */
export function SupportBlock() {
  return <Paragraph muted>Need help? Log in to TRS and open <TextLink href={SUPPORT_URL}>Contact Us</TextLink>. For your safety, TRS staff never ask for your password or codes by email.</Paragraph>
}
