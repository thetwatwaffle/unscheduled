import { createElement, type ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '@react-email/render';
import { template as application } from '@/lib/email-templates/application-received';
import { template as notification } from '@/lib/email-templates/member-notification';
import { template as vendorApproved } from '@/lib/email-templates/vendor-approved';
import { TEMPLATES } from '@/lib/email-templates/registry';
import SignupEmail from '@/lib/email-templates/signup';
import RecoveryEmail from '@/lib/email-templates/recovery';

// package.json forces a newer "domutils" than the email packages ask for (security fix).
// These fail if that pairing ever stops producing the HTML or the plain-text copy of an email.
const cases: [string, ComponentType<any>, Record<string, unknown>, string][] = [
  ['application', application.component, application.previewData, 'Sample applicant'],
  ['notification', notification.component, notification.previewData, 'Someone tagged you in group chat.'],
  ['vendor approved', vendorApproved.component, vendorApproved.previewData, "You've been approved to be a vendor on TRS Markets."],
  ['signup', SignupEmail, { siteName: 'TRS', siteUrl: 'https://trshub.info', recipient: 'a@example.com', confirmationUrl: 'https://trshub.info/confirm' }, 'https://trshub.info/confirm'],
  ['recovery', RecoveryEmail, { siteName: 'TRS', confirmationUrl: 'https://trshub.info/reset' }, 'https://trshub.info/reset'],
];

describe('Emails render with the forced domutils version', () => {
  it.each(cases)('%s email has HTML and a plain-text copy', async (_name, component, props, expected) => {
    const element = createElement(component, props);
    const html = await render(element);
    const text = await render(element, { plainText: true });
    expect(html).toContain('<html');
    expect(text).toContain(expected);
    expect(text).not.toMatch(/<\/?(html|body|div|table|td|p|a)\b/i);
  });
});

describe('Every registered email', () => {
  it.each(Object.entries(TEMPLATES))('%s renders in the shared TRS design with a plain-text copy', async (_name, entry) => {
    const element = createElement(entry.component, entry.previewData ?? {});
    const html = await render(element);
    const text = await render(element, { plainText: true });
    expect(html).toContain('PRIVACY BY DESIGN.');
    expect(html).toContain('Privacy is not a privilege.');
    expect(text.length).toBeGreaterThan(80);
  });
  it('security alerts use fixed wording and never echo what the caller sent', async () => {
    const entry = TEMPLATES['security-alert']!;
    const text = await render(createElement(entry.component, { alert: 'made-up <b>text</b> 203.0.113.9' }), { plainText: true });
    expect(text).not.toContain('203.0.113.9');
    expect(text).toContain('New sign-in to your account'.toUpperCase());
  });
});
