export async function charge({ decline = false } = {}) {
  return { status: decline ? 'declined' : 'succeeded' };
}

export const mockPaymentGateway = Object.freeze({ charge });
