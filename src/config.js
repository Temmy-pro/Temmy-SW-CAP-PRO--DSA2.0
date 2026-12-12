const portValue = process.env.PORT ?? '3000';
const port = Number(portValue);

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new RangeError('PORT must be a whole number between 0 and 65535.');
}

export const config = Object.freeze({ port });
