import type { ComponentType } from 'react'
import { template as applicationReceived } from './application-received'
import { template as memberNotification } from './member-notification'
import { template as vendorApproved } from './vendor-approved'
import { template as securityAlert } from './security-alert'
import { template as vendorApplicationReceived } from './vendor-application-received'
import { template as vendorApplicationDeclined } from './vendor-application-declined'
import { template as vendorRemoved } from './vendor-removed'
import { template as welcome } from './welcome'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'application-received': applicationReceived,
  'member-notification': memberNotification,
  'vendor-approved': vendorApproved,
  'security-alert': securityAlert,
  'vendor-application-received': vendorApplicationReceived,
  'vendor-application-declined': vendorApplicationDeclined,
  'vendor-removed': vendorRemoved,
  'welcome': welcome,
}
