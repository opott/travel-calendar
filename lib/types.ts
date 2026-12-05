export type Mode = "drive" | "walk" | "transit";
export type Direction = "out" | "back";

export interface TravelTags {
  from: string;
  to?: string;
  mode: Mode;
  buffer: number;
  returnTrip: boolean;
}

export interface SourceEvent {
  calendarId: string;
  id: string;
  title: string;
  description: string;
  location?: string;
  allDay: boolean;
  start: Date;
  end: Date;
}

export interface Journey {
  /** Stable per source event and direction. */
  key: string;
  direction: Direction;
  sourceTitle: string;
  from: string;
  to: string;
  mode: Mode;
  /** Latest arrival for outward journeys, earliest departure for return ones. */
  anchor: Date;
  /** Changes whenever the request itself changes. */
  requestHash: string;
}

export type PlanStatus = "ok" | "delayed" | "check";

export interface Plan {
  departure: Date;
  arrival: Date;
  label: string;
  lines: string[];
  warnings: string[];
  status: PlanStatus;
  fingerprint: string;
  sources: string;
}

export interface TravelEvent {
  id: string;
  key: string;
  title: string;
  description: string;
  start: Date;
  end: Date;
  requestHash: string;
  fingerprint: string;
  status: PlanStatus;
  checkedAt: Date;
  stale: boolean;
}

export interface Point {
  lat: number;
  lon: number;
}
