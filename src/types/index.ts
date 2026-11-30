// Types for Israel Ministry of Transportation API (cabs.co.il)

export interface BusLine {
  id: string;
  name: string;
  operator_id: string;
  operator_name: string;
}

export interface BusStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  city?: string;
}

export interface BusArrival {
  line_id: string;
  line_name: string;
  stop_id?: string;
  estimated_arrival: string; // ISO datetime
  scheduled_arrival: string; // ISO datetime
  real_time: boolean;
  bus_id?: string;
  direction?: string;
  terminal?: string;
}

export interface BusPosition {
  bus_id: string;
  line_id?: string;
  lat: number;
  lng: number;
  speed?: number;
  heading?: number;
  last_update?: string; // ISO datetime
}

export interface TripInfo {
  trip_id: string;
  line_id: string;
  start_time: string;
  end_time: string;
  stops: TripStop[];
}

export interface TripStop {
  stop_id: string;
  stop_name: string;
  scheduled_arrival: string;
  estimated_arrival?: string;
  sequence: number;
}

// App-specific types
export interface MonitoringSession {
  id: string;
  lineId: string;
  lineName: string;
  stopId: string;
  stopName: string;
  desiredArrivalTime: Date; // When user wants to be at the stop
  isActive: boolean;
  createdAt: Date;
}

export interface NotificationConfig {
  warningMinutesBefore: number; // default 6
  urgentMinutesBefore: number; // default 2
  goMinutesBefore: number; // default 0 (immediate)
}
