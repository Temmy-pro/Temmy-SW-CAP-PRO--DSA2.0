import { randomInt, randomUUID } from 'node:crypto';

const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function newId() {
  return randomUUID();
}

export function newReference() {
  let characters = '';

  for (let index = 0; index < 8; index += 1) {
    characters += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  }

  return `${characters.slice(0, 4)}-${characters.slice(4)}`;
}
