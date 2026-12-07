import argparse
import re
import sqlite3
from collections import Counter
from contextlib import closing
from decimal import Decimal

from database import database_path
from postgres import postgres_schema, postgres_transaction


SQLITE_CLOCK = "strftime('%Y-%m-%d %H:%M:%f','now','localtime')"
POSTGRES_CLOCK = "to_char(statement_timestamp() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS.MS')"


def source_snapshot():
    with closing(sqlite3.connect(database_path().resolve().as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or db.execute('PRAGMA foreign_key_check').fetchone():
            raise RuntimeError('The SQLite database failed its integrity or foreign key check.')
        definitions = db.execute(
            "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL "
            "AND substr(name,1,7) <> 'sqlite_' ORDER BY rowid"
        ).fetchall()
        data = {}
        for kind, name, _, _ in definitions:
            if kind != 'table':
                continue
            if not re.fullmatch(r'(dash|tracker)_[a-z0-9_]+', name):
                raise RuntimeError(f'Unsupported SQLite table: {name}')
            fields = db.execute('SELECT name,type FROM pragma_table_info(?) ORDER BY cid', (name,)).fetchall()
            columns = tuple(column for column, _ in fields)
            numeric = {index for index, (_, kind) in enumerate(fields) if kind.upper() == 'NUMERIC'}
            data[name] = (columns, [
                tuple(Decimal(str(value)) if index in numeric and value is not None else value
                      for index, value in enumerate(row))
                for row in db.execute(f'SELECT * FROM "{name}"')
            ])
        if db.execute('SELECT initialized FROM dash_workspace WHERE id=1').fetchone() != (1,):
            raise RuntimeError('The SQLite workspace is not initialized.')
        return definitions, data


def table_statement(ddl):
    ddl = re.sub(r'\)\s*STRICT$', ')', ddl.rstrip().rstrip(';'))
    ddl = re.sub(r'\bjson_valid\((\w+)\)', r'json_typeof(\1::json) IS NOT NULL', ddl)
    ddl = re.sub(r'\bINTEGER\b', 'bigint', ddl)
    ddl = re.sub(
        r'^([ \t]*\w+ TEXT)([^\r\n]*?) COLLATE NOCASE',
        r'\1 COLLATE sqlite_nocase\2',
        ddl,
        flags=re.M,
    )
    return ddl.replace(SQLITE_CLOCK, POSTGRES_CLOCK)


def translated_schema(db, definitions, target):
    db.execute(f'CREATE SCHEMA "{target}"')
    db.execute(f'REVOKE ALL ON SCHEMA "{target}" FROM PUBLIC, anon, authenticated')
    db.execute("CREATE COLLATION sqlite_nocase (provider = icu, locale = 'und-u-ks-level2', deterministic = false)")
    db.execute(f'''
        CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql
        SET search_path = pg_catalog AS $$
        BEGIN
            IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
                NEW.updated_at := {POSTGRES_CLOCK};
            END IF;
            RETURN NEW;
        END;
        $$;
    ''')
    db.execute('REVOKE ALL ON FUNCTION touch_updated_at() FROM PUBLIC, anon, authenticated')
    for kind, name, table, ddl in definitions:
        if kind == 'table':
            statement = table_statement(ddl)
            db.execute(statement)
            db.execute(f'ALTER TABLE "{name}" ENABLE ROW LEVEL SECURITY')
            db.execute(f'REVOKE ALL ON TABLE "{name}" FROM PUBLIC, anon, authenticated')
        elif kind == 'index':
            db.execute(ddl)
        elif kind == 'trigger' and name == f'{table}_touch' and SQLITE_CLOCK in ddl:
            db.execute(f'CREATE TRIGGER "{name}" BEFORE UPDATE ON "{table}" FOR EACH ROW EXECUTE FUNCTION touch_updated_at()')
        else:
            raise RuntimeError(f'Unsupported SQLite object: {name}')


def verify(db, target, data):
    tables = db.execute('''
        SELECT c.relname, c.relrowsecurity,
               has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_access,
               has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS authenticated_access
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=%s AND c.relkind='r'
    ''', (target,)).fetchall()
    if {row['relname'] for row in tables} != set(data):
        raise RuntimeError('The Supabase table list does not match SQLite.')
    for table in tables:
        if not table['relrowsecurity'] or table['anon_access'] or table['authenticated_access']:
            raise RuntimeError(f"Table access is not private: {table['relname']}")
    for table, (columns, expected) in data.items():
        cursor = db.execute(f'SELECT * FROM "{table}"')
        if tuple(column.name for column in cursor.description) != columns:
            raise RuntimeError(f'Table columns differ: {table}')
        if Counter(tuple(row[column] for column in columns) for row in cursor) != Counter(expected):
            raise RuntimeError(f'Table data differs: {table}')


def migrate(definitions, data, target):
    with postgres_transaction(write=True, bootstrap=True, schema=target) as db:
        exists = db.execute('SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname=%s) AS present', (target,)).fetchone()
        if exists['present']:
            verify(db, target, data)
            return
        translated_schema(db, definitions, target)
        with db.connection.cursor() as cursor:
            for table, (columns, rows) in data.items():
                column_list = ', '.join(f'"{column}"' for column in columns)
                with cursor.copy(f'COPY "{table}" ({column_list}) FROM STDIN') as writer:
                    for row in rows:
                        writer.write_row(row)
        verify(db, target, data)


def main():
    parser = argparse.ArgumentParser(description='Copy every Dash SQLite table to a new private Supabase schema.')
    parser.add_argument('--schema', help='Destination schema. Existing data is only checked, never overwritten.')
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--apply', action='store_true', help='Copy and verify in one Supabase transaction.')
    action.add_argument('--verify', action='store_true', help='Compare Supabase with the existing SQLite file.')
    args = parser.parse_args()
    target = postgres_schema(args.schema)
    definitions, data = source_snapshot()
    for table, (_, rows) in data.items():
        print(f'{table}: {len(rows)}', flush=True)
    if args.apply:
        migrate(definitions, data, target)
    if args.apply or args.verify:
        with postgres_transaction(schema=target) as db:
            verify(db, target, data)
        print(f'Verified {len(data)} tables in Supabase schema {target}.')
    else:
        print('Verified the SQLite source. No Supabase changes made.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        if isinstance(error, (RuntimeError, ValueError)):
            raise SystemExit(str(error)) from None
        diagnostics = getattr(error, 'diag', None)
        detail = getattr(diagnostics, 'message_primary', None)
        code = getattr(error, 'sqlstate', None) or type(error).__name__
        raise SystemExit(f'Migration failed ({code})' + (f': {detail}' if detail and code not in ('28P01','28000') else '.')) from None
