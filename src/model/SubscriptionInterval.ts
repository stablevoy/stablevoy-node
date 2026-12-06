/** The unit of a billing interval; intervalCount says how many of them make one period. */
export const SubscriptionInterval = {
  DAY: 'day',
  WEEK: 'week',
  MONTH: 'month',
  YEAR: 'year',
} as const;
