export type Role = "owner" | "barber" | "client";
export interface Identity {
  role: Role;
  userId: string | null;
  barberId: string | null;
  name: string;
}
export interface Shop {
  id: string;
  name: string;
  slug: string;
  phone: string;
  address: string;
  open: number;
  close: number;
  days: number[];
  timezone: string;
}
export interface Barber {
  id: string;
  shopId: string;
  name: string;
  color: string;
  active: boolean;
}
export interface Service {
  id: string;
  shopId: string;
  name: string;
  duration: number;
  price: number;
  active: boolean;
}
export type Status = "confirmed" | "completed" | "cancelled";
export interface Appointment {
  id: string;
  shopId: string;
  barberId: string;
  serviceId: string;
  clientId: string | null;
  customer: string;
  phone: string;
  date: string;
  start: number;
  end: number;
  price: number;
  status: Status;
  note: string;
}
export interface Availability {
  id: string;
  shopId: string;
  barberId: string;
  date: string;
  start: number;
  end: number;
  closed: boolean;
  breakStart: number | null;
  breakEnd: number | null;
}
export interface CashEntry {
  id: string;
  shopId: string;
  date: string;
  description: string;
  amount: number;
  kind: "income" | "expense";
  appointmentId: string | null;
}
export interface Snapshot {
  shop: Shop;
  barbers: Barber[];
  services: Service[];
  appointments: Appointment[];
  availability: Availability[];
  cash: CashEntry[];
  identity: Identity;
  updatedAt: string;
}
export type Command =
  | { type: "book"; appointment: Appointment }
  | { type: "reschedule"; appointment: Appointment }
  | { type: "status"; id: string; status: "completed" | "cancelled" }
  | { type: "availability"; value: Availability }
  | { type: "shop"; value: Shop }
  | { type: "service"; value: Service }
  | { type: "barber"; value: Barber; email: string }
  | { type: "cash"; value: CashEntry };
