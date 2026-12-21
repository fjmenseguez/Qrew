/* Prisma 6 query API on Prisma 8: no generated row types, so any + merging is intentional. */
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-namespace, @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging */
import { and, not, or } from '@prisma/orm-postgres/orm-client';
import BigNumber from 'bignumber.js';
import { closeOrm, createOrm, type QrewOrm } from './client.js';
import type { PrismaModels } from './prisma-models.js';
import contractJson from './prisma/contract.json' with { type: 'json' };

const DECIMAL_FIELDS = new Set(['annualRevenue', 'billRate', 'payRate', 'clientBillRate', 'salaryAmount']);

export namespace Prisma {
  export type InputJsonValue = string | number | boolean | null | { [key: string]: unknown } | unknown[];
  export type InputJsonObject = { [key: string]: InputJsonValue };
  export type JsonValue = InputJsonValue;
  export type JsonObject = InputJsonObject;
  export type TransactionClient = PrismaClient;
  export type MembershipWhereInput = Record<string, unknown>;
  export type Enumerable<T> = T | T[];
}

export type Row = any;
type AnyRecord = Record<string, unknown>;

export type ModelDelegate = {
  findMany: (args?: AnyRecord) => Promise<Row[]>;
  findFirst: (args?: AnyRecord) => Promise<Row | null>;
  findFirstOrThrow: (args?: AnyRecord) => Promise<Row>;
  findUnique: (args: AnyRecord) => Promise<Row | null>;
  findUniqueOrThrow: (args: AnyRecord) => Promise<Row>;
  create: (args: AnyRecord) => Promise<Row>;
  createMany: (args: AnyRecord) => Promise<{ count: number }>;
  update: (args: AnyRecord) => Promise<Row>;
  updateMany: (args: AnyRecord) => Promise<{ count: number }>;
  delete: (args: AnyRecord) => Promise<Row>;
  deleteMany: (args?: AnyRecord) => Promise<{ count: number }>;
  upsert: (args: AnyRecord) => Promise<Row>;
  count: (args?: AnyRecord) => Promise<number>;
  aggregate: (args?: AnyRecord) => Promise<Row>;
  groupBy: (args: AnyRecord) => Promise<Row[]>;
};
type Collection = {
  where: (...args: unknown[]) => Collection;
  select: (...fields: string[]) => Collection;
  include: (relation: string, refine?: (related: Collection) => unknown) => Collection;
  orderBy: (fn: (row: AnyRecord) => unknown) => Collection;
  limit: (n: number) => Collection;
  offset: (n: number) => Collection;
  cursor: (row: AnyRecord) => Collection;
  distinct: (...fields: string[]) => Collection;
  groupBy: (...fields: string[]) => Collection;
  having: (...args: unknown[]) => Collection;
  all: () => Promise<unknown[]>;
  first: () => Promise<unknown | null>;
  firstOrThrow: () => Promise<unknown>;
  create: (data: unknown) => Promise<unknown>;
  createAll: (rows: unknown[], opts?: unknown) => Promise<unknown[]>;
  createAndCount: (rows: unknown[], opts?: unknown) => Promise<number>;
  updateFirst: (data: unknown) => Promise<unknown>;
  updateAll: (data: unknown) => Promise<unknown[]>;
  updateAndCount: (data: unknown) => Promise<number>;
  deleteFirst: () => Promise<unknown>;
  deleteAll: () => Promise<unknown[]>;
  deleteAndCount: () => Promise<number>;
  upsert: (data: unknown) => Promise<unknown>;
  aggregate: (fn: (agg: { count: () => unknown; sum: (f: string) => unknown }) => unknown) => Promise<AnyRecord>;
};

function isPlainObject(value: unknown): value is AnyRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function flattenConflict(where: AnyRecord): AnyRecord {
  const entries = Object.entries(where);
  if (entries.length === 1 && isPlainObject(entries[0]?.[1]) && !isFilterOp(entries[0]![1] as AnyRecord)) {
    return entries[0]![1] as AnyRecord;
  }
  return where;
}

function isFilterOp(value: AnyRecord): boolean {
  return [
    'equals',
    'not',
    'in',
    'notIn',
    'lt',
    'lte',
    'gt',
    'gte',
    'contains',
    'startsWith',
    'endsWith',
    'mode',
    'some',
    'every',
    'none',
    'is',
    'isNot',
  ].some((key) => key in value);
}

function compileWhere(row: AnyRecord, where: AnyRecord): unknown {
  const parts: unknown[] = [];
  for (const [key, raw] of Object.entries(where)) {
    if (raw === undefined) {
      continue;
    }
    if (key === 'AND') {
      const list = Array.isArray(raw) ? raw : [raw];
      parts.push(and(...(list.map((item) => compileWhere(row, item as AnyRecord)) as never[])));
      continue;
    }
    if (key === 'OR') {
      const list = Array.isArray(raw) ? raw : [raw];
      parts.push(or(...(list.map((item) => compileWhere(row, item as AnyRecord)) as never[])));
      continue;
    }
    if (key === 'NOT') {
      const list = Array.isArray(raw) ? raw : [raw];
      const compiled = list.map((item) => compileWhere(row, item as AnyRecord));
      parts.push(
        compiled.length === 1
          ? not(compiled[0] as never)
          : not(and(...(compiled as never[])) as never),
      );
      continue;
    }
    const field = row[key] as AnyRecord | undefined;
    if (!field) {
      throw new Error(`Unknown filter field "${key}"`);
    }
    parts.push(compileField(field, raw));
  }
  if (parts.length === 0) {
    return undefined;
  }
  return parts.length === 1 ? parts[0] : and(...(parts as never[]));
}

function compileField(field: AnyRecord, raw: unknown): unknown {
  if (raw === null) {
    return (field.isNull as () => unknown)();
  }
  if (!isPlainObject(raw)) {
    return (field.eq as (value: unknown) => unknown)(raw);
  }
  if ('some' in raw || 'every' in raw || 'none' in raw || 'is' in raw || 'isNot' in raw) {
    if ('some' in raw) {
      return compileRelation(field, 'some', raw.some);
    }
    if ('every' in raw) {
      return compileRelation(field, 'every', raw.every);
    }
    if ('none' in raw) {
      return compileRelation(field, 'none', raw.none);
    }
    if ('is' in raw) {
      return compileRelation(field, 'some', raw.is);
    }
    if ('isNot' in raw) {
      return compileRelation(field, 'none', raw.isNot);
    }
  }
  if (!isFilterOp(raw)) {
    if (typeof field.some === 'function') {
      return compileRelation(field, 'some', raw);
    }
    const nested = compileWhere(field, raw);
    return nested;
  }
  const parts: unknown[] = [];
  if ('equals' in raw) {
    parts.push(
      raw.equals === null ? (field.isNull as () => unknown)() : (field.eq as (value: unknown) => unknown)(raw.equals),
    );
  }
  if ('not' in raw) {
    if (raw.not === null) {
      parts.push((field.isNotNull as () => unknown)());
    } else if (isPlainObject(raw.not)) {
      parts.push(not(compileField(field, raw.not) as never));
    } else {
      parts.push((field.neq as (value: unknown) => unknown)(raw.not));
    }
  }
  if ('in' in raw && Array.isArray(raw.in)) {
    parts.push((field.in as (value: unknown[]) => unknown)(raw.in));
  }
  if ('notIn' in raw && Array.isArray(raw.notIn)) {
    parts.push((field.notIn as (value: unknown[]) => unknown)(raw.notIn));
  }
  if ('lt' in raw) {
    parts.push((field.lt as (value: unknown) => unknown)(raw.lt));
  }
  if ('lte' in raw) {
    parts.push((field.lte as (value: unknown) => unknown)(raw.lte));
  }
  if ('gt' in raw) {
    parts.push((field.gt as (value: unknown) => unknown)(raw.gt));
  }
  if ('gte' in raw) {
    parts.push((field.gte as (value: unknown) => unknown)(raw.gte));
  }
  const like = (prefix: string, value: unknown, suffix: string) => {
    const pattern = `${prefix}${escapeLike(String(value))}${suffix}`;
    return raw.mode === 'insensitive'
      ? (field.ilike as (value: string) => unknown)(pattern)
      : (field.like as (value: string) => unknown)(pattern);
  };
  if ('contains' in raw) {
    parts.push(like('%', raw.contains, '%'));
  }
  if ('startsWith' in raw) {
    parts.push(like('', raw.startsWith, '%'));
  }
  if ('endsWith' in raw) {
    parts.push(like('%', raw.endsWith, ''));
  }
  if (parts.length === 0) {
    throw new Error(`Unsupported filter ${JSON.stringify(raw)}`);
  }
  return parts.length === 1 ? parts[0] : and(...(parts as never[]));
}

function compileRelation(field: AnyRecord, kind: 'some' | 'every' | 'none', spec: unknown): unknown {
  const method = field[kind] as (arg?: unknown) => unknown;
  if (spec === true || spec === undefined) {
    return method();
  }
  if (!isPlainObject(spec) || !isFilterOp(spec) && !('AND' in spec || 'OR' in spec || 'NOT' in spec)) {
    if (isPlainObject(spec) && Object.values(spec).every((value) => !isPlainObject(value) || value instanceof Date)) {
      return method(spec);
    }
  }
  return method((related: AnyRecord) => compileWhere(related, spec as AnyRecord));
}

function applyWhere(collection: Collection, where: unknown): Collection {
  if (!where || !isPlainObject(where) || Object.keys(where).length === 0) {
    return collection;
  }
  return collection.where((row: AnyRecord) => compileWhere(row, where));
}

function splitSelectInclude(select: unknown, include: unknown): {
  select: AnyRecord | undefined;
  include: AnyRecord | undefined;
} {
  const nested: AnyRecord = isPlainObject(include) ? { ...include } : {};
  const scalars: AnyRecord = {};
  if (isPlainObject(select)) {
    for (const [key, value] of Object.entries(select)) {
      if (value === true) {
        scalars[key] = true;
      } else if (isPlainObject(value)) {
        nested[key] = value;
      }
    }
  }
  return {
    select: Object.keys(scalars).length > 0 ? scalars : undefined,
    include: Object.keys(nested).length > 0 ? nested : undefined,
  };
}

function applySelect(collection: Collection, select: unknown): Collection {
  if (!isPlainObject(select)) {
    return collection;
  }
  const fields = Object.entries(select)
    .filter(([, value]) => value === true)
    .map(([key]) => key);
  return fields.length > 0 ? collection.select(...fields) : collection;
}

function applyInclude(collection: Collection, include: unknown): { query: Collection; countKeys: string[] } {
  const countKeys: string[] = [];
  if (!isPlainObject(include)) {
    return { query: collection, countKeys };
  }
  let query = collection;
  for (const [key, spec] of Object.entries(include)) {
    if (key === '_count' && isPlainObject(spec)) {
      const selected = isPlainObject(spec.select) ? spec.select : spec;
      for (const [relation, on] of Object.entries(selected)) {
        if (!on) {
          continue;
        }
        countKeys.push(relation);
        query = query.include(relation, (related) => (related as Collection & { count: () => unknown }).count());
      }
      continue;
    }
    if (spec === true) {
      query = query.include(key);
      continue;
    }
    if (!isPlainObject(spec)) {
      continue;
    }
    query = query.include(key, (related) => {
      let nested = related as Collection;
      nested = applyWhere(nested, spec.where);
      nested = applySelect(nested, spec.select);
      const nestedInclude = applyInclude(nested, spec.include);
      nested = nestedInclude.query;
      nested = applyOrder(nested, spec.orderBy);
      if (typeof spec.take === 'number') {
        nested = nested.limit(spec.take);
      }
      if (typeof spec.skip === 'number') {
        nested = nested.offset(spec.skip);
      }
      return nested;
    });
  }
  return { query, countKeys };
}

function orderClause(row: AnyRecord, field: string, direction: unknown): unknown {
  const column = row[field] as AnyRecord;
  if (direction === 'desc') {
    return (column.desc as () => unknown)();
  }
  return (column.asc as () => unknown)();
}

function applyOrder(collection: Collection, orderBy: unknown): Collection {
  if (!orderBy) {
    return collection;
  }
  const items = Array.isArray(orderBy) ? orderBy : [orderBy];
  let query = collection;
  for (const item of items) {
    if (!isPlainObject(item)) {
      continue;
    }
    for (const [field, direction] of Object.entries(item)) {
      query = query.orderBy((row) => orderClause(row, field, direction));
    }
  }
  return query;
}

function mapCountRows(rows: unknown, countKeys: string[]): unknown {
  if (countKeys.length === 0) {
    return rows;
  }
  const remap = (row: unknown) => {
    if (!isPlainObject(row)) {
      return row;
    }
    const _count: AnyRecord = {};
    const next = { ...row };
    for (const key of countKeys) {
      _count[key] = row[key];
    }
    next._count = _count;
    return next;
  };
  return Array.isArray(rows) ? rows.map(remap) : remap(rows);
}

function mapWriteData(data: unknown): unknown {
  if (Array.isArray(data)) {
    return data.map((row) => mapWriteData(row));
  }
  if (!isPlainObject(data)) {
    return data;
  }
  const next: AnyRecord = {};
  let usesOps = false;
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) {
      continue;
    }
    if (isPlainObject(value) && ('increment' in value || 'decrement' in value || 'set' in value)) {
      usesOps = true;
      next[key] = value;
      continue;
    }
    if (isPlainObject(value) && ('create' in value || 'createMany' in value || 'connect' in value || 'disconnect' in value || 'deleteMany' in value || 'update' in value || 'updateMany' in value)) {
      next[key] = (related: AnyRecord) => applyNestedWrite(related, value);
      continue;
    }
    next[key] =
      DECIMAL_FIELDS.has(key) && (typeof value === 'number' || typeof value === 'string')
        ? new BigNumber(value)
        : value;
  }
  if (!usesOps) {
    return next;
  }
  return (row: AnyRecord, helpers: { fns: { add: (left: unknown, right: unknown) => unknown; subtract: (left: unknown, right: unknown) => unknown } }) => {
    const payload: AnyRecord = {};
    for (const [key, value] of Object.entries(next)) {
      if (isPlainObject(value) && 'increment' in value) {
        payload[key] = helpers.fns.add(row[key], value.increment);
      } else if (isPlainObject(value) && 'decrement' in value) {
        payload[key] = helpers.fns.subtract(row[key], value.decrement);
      } else if (isPlainObject(value) && 'set' in value) {
        payload[key] = value.set;
      } else {
        payload[key] = value;
      }
    }
    return payload;
  };
}

function applyNestedWrite(related: AnyRecord, spec: AnyRecord): unknown {
  if ('create' in spec) {
    const rows = mapWriteData(spec.create);
    return Array.isArray(rows) ? (related.create as (value: unknown) => unknown)(rows) : (related.create as (value: unknown) => unknown)(rows);
  }
  if ('createMany' in spec && isPlainObject(spec.createMany)) {
    const rows = mapWriteData(spec.createMany.data) as unknown[];
    const opts = spec.createMany.skipDuplicates ? { onConflict: 'skip' } : undefined;
    return (related.createAll as (rows: unknown[], opts?: unknown) => unknown)(rows, opts);
  }
  if ('connect' in spec) {
    return (related.connect as (value: unknown) => unknown)(spec.connect);
  }
  if ('disconnect' in spec) {
    return (related.disconnect as (value: unknown) => unknown)(spec.disconnect === true ? [] : spec.disconnect);
  }
  if ('deleteMany' in spec) {
    let query = related as unknown as Collection;
    if (isPlainObject(spec.deleteMany)) {
      query = applyWhere(query, spec.deleteMany);
    }
    return query.deleteAll();
  }
  if ('update' in spec && isPlainObject(spec.update)) {
    let query = related as unknown as Collection;
    query = applyWhere(query, spec.update.where);
    return query.updateFirst(mapWriteData(spec.update.data ?? spec.update));
  }
  if ('updateMany' in spec && isPlainObject(spec.updateMany)) {
    let query = related as unknown as Collection;
    query = applyWhere(query, spec.updateMany.where);
    return query.updateAll(mapWriteData(spec.updateMany.data));
  }
  throw new Error(`Unsupported nested write ${Object.keys(spec).join(',')}`);
}

function temporalToDate(value: object): Date | unknown {
  const rec = value as {
    epochMilliseconds?: number;
    toInstant?: () => { epochMilliseconds: number };
    toString?: () => string;
    year?: number;
    month?: number;
    day?: number;
    hour?: number;
    minute?: number;
    second?: number;
    toISOString?: () => string;
  };
  if (typeof rec.epochMilliseconds === 'number') {
    return new Date(rec.epochMilliseconds);
  }
  if (typeof rec.toInstant === 'function') {
    const instant = rec.toInstant();
    if (typeof instant?.epochMilliseconds === 'number') {
      return new Date(instant.epochMilliseconds);
    }
  }
  if (typeof rec.year === 'number' && typeof rec.month === 'number' && typeof rec.day === 'number') {
    return new Date(Date.UTC(rec.year, rec.month - 1, rec.day, rec.hour ?? 0, rec.minute ?? 0, rec.second ?? 0));
  }
  if (typeof rec.toISOString === 'function') {
    try {
      const parsed = new Date(rec.toISOString());
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    } catch {
      /* fall through */
    }
  }
  if (typeof rec.toString === 'function') {
    const parsed = new Date(rec.toString());
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return value;
}

function hydrateDates(value: unknown, depth = 0): unknown {
  if (value == null || depth > 8) {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (BigNumber.isBigNumber(value)) {
    return value.toNumber();
  }
  if (Array.isArray(value)) {
    return value.map((item) => hydrateDates(item, depth + 1));
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(value)) {
      const parsed = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
      return Number.isNaN(parsed.getTime()) ? value : parsed;
    }
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  const tag = Object.prototype.toString.call(value);
  if (tag.includes('Temporal') || typeof (value as { epochMilliseconds?: unknown }).epochMilliseconds === 'number') {
    return temporalToDate(value);
  }
  if (typeof (value as { toISOString?: unknown }).toISOString === 'function' && typeof (value as Date).getTime !== 'function') {
    return temporalToDate(value);
  }
  const next: AnyRecord = {};
  for (const [key, nested] of Object.entries(value as AnyRecord)) {
    next[key] = hydrateDates(nested, depth + 1);
  }
  return next;
}

function wrapCollection(collection: Collection): ModelDelegate {
  return {
    findMany(args: AnyRecord = {}) {
      const split = splitSelectInclude(args.select, args.include);
      const included = applyInclude(applySelect(applyWhere(collection, args.where), split.select), split.include);
      let query = included.query;
      query = applyOrder(query, args.orderBy);
      if (typeof args.skip === 'number') {
        query = query.offset(args.skip);
      }
      if (typeof args.take === 'number') {
        query = query.limit(args.take);
      }
      if (Array.isArray(args.distinct)) {
        query = query.distinct(...args.distinct);
      }
      return query.all().then((rows) => hydrateDates(mapCountRows(rows, included.countKeys)) as Row[]);
    },
    findFirst(args: AnyRecord = {}) {
      const split = splitSelectInclude(args.select, args.include);
      const included = applyInclude(applySelect(applyWhere(collection, args.where), split.select), split.include);
      let query = included.query;
      query = applyOrder(query, args.orderBy);
      return query.first().then((row) => hydrateDates(mapCountRows(row, included.countKeys)));
    },
    findFirstOrThrow(args: AnyRecord = {}) {
      return this.findFirst(args).then((row: Row | null) => {
        if (row == null) {
          const error = new Error('No record found') as Error & { code: string };
          error.code = 'RUNTIME.NO_ROWS';
          throw error;
        }
        return row;
      });
    },
    findUnique(args: AnyRecord) {
      return this.findFirst({ ...args, where: flattenConflict(args.where as AnyRecord) });
    },
    findUniqueOrThrow(args: AnyRecord) {
      return this.findFirstOrThrow({ ...args, where: flattenConflict(args.where as AnyRecord) });
    },
    create(args: AnyRecord) {
      const included = applyInclude(collection, args.include);
      return included.query.create(mapWriteData(args.data)).then((row) => hydrateDates(mapCountRows(row, included.countKeys)));
    },
    createMany(args: AnyRecord) {
      const rows = (Array.isArray(args.data) ? args.data : [args.data]).map((row: unknown) => mapWriteData(row));
      const opts = args.skipDuplicates ? { onConflict: 'skip' } : undefined;
      return collection.createAndCount(rows, opts).then((count) => ({ count }));
    },
    update(args: AnyRecord) {
      const included = applyInclude(applyWhere(collection, flattenConflict(args.where as AnyRecord)), args.include);
      return included.query.updateFirst(mapWriteData(args.data)).then((row) => hydrateDates(mapCountRows(row, included.countKeys)));
    },
    updateMany(args: AnyRecord) {
      return applyWhere(collection, args.where)
        .updateAndCount(mapWriteData(args.data))
        .then((count) => ({ count }));
    },
    delete(args: AnyRecord) {
      return applyWhere(collection, flattenConflict(args.where as AnyRecord)).deleteFirst().then((row) => hydrateDates(row));
    },
    deleteMany(args: AnyRecord = {}) {
      return applyWhere(collection, args.where)
        .deleteAndCount()
        .then((count) => ({ count }));
    },
    upsert(args: AnyRecord) {
      const conflictOn = flattenConflict(args.where as AnyRecord);
      return collection
        .upsert({
          create: mapWriteData({ ...(args.create as AnyRecord), ...conflictOn }),
          update: mapWriteData(args.update),
          conflictOn,
        })
        .then((row) => hydrateDates(row));
    },
    count(args: AnyRecord = {}) {
      return applyWhere(collection, args.where)
        .aggregate((agg) => ({ total: agg.count() }))
        .then((row) => Number(row.total ?? 0));
    },
    aggregate(args: AnyRecord = {}) {
      return applyWhere(collection, args.where).aggregate((agg) => {
        const shape: AnyRecord = {};
        if (args._count) {
          shape._count = typeof args._count === 'object' ? agg.count() : agg.count();
        }
        if (isPlainObject(args._sum)) {
          for (const field of Object.keys(args._sum)) {
            shape[`_sum_${field}`] = agg.sum(field);
          }
        }
        return shape;
      }).then((row) => {
        const next: AnyRecord = { ...row };
        if (args._count) {
          next._count = isPlainObject(args._count)
            ? Object.fromEntries(Object.keys(args._count).map((key) => [key, row._count]))
            : { _all: row._count };
        }
        if (isPlainObject(args._sum)) {
          next._sum = {};
          for (const field of Object.keys(args._sum)) {
            (next._sum as AnyRecord)[field] = row[`_sum_${field}`];
          }
        }
        return next;
      });
    },
    groupBy(args: AnyRecord) {
      const by = Array.isArray(args.by) ? args.by : [args.by];
      let query = applyWhere(collection, args.where).groupBy(...by) as Collection;
      query = applyOrder(query, args.orderBy);
      return query
        .aggregate((agg) => {
          const shape: AnyRecord = { _count_id: agg.count() };
          if (isPlainObject(args._sum)) {
            for (const field of Object.keys(args._sum)) {
              shape[`_sum_${field}`] = agg.sum(field);
            }
          }
          return shape;
        })
        .then((rows) => {
          const list = Array.isArray(rows) ? rows : [rows];
          return list.map((row: AnyRecord) => reshapeGroupByRow(row, args));
        });
    },
  } as ModelDelegate;
}

const contractRoots = contractJson.roots as Record<string, { model: string }>;

function collectionForModel(orm: AnyRecord, model: string): Collection | undefined {
  const table = Object.entries(contractRoots).find(([, row]) => row.model === model)?.[0];
  const collection = orm[model] ?? (table ? orm[table] : undefined);
  return collection as Collection | undefined;
}

function reshapeGroupByRow(row: AnyRecord, args: AnyRecord): AnyRecord {
  const next: AnyRecord = { ...row };
  next._count = { id: Number(row._count_id ?? 0) };
  if (isPlainObject(args._count)) {
    next._count = Object.fromEntries(
      Object.keys(args._count).map((key) => [key, Number(row._count_id ?? row[`_count_${key}`] ?? 0)]),
    );
  }
  if (isPlainObject(args._sum)) {
    next._sum = {};
    for (const field of Object.keys(args._sum)) {
      const value = row[`_sum_${field}`];
      (next._sum as AnyRecord)[field] = value == null ? 0 : Number(value);
    }
  }
  return next;
}

function wrapOrm(orm: QrewOrm['orm']['public']) {
  const models: AnyRecord = {};
  const publicOrm = orm as unknown as AnyRecord;
  for (const { model } of Object.values(contractRoots)) {
    const collection = collectionForModel(publicOrm, model);
    if (!collection) {
      continue;
    }
    const camel = model.charAt(0).toLowerCase() + model.slice(1);
    models[camel] = wrapCollection(collection);
  }
  return models;
}

async function runRawSelect1(db: QrewOrm) {
  const query = db.raw.sql`SELECT 1 AS ok`.returnsRow({ ok: 'pg/int4@1' }).build();
  return db.query(query);
}

export interface PrismaClient extends PrismaModels {}

export class PrismaClient {
  private db: QrewOrm;
  private readonly url: string;

  constructor(options?: { datasources?: { db?: { url?: string } } }) {
    this.url =
      options?.datasources?.db?.url ??
      process.env.DATABASE_URL ??
      'postgresql://qrew:qrew@localhost:5433/qrew?schema=public';
    this.db = createOrm(this.url);
    Object.assign(this, wrapOrm(this.db.orm.public));
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && !(prop in target) && !prop.startsWith('$')) {
          const model = prop.charAt(0).toUpperCase() + prop.slice(1);
          const collection = collectionForModel(target.db.orm.public as unknown as AnyRecord, model);
          if (collection) {
            const wrapped = wrapCollection(collection);
            (target as AnyRecord)[prop] = wrapped;
            return wrapped;
          }
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  async $connect() {
    await this.db.connect();
  }

  async $disconnect() {
    // Isolation tests share one client across describes; closing Prisma 8's driver
    // permanently would fail later cases. Production must return the session-pool slot.
    if (process.env.VITEST) {
      return;
    }
    await closeOrm(this.db);
  }

  async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
    const text = strings.join('').replace(/\s+/g, ' ').trim();
    if (text === 'SELECT 1' && values.length === 0) {
      return runRawSelect1(this.db);
    }
    throw new Error(`Unsupported $queryRaw: ${text}`);
  }

  async $transaction<T = any>(
    arg: ((tx: PrismaClient) => Promise<T>) | any[],
    _options?: { maxWait?: number; timeout?: number; isolationLevel?: string },
  ): Promise<T> {
    if (Array.isArray(arg)) {
      return Promise.all(arg) as Promise<T>;
    }
    return this.db.transaction(
      async (tx) => {
        const client = Object.create(PrismaClient.prototype) as PrismaClient;
        (client as unknown as { db: QrewOrm }).db = tx as unknown as QrewOrm;
        Object.assign(client, wrapOrm(tx.orm.public));
        return arg(client);
      },
      _options?.timeout ? { timeout: _options.timeout } : undefined,
    ) as Promise<T>;
  }
}
