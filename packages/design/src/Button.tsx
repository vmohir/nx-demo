import { version } from '../package.json';

export type ButtonProps = {
  label: string;
  onClick?: () => void;
};

export function Button({ label, onClick }: ButtonProps) {
  return (
    <>
      <div>Version {version}</div>
      <button
        type="button"
        onClick={onClick}
        style={{
          padding: '8px 16px',
          borderRadius: 6,
          border: '1px solid #3b5bdb',
          background: '#4c6ef5',
          color: 'white',
          fontSize: 14,
          cursor: 'pointer',
        }}
      >
        {label}
      </button>
    </>
  );
}

export const ButtonText = "Click Me!";