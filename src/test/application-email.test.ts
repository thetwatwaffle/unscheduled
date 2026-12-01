import { describe, expect, it } from 'vitest';
import { applicationAnswers, applicationFields, template } from '@/lib/email-templates/application-received';
import { applicationSchema } from '@/lib/application-schema';
import { allowApplicationRequest } from '@/lib/application-rate-limit.server';

describe('Owner application notifications', () => {
  it('always addresses the owner rather than the applicant', () => {
    expect(template.to).toBe('Admin@trshub.info');
  });
  it('includes every submitted answer, excluding only the request reference and anti-spam field', () => {
    expect(applicationFields.map(([key]) => key).sort()).toEqual(Object.keys(applicationSchema.shape).filter(key => key !== 'requestId' && key !== 'website').sort());
  });
  it('retains multiline answers and negative responses for review', () => {
    const answers = applicationAnswers({ discordUsername: 'alex.community', reason: 'First line\nSecond line', offensiveLanguageComfort: 'no', acknowledgment: true });
    expect(answers.find(item => item.key === 'discordUsername')?.answer).toBe('alex.community');
    expect(answers.find(item => item.key === 'reason')?.answer).toBe('First line\nSecond line');
    expect(answers.find(item => item.key === 'offensiveLanguageComfort')?.answer).toBe('no');
    expect(answers.find(item => item.key === 'acknowledgment')?.answer).toBe('Yes');
  });
  it('bounds submission bursts and allows requests after the window expires', () => {
    for (let i = 0; i < 10; i++) expect(allowApplicationRequest('test-address', 1000)).toBe(true);
    expect(allowApplicationRequest('test-address', 1001)).toBe(false);
    expect(allowApplicationRequest('test-address', 601000)).toBe(true);
  });
});