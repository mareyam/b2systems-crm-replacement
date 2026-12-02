/** Application defaults used for flags and metrics. These are NOT lender requirements. */
export const SETTINGS = {
  lowBalanceThreshold: 500, // inferred: B2 shows 0 low-balance days where the lowest balance was $816, so its limit is below that
  revenueDeclinePct: 15,
  nsfPerMonth: 3,
  burdenMedium: 0.15,
  burdenHigh: 0.3,
  unusualDepositMultiple: 4,
  concentrationShare: 0.75,
  depositCvHigh: 1.0,
};
