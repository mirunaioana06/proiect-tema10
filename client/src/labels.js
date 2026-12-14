// Texte în română pentru codurile din API.
export const STATUS_LABELS = {
  CIORNA: 'Ciornă',
  DEPUSA: 'Depusă',
  IN_EVALUARE: 'În evaluare',
  CLARIFICARI_SOLICITATE: 'Clarificări solicitate',
  APROBATA: 'Aprobată',
  RESPINSA: 'Respinsă',
};

export const STAGE_LABELS = {
  DOCUMENTE: 'Etapa 1 – Verificarea documentelor',
  DECIZIE_FINALA: 'Etapa 2 – Decizia finală',
};

export const PURPOSE_LABELS = {
  BURSA: 'Bursă',
  ANGAJARE: 'Angajare',
  TRANSPORT: 'Abonament de transport',
  ALTUL: 'Alt scop',
};

export const ROLE_LABELS = { APPLICANT: 'Solicitant', REVIEWER: 'Evaluator', ADMIN: 'Administrator' };

export const OUTCOME_LABELS = { APROBAT: 'Aprobat', RESPINS: 'Respins' };

export const ACTION_LABELS = {
  CERERE_CREATA: 'Cerere creată',
  CERERE_EDITATA: 'Cerere editată',
  ATASAMENT_ADAUGAT: 'Atașament adăugat',
  CERERE_DEPUSA: 'Cerere depusă',
  EVALUATOR_REPARTIZAT: 'Evaluator repartizat',
  CLARIFICARE_SOLICITATA: 'Clarificări solicitate',
  CLARIFICARE_RASPUNSA: 'Răspuns la clarificări',
  ETAPA_APROBATA: 'Etapa 1 aprobată',
  CERERE_APROBATA: 'Cerere aprobată final',
  CERERE_RESPINSA: 'Cerere respinsă',
  OPERATIE_REFUZATA: 'Operație refuzată',
};

export function formatDate(value, withTime = true) {
  if (!value) return '—';
  const date = new Date(value);
  return withTime ? date.toLocaleString('ro-RO') : date.toLocaleDateString('ro-RO');
}

/** Data din API în format YYYY-MM-DD → „luni, 4 ianuarie 2027”. */
export function formatDay(isoDay) {
  return new Date(`${isoDay}T12:00:00Z`).toLocaleDateString('ro-RO', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
