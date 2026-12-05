/** Rolling 24 hour count of Transitous planning requests, in hourly buckets. */
export type Buckets = Record<string, number>;

export const LIMIT = 600;
export const NEARLY = 500;
const hourOf = (now: Date) => Math.floor(now.getTime() / 3_600_000);

export class Budget {
  private buckets: Buckets;
  constructor(saved: Buckets, private now: Date) {
    const oldest = hourOf(now) - 23;
    this.buckets = Object.fromEntries(Object.entries(saved).filter(([hour]) => Number(hour) >= oldest));
  }
  used(): number {
    return Object.values(this.buckets).reduce((sum, n) => sum + n, 0);
  }
  spend(): void {
    if (this.used() >= LIMIT) throw new Error("Daily public transport request limit reached");
    const hour = String(hourOf(this.now));
    this.buckets[hour] = (this.buckets[hour] ?? 0) + 1;
  }
  save(): Buckets {
    return { ...this.buckets };
  }
}
