import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

/** Fixed wording only: never who sent something, what it says, or any order or member detail. */
function MemberNotification({ title = 'TRS notification', body = 'Something needs your attention on TRS.', url = 'https://trshub.info' }: { title?: string; body?: string; url?: string }) {
  return <Html lang="en"><Head /><Preview>{body}</Preview>
    <Body style={styles.body}><Container style={styles.container}>
      <Text style={styles.brand}>THE REFERENCE STANDARD</Text>
      <Heading style={styles.heading}>{title}</Heading>
      <Text style={styles.text}>{body}</Text>
      <Button href={url} style={styles.button}>Open TRS</Button>
      <Text style={styles.footer}>You get these emails because you turned on email notifications in your TRS account. Log in and open My account to turn them off.</Text>
    </Container></Body>
  </Html>
}

export const template = {
  component: MemberNotification,
  subject: (data: Record<string, any>) => `${typeof data['title'] === 'string' ? data['title'] : 'Notification'} — The Reference Standard`,
  displayName: 'Member notification',
  previewData: { title: 'You were mentioned', body: 'Someone tagged you in group chat.', url: 'https://trshub.info/chat' },
} satisfies TemplateEntry

const styles = {
  body: { backgroundColor: '#ffffff', color: '#17141b', fontFamily: 'Arial, sans-serif' },
  container: { padding: '32px 24px', maxWidth: '560px' },
  brand: { color: '#74409a', fontWeight: 700 },
  heading: { fontSize: '24px' },
  text: { fontSize: '16px', lineHeight: '24px' },
  button: { backgroundColor: '#74409a', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontWeight: 700, textDecoration: 'none' },
  footer: { marginTop: '28px', color: '#6b6672', fontSize: '13px', lineHeight: '20px' },
}
