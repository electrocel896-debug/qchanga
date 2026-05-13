import { JOB_CATEGORIES } from "@/constants/categories";
import type { JobCategory } from "@/types/entities";

export const DEFAULT_CATEGORY_HOURLY_RATE = 6000;

export const CATEGORY_HOURLY_RATES: Record<JobCategory, number> = JOB_CATEGORIES.reduce(
  (rates, category) => ({
    ...rates,
    [category]: DEFAULT_CATEGORY_HOURLY_RATE,
  }),
  {} as Record<JobCategory, number>,
);

export const getHourlyRateForCategory = (category: JobCategory) =>
  CATEGORY_HOURLY_RATES[category] ?? DEFAULT_CATEGORY_HOURLY_RATE;

export const calculateEstimatedTotal = (category: JobCategory, estimatedHours: number) =>
  getHourlyRateForCategory(category) * estimatedHours;
