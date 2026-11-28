export type ReenAdsCopy = {
  id?: string;
  headline?: string | null;
  primaryText?: string | null;
  description?: string | null;
  cta?: string | null;
  isSelected?: boolean;
};

export type ReenAdsVariant = {
  id?: string;
  name?: string | null;
  angle?: string | null;
  headline?: string | null;
  primaryText?: string | null;
  description?: string | null;
  cta?: string | null;
  imageMediaId?: string | null;
  imageUrl?: string | null;
  targetUrl?: string | null;
  status?: string | null;
  copies?: ReenAdsCopy[];
};

export type ReenAdsStrategy = {
  id?: string;
  name?: string | null;
  strategyKey?: string | null;
  strategyLabel?: string | null;
  status?: string | null;
  audience?: Record<string, unknown> | null;
  budget?: Record<string, unknown> | null;
  placements?: Record<string, unknown> | null;
  optimizationGoal?: string | null;
  billingEvent?: string | null;
};