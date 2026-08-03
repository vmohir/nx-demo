import { Button, ButtonText } from '@nx-demo/design';
import { greet } from '@nx-demo/scripts';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Florey</h1>
      <p>{greet('Florey')}</p>
      <Button label="Florey button" onClick={() => alert('Clicked in Florey')} />
      <Button label={ButtonText} onClick={() => alert(ButtonText)} />
    </main>
  );
}
