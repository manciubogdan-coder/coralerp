/** LRD's existing bridge has a separate queue; Coral's reader cannot claim its jobs. */
export function seniorQueue(payload: unknown) {
  return (payload as { firma?: string } | null)?.firma === 'lrd' ? 'lrd_cashflow' : 'erp_live';
}