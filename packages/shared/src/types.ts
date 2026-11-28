import type {
  CAMPAIGN_STATUSES,
  COMMERCIAL_STAGES,
  CONSENT_STATUSES,
  CONTACT_CLASSIFICATIONS,
  MESSAGE_DIRECTIONS,
  MESSAGE_STATUSES,
  ROLES,
} from './constants';

export type Classification = (typeof CONTACT_CLASSIFICATIONS)[number];
export type CommercialStage = (typeof COMMERCIAL_STAGES)[number];
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export type Role = (typeof ROLES)[number];

export interface NormalizedIncomingMessage {
  wamid: string;
  contactWaId: string;
  phoneE164: string;
  name?: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'interactive' | 'unknown';
  text?: string;
  timestamp: number;
  mediaId?: string;
  mediaMimeType?: string;
}

export interface MessageStatusUpdate {
  wamid: string;
  status: MessageStatus;
  timestamp: number;
  errorCode?: number;
  errorTitle?: string;
  pricingCategory?: string;
  billable?: boolean;
}

export interface ProviderSendResult {
  providerMessageId: string;
  acceptedAt: string;
  pacingStatus?: string;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export interface SegmentConditions {
  classifications?: Classification[];
  tags?: string[];
  productInterest?: string[];
  campaignOrigin?: string[];
  hasPurchased?: boolean;
  inactiveDays?: number;
  consentRequired?: boolean;
}
