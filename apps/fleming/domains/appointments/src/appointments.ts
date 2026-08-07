import type { Patient } from '@nx-demo/fleming-patients';

export type Appointment = {
  id: string;
  /** Resolved against the patients domain — see `enforce-module-boundaries` in eslint.config.mjs. */
  patientId: Patient['id'];
  startsAt: string;
};

const APPOINTMENTS: Appointment[] = [
  { id: 'a-1', patientId: 'p-1', startsAt: '2026-08-10T09:00:00Z' },
  { id: 'a-2', patientId: 'p-2', startsAt: '2026-08-10T09:30:00Z' },
];

export function listAppointments(): Appointment[] {
  return APPOINTMENTS;
}
