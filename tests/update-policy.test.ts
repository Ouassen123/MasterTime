import { describe, expect, it } from 'vitest';
import { isMandatoryUpdate } from '../shared/update-policy';

describe('isMandatoryUpdate', () => {
  it('correctif = facultatif', () => expect(isMandatoryUpdate('0.6.0', '0.6.3')).toBe(false));
  it('mineure/majeure = obligatoire', () => {
    expect(isMandatoryUpdate('0.6.2', '0.7.0')).toBe(true);
    expect(isMandatoryUpdate('0.9.0', '1.0.0')).toBe(true);
  });
  it('tags dans les notes forcent le choix', () => {
    expect(isMandatoryUpdate('0.6.0', '0.6.1', 'Sécurité [OBLIGATOIRE]')).toBe(true);
    expect(isMandatoryUpdate('0.6.0', '0.7.0', '[FACULTATIF] petit ajout')).toBe(false);
  });
});
