/**
 * Cantitatea comandată în Senior („Cantitate") per linie importată.
 *
 * Planul de producție rămâne pe „Acceptat" (regula proprietarului), dar necesarul din
 * comenzi trebuie să arate ce a cerut clientul, deci păstrăm ambele valori în Cloud.
 * Rândurile se scriu în bloc, la fel ca baxarea Senior, niciodată câte unul per linie.
 */
export interface CommandedRow {
  comanda_id: string;
  numar_comanda: string | null;
  produs_id: string | null;
  data_productie: string | null;
  cantitate_comandata: number;
  cantitate_acceptata: number | null;
}

/** Un rând doar când avem linia reală și o cantitate comandată pozitivă. */
export function commandedRow(input: {
  id: unknown; numar: unknown; produs: unknown; day: unknown; comandata: unknown; acceptata: unknown;
}): CommandedRow | null {
  const id = input.id == null ? '' : String(input.id);
  const comandata = Number(input.comandata);
  if (!id || !Number.isFinite(comandata) || comandata < 0) return null;
  const acceptata = input.acceptata == null ? NaN : Number(input.acceptata);
  return {
    comanda_id: id,
    numar_comanda: input.numar == null ? null : String(input.numar),
    produs_id: input.produs == null ? null : String(input.produs),
    data_productie: input.day == null ? null : String(input.day).slice(0, 10),
    cantitate_comandata: comandata,
    cantitate_acceptata: Number.isFinite(acceptata) ? acceptata : null,
  };
}

/** Clientul Cloud cu care se scriu rândurile: `upsert` returnează un thenable, nu o promisiune simplă. */
export interface CommandedWriter {
  from: (table: string) => {
    upsert: (rows: unknown[], options: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }>;
  };
}

/** Upsert pe loturi, ca la ambalaje: o scriere per grup de linii, nu per linie. */
export async function saveCommandedRows(
  cloud: CommandedWriter,
  rows: CommandedRow[], chunk = 500,
): Promise<string[]> {
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const { error } = await cloud.from('productie_comenzi_comandat')
      .upsert(rows.slice(i, i + chunk), { onConflict: 'comanda_id' });
    if (error) errors.push(error.message);
  }
  return errors;
}
