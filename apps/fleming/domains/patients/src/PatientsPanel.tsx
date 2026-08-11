import { Button } from '@nx-demo/design';
import { greet } from '@nx-demo/scripts';
import { listPatients } from 'domains/patients/src/patients';

export function PatientsPanel() {
  const patients = listPatients();

  return (
    <section>
      <h2>Patients</h2>
      <p>{greet('Patients')}</p>
      <ul>
        {patients.map((patient) => (
          <li key={patient.id}>
            {patient.name} ({patient.id})
          </li>
        ))}
      </ul>
      <Button
        label="Add patient"
        onClick={() => alert('Added in the patients domain')}
      />
    </section>
  );
}
