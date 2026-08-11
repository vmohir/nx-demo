import { Button } from '@nx-demo/design';
import { greet } from '@nx-demo/scripts';
import { listPatients } from '@nx-demo/fleming-patients';
import { listAppointments } from 'domains/appointments/src/appointments';

export function AppointmentsPanel() {
  const appointments = listAppointments();
  // the patients domain is reached through its public entry point only
  const patientNames = new Map(listPatients().map((p) => [p.id, p.name]));

  return (
    <section>
      <h2>Appointments</h2>
      <p>{greet('Appointments')}</p>
      <ul>
        {appointments.map((appointment) => (
          <li key={appointment.id}>
            {appointment.startsAt} — {patientNames.get(appointment.patientId) ?? appointment.patientId}
          </li>
        ))}
      </ul>
      <Button
        label="Book appointment"
        onClick={() => alert('Booked in the appointments domain')}
      />
    </section>
  );
}
