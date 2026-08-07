import { Button } from '@nx-demo/design';
import { greet } from '@nx-demo/scripts';
import { AppointmentsPanel } from '@nx-demo/fleming-appointments';
import { PatientsPanel } from '@nx-demo/fleming-patients';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Fleming</h1>
      <p>{greet('Fleming')}</p>
      <Button label="Fleming button" onClick={() => alert('Clicked in Fleming')} />
      <PatientsPanel />
      <AppointmentsPanel />
    </main>
  );
}
