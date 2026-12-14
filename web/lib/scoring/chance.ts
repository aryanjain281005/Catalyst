type Side = { sent: number; replied: number };

/** ln((n-1)!) for whole numbers. */
const lnGamma = (n: number) => {
  let sum = 0;
  for (let i = 2; i < n; i++) sum += Math.log(i);
  return sum;
};
const lnBeta = (a: number, b: number) => lnGamma(a) + lnGamma(b) - lnGamma(a + b);

/**
 * How likely it is that `one` truly gets more replies than `other`, from 0 to 1.
 * Every reply rate counts as equally likely before the first send (a Beta(1, 1) prior on each),
 * and the sum is exact, so no random sampling is involved.
 */
export function chanceBetter(one: Side, other: Side): number {
  const [a1, b1] = [one.replied + 1, one.sent - one.replied + 1];
  const [a2, b2] = [other.replied + 1, other.sent - other.replied + 1];
  let sum = 0;
  for (let i = 0; i < a1; i++) sum += Math.exp(lnBeta(a2 + i, b1 + b2) - Math.log(b1 + i) - lnBeta(1 + i, b1) - lnBeta(a2, b2));
  return Math.min(1, sum);
}
