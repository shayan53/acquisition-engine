export type SearchJobRecord = {
  id: string;
  label: string;
  industry: string;
  location: string;
  radiusMiles: number | null;
  businessName: string | null;
  leadCount: number;
  frequency: string | null;
  active: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
};

export type LeadRecord = {
  id: string;
  company: string;
  ownerName: string | null;
  ownerTitle: string | null;
  industry: string;
  website: string | null;
  phone: string | null;
  ownerEmail: string | null;
  address: string | null;
  revenueBand: string | null;
  enrichmentStatus: string;
  prepStatus: string;
  crmStatus: string;
  stage: string;
  notes: string | null;
};
