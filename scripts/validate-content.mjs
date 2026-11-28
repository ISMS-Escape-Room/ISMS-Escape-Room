// Перевірка контенту гри: JSON-схеми + зв'язки між файлами.
// Запускається перед кожною збіркою (npm run build) і окремо: npm run validate
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const ajv = new Ajv({ allErrors: true });
const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

function checkSchema(schemaPath, data, file) {
  const validate = ajv.compile(readJson(schemaPath));
  if (!validate(data)) {
    for (const e of validate.errors ?? []) fail(file, `${e.instancePath || '/'} ${e.message}`);
    return false;
  }
  return true;
}

const config = readJson('data/config.json');
checkSchema('schemas/config.schema.json', config, 'data/config.json');

const clauses = readJson('data/clauses.json');
checkSchema('schemas/clauses.schema.json', clauses, 'data/clauses.json');

const sectionIds = new Set(config.sections.map((s) => s.id));
const clauseIds = new Set();
for (const c of clauses) {
  if (clauseIds.has(c.id)) fail('data/clauses.json', `пункт ${c.id} повторюється`);
  clauseIds.add(c.id);
  if (!sectionIds.has(c.section)) fail('data/clauses.json', `пункт ${c.id}: розділу «${c.section}» немає в config.sections`);
}

const weightSum = Object.values(config.weights).reduce((a, b) => a + b, 0);
if (Math.abs(weightSum - 1) > 1e-9) fail('data/config.json', `сума ваг має дорівнювати 1, зараз ${weightSum}`);

const ranks = config.gamification?.ranks ?? [];
if (ranks.length && ranks[0].min !== 0) fail('data/config.json', 'перше звання має починатися з min: 0');
for (let i = 1; i < ranks.length; i++)
  if (ranks[i].min <= ranks[i - 1].min) fail('data/config.json', `звання «${ranks[i].title}» має поріг не вищий за попереднє`);
const stars = config.gamification?.stars ?? [];
if (stars.length === 2 && stars[0] >= stars[1]) fail('data/config.json', 'gamification.stars: поріг для 2 зірок має бути нижчим, ніж для 3');

const roomFiles = readdirSync(join(root, 'data/rooms')).filter((f) => f.endsWith('.json')).sort();
if (roomFiles.length === 0) fail('data/rooms', 'немає жодної кімнати');

const seenRoomIds = new Set();
const seenOrders = new Set();
const seenFragmentIds = new Set();
const seenFindingIds = new Set();
const seenDocIds = new Set();
let totalFindings = 0;
let perGame = 0;

for (const file of roomFiles) {
  const path = `data/rooms/${file}`;
  const room = readJson(path);
  if (!checkSchema('schemas/room.schema.json', room, path)) continue;

  if (seenRoomIds.has(room.id)) fail(path, `id кімнати ${room.id} повторюється`);
  seenRoomIds.add(room.id);
  if (seenOrders.has(room.order)) fail(path, `порядковий номер ${room.order} повторюється`);
  seenOrders.add(room.order);

  // Розділи кімнати: до них за замовчуванням звужується список пунктів у грі
  for (const sec of room.sections ?? []) if (!sectionIds.has(sec)) fail(path, `розділу «${sec}» з sections немає в config.sections`);
  if (room.sections) {
    for (const f of room.findings) {
      const main = clauses.find((c) => c.id === f.acceptedClauses[0]);
      if (main && !room.sections.includes(main.section))
        fail(path, `${f.id}: основний пункт ${main.id} не входить у розділи кімнати (${room.sections.join(', ')}) — студент не побачить його у звуженому списку`);
    }
  }

  const findingIds = new Set(room.findings.map((f) => f.id));
  const referenced = new Map(); // findingId -> кількість посилань

  const ref = (findingId, where) => {
    if (!findingIds.has(findingId)) fail(path, `${where} посилається на невідому знахідку ${findingId}`);
    referenced.set(findingId, (referenced.get(findingId) ?? 0) + 1);
  };

  for (const doc of room.documents) {
    if (seenDocIds.has(doc.id)) fail(path, `документ ${doc.id} повторюється`);
    seenDocIds.add(doc.id);
    for (const [key, findingId] of Object.entries(doc.metaFindings ?? {})) {
      if (!(key in doc.meta)) fail(path, `${doc.id}: metaFindings.${key} — у meta немає поля ${key}`);
      ref(findingId, `${doc.id}.meta.${key}`);
      if (!doc.metaClean || !(key in doc.metaClean)) fail(path, `${doc.id}: для metaFindings.${key} потрібне metaClean.${key}`);
    }
    const sectionKeys = new Set();
    for (const section of doc.sections) {
      if (sectionKeys.has(section.id)) fail(path, `${doc.id}: розділ ${section.id} повторюється`);
      sectionKeys.add(section.id);
      const isTable = section.layout === 'table';
      if (isTable && !section.columns) fail(path, `${doc.id}/${section.id}: таблиці потрібні columns`);
      for (const fr of section.fragments) {
        if (seenFragmentIds.has(fr.id)) fail(path, `фрагмент ${fr.id} повторюється`);
        seenFragmentIds.add(fr.id);
        if (isTable && !fr.cells) fail(path, `${fr.id}: у таблиці фрагмент має бути рядком (cells)`);
        if (!isTable && !fr.text) fail(path, `${fr.id}: поза таблицею фрагмент має містити text`);
        if (isTable && fr.cells && fr.cells.length !== section.columns.length)
          fail(path, `${fr.id}: кількість комірок (${fr.cells.length}) не збігається з кількістю стовпців (${section.columns.length})`);
        if (fr.findingId) {
          ref(fr.findingId, fr.id);
          // Кожна знахідка може не потрапити у варіант — тоді показується «чиста» версія
          if (isTable && !fr.cleanCells) fail(path, `${fr.id}: рядку з невідповідністю потрібен cleanCells`);
          if (!isTable && !fr.cleanText) fail(path, `${fr.id}: фрагменту з невідповідністю потрібен cleanText`);
          if (fr.cleanCells && section.columns && fr.cleanCells.length !== section.columns.length)
            fail(path, `${fr.id}: кількість комірок у cleanCells не збігається з кількістю стовпців`);
        } else if (fr.cleanText || fr.cleanCells) {
          fail(path, `${fr.id}: cleanText/cleanCells має сенс лише для фрагмента з невідповідністю`);
        }
      }
    }
  }

  // Пул: гра обирає doorCode.length знахідок, по 1–3 на документ
  const perDoc = room.documents.map((doc) => {
    const ids = Object.values(doc.metaFindings ?? {});
    for (const s of doc.sections) for (const fr of s.fragments) if (fr.findingId) ids.push(fr.findingId);
    return { doc: doc.id, count: ids.length };
  });
  for (const d of perDoc) if (d.count === 0) fail(path, `${d.doc}: у документі немає жодної можливої невідповідності`);
  const capacity = perDoc.reduce((n, d) => n + Math.min(3, d.count), 0);
  if (capacity < room.doorCode.length)
    fail(path, `пулу не вистачає: з обмеженням 3 на документ можна вибрати ${capacity}, а код дверей має ${room.doorCode.length} символів`);
  if (room.documents.length > room.doorCode.length)
    fail(path, `документів (${room.documents.length}) більше, ніж символів у коді — у якогось документа не буде знахідки`);

  for (const f of room.findings) {
    if (seenFindingIds.has(f.id)) fail(path, `знахідка ${f.id} повторюється`);
    seenFindingIds.add(f.id);
    const count = referenced.get(f.id) ?? 0;
    if (count !== 1) fail(path, `на знахідку ${f.id} має посилатися рівно один фрагмент, зараз ${count}`);
    if (!sectionIds.has(f.topic)) fail(path, `${f.id}: тема «${f.topic}» відсутня в config.sections`);
    if (!sectionIds.has(f.hints.section)) fail(path, `${f.id}: hints.section «${f.hints.section}» відсутній у config.sections`);
    for (const c of f.acceptedClauses) if (!clauseIds.has(c)) fail(path, `${f.id}: пункту ${c} немає в clauses.json`);
    if (!f.acceptedClauses.some((c) => clauses.find((x) => x.id === c)?.section === f.hints.section))
      fail(path, `${f.id}: підказка звужує список до розділу ${f.hints.section}, але там немає жодного допустимого пункту`);
  }
  if (room.findings.length < room.doorCode.length)
    fail(path, `у пулі ${room.findings.length} знахідок — менше, ніж символів у коді дверей (${room.doorCode.length})`);
  totalFindings += room.findings.length;
  perGame += room.doorCode.length;
}

if (errors.length) {
  console.error(`Контент містить помилки (${errors.length}):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(
  `Контент у порядку: ${roomFiles.length} кімнат, ${seenDocIds.size} документів, ${seenFragmentIds.size} фрагментів, ` +
    `${totalFindings} знахідок у пулах (${perGame} на гру), ${clauseIds.size} пунктів стандарту.`,
);
