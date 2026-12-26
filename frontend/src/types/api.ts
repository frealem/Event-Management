// src/types/api.ts
export type UserRole = "ORGANIZER" | "ATTENDEE" | "DOOR_STAFF";

export interface User {
  id: number;
  username: string;
  email: string;
  role: UserRole;
}

export interface EventItem {
  id: number;
  title: string;
  starts_at: string;
  price_cents: number;
  capacity: number;
  tickets_sold: number;
  is_published: boolean;
  checked_in_count?: number;
}

export interface Ticket {
  id: number;
  code: string;
  qr_data_url: string;
  status: "ISSUED" | "USED" | "CANCELLED";
  event_title?: string;
}

export interface CheckoutResponse {
  order_id: number;
  status: "PAID" | "FAILED" | "PENDING";
  tickets: Ticket[];
  detail?: string;
}

export interface CheckinResponse {
  result: "ALLOWED" | "ALREADY_USED" | "INVALID" | "CANCELLED";
  ticket_code: string;
  checked_in_at?: string;
  detail?: string;
}