/** Five groups, each printed with its own pattern and colour. */
export type Group = 'person' | 'contact' | 'number' | 'place' | 'other';

/** What a detail is. The word is also what the AI sees, as in "[Person 1]". */
export type Kind =
  | 'Person' | 'Email' | 'Phone' | 'Link' | 'IP address'
  | 'IBAN' | 'Card' | 'ID' | 'Birth date' | 'Secret'
  | 'Address' | 'Place' | 'Detail';

export const GROUP_OF: Record<Kind, Group> = {
  Person: 'person',
  Email: 'contact', Phone: 'contact', Link: 'contact', 'IP address': 'contact',
  IBAN: 'number', Card: 'number', ID: 'number', 'Birth date': 'number', Secret: 'number',
  Address: 'place', Place: 'place',
  Detail: 'other',
};

export interface Span {
  start: number;
  end: number;
  kind: Kind;
  /** Rules are checked patterns, the model is a guess, "you" is a choice made by hand. */
  source: 'rule' | 'model' | 'you';
  score: number;
}
