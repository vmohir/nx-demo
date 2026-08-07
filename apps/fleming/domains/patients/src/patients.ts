export type Patient = {
  id: string;
  name: string;
};

const PATIENTS: Patient[] = [
  { id: 'p-1', name: 'Ada Lovelace' },
  { id: 'p-2', name: 'Alan Turing' },
];

export function listPatients(): Patient[] {
  return PATIENTS;
}
