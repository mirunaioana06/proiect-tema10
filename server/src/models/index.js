import { DataTypes } from 'sequelize';
import { sequelize } from '../db.js';
import { OUTCOMES, PURPOSES, ROLES, STAGES, STATUSES } from '../domain/workflow.js';

export const MAX_FILE_BYTES = 2 * 1024 * 1024;

const required = (type, extra = {}) => ({ type, allowNull: false, ...extra });
const oneOf = (values, extra = {}) => required(DataTypes.STRING, { validate: { isIn: [values] }, ...extra });

export const User = sequelize.define('User', {
  email: required(DataTypes.STRING, { unique: true, validate: { isEmail: true } }),
  passwordHash: required(DataTypes.STRING),
  displayName: required(DataTypes.STRING(80)),
  role: oneOf(ROLES),
}, {
  tableName: 'users',
  // Hash-ul parolei nu iese niciodată din model decât dacă îl cerem explicit (la login).
  defaultScope: { attributes: { exclude: ['passwordHash'] } },
  scopes: { withHash: {} },
});

export const Request = sequelize.define('Request', {
  title: required(DataTypes.STRING(120), { validate: { len: [5, 120] } }),
  purpose: oneOf(PURPOSES),
  details: required(DataTypes.TEXT, { defaultValue: '', validate: { len: [0, 2000] } }),
  status: oneOf(STATUSES, { defaultValue: 'CIORNA' }),
  currentStage: { type: DataTypes.STRING, allowNull: true, validate: { isIn: [STAGES] } },
  submittedAt: { type: DataTypes.DATE, allowNull: true },
  decidedAt: { type: DataTypes.DATE, allowNull: true },
  suggestedPickupDate: { type: DataTypes.DATEONLY, allowNull: true },
}, {
  tableName: 'requests',
  indexes: [{ fields: ['status', 'createdAt'] }, { fields: ['applicantId'] }],
});

export const Attachment = sequelize.define('Attachment', {
  originalName: required(DataTypes.STRING(200)),
  storedName: required(DataTypes.STRING, { unique: true }),
  mimeType: required(DataTypes.STRING),
  sizeBytes: required(DataTypes.INTEGER, { validate: { min: 1, max: MAX_FILE_BYTES } }),
}, { tableName: 'attachments', updatedAt: false });

export const Assignment = sequelize.define('Assignment', {
  stage: oneOf(STAGES),
}, {
  tableName: 'assignments',
  updatedAt: false,
  indexes: [{ unique: true, fields: ['requestId', 'stage'] }],
});

export const Clarification = sequelize.define('Clarification', {
  stage: oneOf(STAGES),
  question: required(DataTypes.TEXT),
  answer: { type: DataTypes.TEXT, allowNull: true },
  answeredAt: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'clarifications' });

export const Decision = sequelize.define('Decision', {
  stage: oneOf(STAGES),
  outcome: oneOf(OUTCOMES),
  reason: required(DataTypes.TEXT),
}, {
  tableName: 'decisions',
  updatedAt: false,
  // INV-2: cel mult o decizie pe cerere și etapă, garantat de baza de date.
  indexes: [{ unique: true, fields: ['requestId', 'stage'] }],
});

export const AuditEvent = sequelize.define('AuditEvent', {
  at: required(DataTypes.DATE),
  actorRole: { type: DataTypes.STRING, allowNull: true },
  action: required(DataTypes.STRING),
  entityType: required(DataTypes.STRING),
  entityId: required(DataTypes.INTEGER),
  stage: { type: DataTypes.STRING, allowNull: true },
  fromStatus: { type: DataTypes.STRING, allowNull: true },
  toStatus: { type: DataTypes.STRING, allowNull: true },
  outcome: oneOf(['SUCCES', 'REFUZAT']),
  details: { type: DataTypes.JSON, allowNull: true },
}, {
  tableName: 'audit_events',
  timestamps: false,
  indexes: [{ fields: ['entityType', 'entityId', 'id'] }],
});

// Deciziile și jurnalul nu se modifică și nu se șterg prin aplicație (INV-3, INV-6).
function forbidChanges(model, label) {
  const stop = () => { throw new Error(`${label} nu poate fi modificat(ă) sau șters(ă).`); };
  for (const hook of ['beforeUpdate', 'beforeDestroy', 'beforeBulkUpdate', 'beforeBulkDestroy']) {
    model.addHook(hook, stop);
  }
}
forbidChanges(AuditEvent, 'Evenimentul de audit');
forbidChanges(Decision, 'Decizia');

// Asocieri (curs 09, slide-urile 39–40). RESTRICT: istoricul nu dispare dacă se șterge un părinte.
const fk = (name, allowNull = false) => ({ foreignKey: { name, allowNull }, onDelete: 'RESTRICT' });

User.hasMany(Request, { as: 'requests', ...fk('applicantId') });
Request.belongsTo(User, { as: 'applicant', ...fk('applicantId') });

for (const [model, as] of [[Attachment, 'attachments'], [Assignment, 'assignments'],
  [Clarification, 'clarifications'], [Decision, 'decisions']]) {
  Request.hasMany(model, { as, ...fk('requestId') });
  model.belongsTo(Request, fk('requestId'));
}

Attachment.belongsTo(User, { as: 'uploadedBy', ...fk('uploadedById') });
Assignment.belongsTo(User, { as: 'reviewer', ...fk('reviewerId') });
Assignment.belongsTo(User, { as: 'assignedBy', ...fk('assignedById') });
Clarification.belongsTo(User, { as: 'askedBy', ...fk('askedById') });
Clarification.belongsTo(User, { as: 'answeredBy', ...fk('answeredById', true) });
Decision.belongsTo(User, { as: 'reviewer', ...fk('reviewerId') });
AuditEvent.belongsTo(User, { as: 'actor', ...fk('actorId', true) });

// Triggere SQLite: chiar și o interogare SQL directă din aplicație este refuzată.
const IMMUTABLE_TABLES = ['audit_events', 'decisions'];

async function createImmutabilityTriggers() {
  for (const table of IMMUTABLE_TABLES) {
    for (const op of ['UPDATE', 'DELETE']) {
      await sequelize.query(
        `CREATE TRIGGER IF NOT EXISTS ${table}_no_${op.toLowerCase()} BEFORE ${op} ON ${table} `
        + `BEGIN SELECT RAISE(ABORT, 'Tabela ${table} este doar pentru adăugare'); END;`,
      );
    }
  }
}

/**
 * Creează tabelele care lipsesc (fără să șteargă date) și triggerele.
 * reset=true șterge și recreează totul: îl folosesc doar testele și seed-ul cu --reset.
 */
export async function initDb({ reset = false } = {}) {
  if (sequelize.options.storage !== ':memory:') {
    await sequelize.query('PRAGMA journal_mode = WAL');
  }
  await sequelize.sync({ force: reset });
  await createImmutabilityTriggers();
}
