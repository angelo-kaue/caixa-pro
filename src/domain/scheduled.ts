/** Lançamento programado: a data é depois de hoje. Ele só entra no saldo no dia dele. */
export function isScheduled(occurredOn: string, today: string): boolean {
  return occurredOn > today;
}
