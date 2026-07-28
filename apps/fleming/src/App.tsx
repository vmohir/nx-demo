import { Button } from '@nx-demo/design';
import { greet } from '@nx-demo/scripts';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Fleming</h1>
      <p>{greet('Fleming')}</p>
      <Button label="Fleming button" onClick={() => alert('Clicked in Fleming')} />
    </main>
  );
}
